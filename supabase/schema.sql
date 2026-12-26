-- Clinic O'Clock - Supabase schema
-- Run this in Supabase SQL Editor (or via migrations) on a new project.
-- Includes: tables, relationships, indexes, updated_at trigger, profile bootstrap, and RLS policies.

create extension if not exists pgcrypto;

-- ---------- Enums ----------
do $$ begin
  create type public.user_role as enum ('admin','doctor','receptionist','patient');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.appointment_status as enum ('Scheduled','Confirmed','Waiting','In Consultation','Completed','Cancelled','No Show');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.queue_status as enum ('Waiting','In Consultation','Completed','Skipped');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.bill_status as enum ('Paid','Pending','Partially Paid','Refunded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.record_status as enum ('Active','Inactive');
exception when duplicate_object then null; end $$;

-- ---------- Helpers ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- Profiles (linked to Supabase Auth) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text not null default '',
  role public.user_role not null default 'patient',
  phone text,
  avatar_url text,
  doctor_id text null,   -- link auth user -> doctors row (set after doctor record exists)
  patient_id text null,  -- link auth user -> patients row
  staff_id text null,    -- optional link -> staff row
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

-- Auto-create profile on signup. Metadata keys supported:
-- full_name, role, phone, doctor_id, patient_id, staff_id
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  _role public.user_role;
begin
  begin
    _role := coalesce((new.raw_user_meta_data ->> 'role')::public.user_role, 'patient');
  exception when others then
    _role := 'patient';
  end;

  insert into public.profiles (id, email, full_name, role, phone, doctor_id, patient_id, staff_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    _role,
    new.raw_user_meta_data ->> 'phone',
    nullif(new.raw_user_meta_data ->> 'doctor_id',''),
    nullif(new.raw_user_meta_data ->> 'patient_id',''),
    nullif(new.raw_user_meta_data ->> 'staff_id','')
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    role = excluded.role,
    phone = coalesce(excluded.phone, public.profiles.phone);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Auto-create a patient record when a patient profile is created (self-signup).
create or replace function public.handle_new_patient_profile()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  new_patient_id text;
begin
  if new.role = 'patient' and new.patient_id is null then
    new_patient_id := 'P-' || lpad((floor(extract(epoch from now()))::bigint % 1000000)::text, 6, '0');
    -- avoid rare collision
    if exists (select 1 from public.patients where id = new_patient_id) then
      new_patient_id := 'P-' || lpad((floor(extract(epoch from now())*1000)::bigint % 1000000)::text, 6, '0');
    end if;
    insert into public.patients (id, name, email, status, registered_on)
    values (new_patient_id, coalesce(nullif(new.full_name,''), new.email, 'Patient'), new.email, 'Active', current_date)
    on conflict (id) do nothing;
    new.patient_id := new_patient_id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_profile_patient_bootstrap on public.profiles;
create trigger on_profile_patient_bootstrap
  before insert on public.profiles
  for each row execute function public.handle_new_patient_profile();

-- ---------- Core tables ----------
create table if not exists public.patients (
  id text primary key, -- e.g. P-1001
  name text not null,
  dob date,
  gender text,
  phone text,
  email text,
  address text,
  blood_group text,
  emergency_contact text,
  allergies text,
  medical_history text,
  status public.record_status not null default 'Active',
  registered_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.doctors (
  id text primary key, -- e.g. D-101
  name text not null,
  specialization text,
  qualification text,
  experience int default 0,
  phone text,
  email text,
  fee numeric(10,2) default 0,
  working_days text[] default '{}',
  working_hours text,
  availability text default 'Available',
  room text,
  bio text,
  color text default 'blue',
  status public.record_status not null default 'Active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- add FK from profiles to doctors/patients/staff after tables exist
alter table public.profiles
  drop constraint if exists profiles_doctor_id_fkey,
  add constraint profiles_doctor_id_fkey foreign key (doctor_id) references public.doctors(id) on delete set null;
alter table public.profiles
  drop constraint if exists profiles_patient_id_fkey,
  add constraint profiles_patient_id_fkey foreign key (patient_id) references public.patients(id) on delete set null;

create table if not exists public.staff (
  id text primary key, -- e.g. S-101
  name text not null,
  role text not null default 'Receptionist',
  phone text,
  email text,
  shift text,
  status public.record_status not null default 'Active',
  joined_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  drop constraint if exists profiles_staff_id_fkey,
  add constraint profiles_staff_id_fkey foreign key (staff_id) references public.staff(id) on delete set null;

create table if not exists public.appointments (
  id text primary key, -- e.g. APT-1001
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete restrict,
  date date not null,
  time text not null,
  reason text,
  status public.appointment_status not null default 'Scheduled',
  type text default 'Consultation',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.queue_entries (
  id text primary key, -- e.g. Q-1
  token text not null,
  appointment_id text references public.appointments(id) on delete set null,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete cascade,
  status public.queue_status not null default 'Waiting',
  check_in_time text,
  priority text default 'Normal',
  date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.prescriptions (
  id text primary key, -- e.g. RX-1001
  appointment_id text references public.appointments(id) on delete set null,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete restrict,
  date date not null default current_date,
  diagnosis text,
  symptoms text,
  medicines jsonb not null default '[]'::jsonb, -- [{name,dosage,frequency,duration,instructions}]
  notes text,
  follow_up date,
  status text not null default 'Finalized',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bills (
  id text primary key, -- e.g. INV-1040
  patient_id text not null references public.patients(id) on delete restrict,
  doctor_id text references public.doctors(id) on delete set null,
  date date not null default current_date,
  items jsonb not null default '[]'::jsonb, -- [{description,amount}]
  discount numeric(10,2) not null default 0,
  tax_percent numeric(5,2) not null default 0,
  subtotal numeric(10,2) not null default 0,
  tax numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  payment_method text default 'Cash',
  status public.bill_status not null default 'Pending',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  icon text default 'info',
  color text default 'blue',
  text text not null,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.clinic_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'Clinic O''Clock',
  tagline text default 'Your Health, On Time.',
  phone text,
  email text,
  address text,
  timings text,
  working_days text[] default array['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],
  appointment_duration int default 20,
  consultation_fee numeric(10,2) default 500,
  tax_percent numeric(5,2) default 5,
  invoice_prefix text default 'INV-',
  currency text default 'INR',
  updated_at timestamptz not null default now()
);

insert into public.clinic_settings (id) values (1) on conflict (id) do nothing;

-- ---------- Counters for friendly IDs (P-1001, APT-1001 etc.) ----------
create table if not exists public.counters (
  key text primary key,
  value int not null default 1000
);

insert into public.counters (key, value) values
  ('patient', 1000), ('doctor', 100), ('appointment', 1000),
  ('prescription', 1000), ('invoice', 1000), ('token', 1), ('staff', 100), ('queue', 1)
on conflict (key) do nothing;

create or replace function public.next_counter(counter_key text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  next_val int;
begin
  update public.counters set value = value + 1 where key = counter_key returning value into next_val;
  if next_val is null then
    insert into public.counters(key, value) values (counter_key, 1001) returning value into next_val;
  end if;
  return next_val;
end;
$$;

-- ---------- Updated_at triggers ----------
do $$ begin
  create trigger trg_patients_updated_at before update on public.patients for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_doctors_updated_at before update on public.doctors for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_staff_updated_at before update on public.staff for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_appointments_updated_at before update on public.appointments for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_queue_updated_at before update on public.queue_entries for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_prescriptions_updated_at before update on public.prescriptions for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_bills_updated_at before update on public.bills for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger trg_settings_updated_at before update on public.clinic_settings for each row execute function public.set_updated_at();
exception when duplicate_object then null; end $$;

-- ---------- Indexes ----------
create index if not exists idx_appointments_date on public.appointments(date);
create index if not exists idx_appointments_doctor on public.appointments(doctor_id);
create index if not exists idx_appointments_patient on public.appointments(patient_id);
create index if not exists idx_queue_date on public.queue_entries(date);
create index if not exists idx_queue_doctor on public.queue_entries(doctor_id);
create index if not exists idx_prescriptions_patient on public.prescriptions(patient_id);
create index if not exists idx_bills_patient on public.bills(patient_id);
create index if not exists idx_activities_created on public.activities(created_at desc);

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.doctors enable row level security;
alter table public.staff enable row level security;
alter table public.appointments enable row level security;
alter table public.queue_entries enable row level security;
alter table public.prescriptions enable row level security;
alter table public.bills enable row level security;
alter table public.activities enable row level security;
alter table public.clinic_settings enable row level security;
alter table public.counters enable row level security;

-- Helper functions for policies
create or replace function public.current_role()
returns text language sql stable security definer set search_path = public as $$
  select role::text from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'admin';
$$;
create or replace function public.is_doctor() returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'doctor';
$$;
create or replace function public.is_receptionist() returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'receptionist';
$$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() in ('admin','doctor','receptionist');
$$;

create or replace function public.current_doctor_id()
returns text language sql stable security definer set search_path = public as $$
  select doctor_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_patient_id()
returns text language sql stable security definer set search_path = public as $$
  select patient_id from public.profiles where id = auth.uid();
$$;

-- profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles for update
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles for insert with check (public.is_admin() or id = auth.uid());

-- clinic settings: everyone logged in can read, admin can write
drop policy if exists "settings_read" on public.clinic_settings;
create policy "settings_read" on public.clinic_settings for select using (auth.role() = 'authenticated');
drop policy if exists "settings_write_admin" on public.clinic_settings;
create policy "settings_write_admin" on public.clinic_settings for all using (public.is_admin()) with check (public.is_admin());

-- patients
drop policy if exists "patients_read" on public.patients;
create policy "patients_read" on public.patients for select using (
  public.is_admin() or public.is_receptionist()
  or (public.is_doctor() and exists (select 1 from public.appointments a where a.patient_id = patients.id and a.doctor_id = public.current_doctor_id()))
  or (id = public.current_patient_id())
);
drop policy if exists "patients_insert" on public.patients;
create policy "patients_insert" on public.patients for insert with check (public.is_admin() or public.is_receptionist());
drop policy if exists "patients_update" on public.patients;
create policy "patients_update" on public.patients for update using (
  public.is_admin() or public.is_receptionist() or (id = public.current_patient_id())
) with check (
  public.is_admin() or public.is_receptionist() or (id = public.current_patient_id())
);
drop policy if exists "patients_delete" on public.patients;
create policy "patients_delete" on public.patients for delete using (public.is_admin());

-- doctors (readable by all authenticated staff/patients for booking; managed by admin)
drop policy if exists "doctors_read" on public.doctors;
create policy "doctors_read" on public.doctors for select using (auth.role() = 'authenticated');
drop policy if exists "doctors_insert" on public.doctors;
create policy "doctors_insert" on public.doctors for insert with check (public.is_admin());
drop policy if exists "doctors_update" on public.doctors;
create policy "doctors_update" on public.doctors for update using (public.is_admin() or (id = public.current_doctor_id())) with check (public.is_admin() or (id = public.current_doctor_id()));
drop policy if exists "doctors_delete" on public.doctors;
create policy "doctors_delete" on public.doctors for delete using (public.is_admin());

-- staff
drop policy if exists "staff_read" on public.staff;
create policy "staff_read" on public.staff for select using (public.is_admin() or public.is_receptionist());
drop policy if exists "staff_write" on public.staff;
create policy "staff_write" on public.staff for all using (public.is_admin()) with check (public.is_admin());

-- appointments
drop policy if exists "appointments_read" on public.appointments;
create policy "appointments_read" on public.appointments for select using (
  public.is_admin() or public.is_receptionist()
  or (public.is_doctor() and doctor_id = public.current_doctor_id())
  or (patient_id = public.current_patient_id())
);
drop policy if exists "appointments_insert" on public.appointments;
create policy "appointments_insert" on public.appointments for insert with check (
  public.is_admin() or public.is_receptionist()
  or (public.is_doctor() and doctor_id = public.current_doctor_id())
  or (patient_id = public.current_patient_id())
);
drop policy if exists "appointments_update" on public.appointments;
create policy "appointments_update" on public.appointments for update using (
  public.is_admin() or public.is_receptionist()
  or (public.is_doctor() and doctor_id = public.current_doctor_id())
  or (patient_id = public.current_patient_id())
);
drop policy if exists "appointments_delete" on public.appointments;
create policy "appointments_delete" on public.appointments for delete using (public.is_admin() or public.is_receptionist());

-- queue
drop policy if exists "queue_read" on public.queue_entries;
create policy "queue_read" on public.queue_entries for select using (
  public.is_admin() or public.is_receptionist() or (public.is_doctor() and doctor_id = public.current_doctor_id())
);
drop policy if exists "queue_insert" on public.queue_entries;
create policy "queue_insert" on public.queue_entries for insert with check (public.is_admin() or public.is_receptionist());
drop policy if exists "queue_update" on public.queue_entries;
create policy "queue_update" on public.queue_entries for update using (
  public.is_admin() or public.is_receptionist() or (public.is_doctor() and doctor_id = public.current_doctor_id())
);
drop policy if exists "queue_delete" on public.queue_entries;
create policy "queue_delete" on public.queue_entries for delete using (public.is_admin() or public.is_receptionist());

-- prescriptions
drop policy if exists "prescriptions_read" on public.prescriptions;
create policy "prescriptions_read" on public.prescriptions for select using (
  public.is_admin()
  or (public.is_doctor() and doctor_id = public.current_doctor_id())
  or (patient_id = public.current_patient_id())
);
drop policy if exists "prescriptions_insert" on public.prescriptions;
create policy "prescriptions_insert" on public.prescriptions for insert with check (
  public.is_admin() or (public.is_doctor() and doctor_id = public.current_doctor_id())
);
drop policy if exists "prescriptions_update" on public.prescriptions;
create policy "prescriptions_update" on public.prescriptions for update using (
  public.is_admin() or (public.is_doctor() and doctor_id = public.current_doctor_id())
);
drop policy if exists "prescriptions_delete" on public.prescriptions;
create policy "prescriptions_delete" on public.prescriptions for delete using (public.is_admin());

-- bills
drop policy if exists "bills_read" on public.bills;
create policy "bills_read" on public.bills for select using (
  public.is_admin() or public.is_receptionist() or (patient_id = public.current_patient_id())
);
drop policy if exists "bills_insert" on public.bills;
create policy "bills_insert" on public.bills for insert with check (public.is_admin() or public.is_receptionist());
drop policy if exists "bills_update" on public.bills;
create policy "bills_update" on public.bills for update using (public.is_admin() or public.is_receptionist());
drop policy if exists "bills_delete" on public.bills;
create policy "bills_delete" on public.bills for delete using (public.is_admin());

-- activities (staff can read/add)
drop policy if exists "activities_read" on public.activities;
create policy "activities_read" on public.activities for select using (public.is_staff());
drop policy if exists "activities_insert" on public.activities;
create policy "activities_insert" on public.activities for insert with check (auth.role() = 'authenticated');

-- counters (staff can read/use via RPC; admin manages)
drop policy if exists "counters_read" on public.counters;
create policy "counters_read" on public.counters for select using (public.is_staff());
drop policy if exists "counters_write" on public.counters;
create policy "counters_write" on public.counters for all using (public.is_admin()) with check (public.is_admin());

grant execute on function public.next_counter(text) to authenticated;

-- Convenience: allow receptionist to read doctor list already covered; allow admin to read all.

-- Landing page contact messages
create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  name text not null,
  email text not null,
  message text not null,
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
drop policy if exists "contact_messages_insert" on public.contact_messages;
create policy "contact_messages_insert" on public.contact_messages
  for insert to anon, authenticated with check (true);
drop policy if exists "contact_messages_read_admin" on public.contact_messages;
create policy "contact_messages_read_admin" on public.contact_messages
  for select using (public.is_admin());
