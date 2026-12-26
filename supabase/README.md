# Clinic O'Clock Backend (Supabase)

This project uses **Supabase** for:
- Real authentication (email/password)
- Real Postgres database
- Row Level Security (RLS)
- Role-based access (`admin`, `doctor`, `receptionist`, `patient`)

The frontend is static (HTML/CSS/JS) and connects directly to Supabase.

## 1) Create a Supabase project
1. Go to https://supabase.com and create a new project.
2. In **Project Settings -> API**, copy:
   - **Project URL**
   - **anon public key**

## 2) Configure the frontend
Open `js/supabase-config.js` and paste your values:

```js
window.SUPABASE_URL = "https://YOUR_PROJECT_ID.supabase.co";
window.SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";
```

> Keep the anon key public-only usage. Do **not** use the service role key in frontend code.

## 3) Run the database schema
1. In Supabase Dashboard, open **SQL Editor**.
2. Paste and run the contents of `supabase/schema.sql`.
3. This creates all tables, relationships, RLS policies, profile bootstrap trigger, and ID counters.

## 4) Create your first real users (no dummy data)
This app does **not** ship with demo/seed records. Create real users in Supabase Auth:

### Admin (first user)
1. Supabase Dashboard -> **Authentication -> Users -> Add user**
2. Create a user with email/password.
3. In user metadata (or via SQL), set role to `admin` and a name.

Example SQL (run after creating the auth user):
```sql
-- Replace with the real auth.users.id and email
update public.profiles
set role = 'admin', full_name = 'Clinic Admin'
where email = 'admin@yourclinic.com';
```

### Doctor / Receptionist / Patient users
For each person:
1. Create the record in the appropriate table (`doctors`, `staff`, or `patients`).
2. Create an Auth user with the same email.
3. Link the profile to the record and set role.

Example (doctor):
```sql
-- 1) Create doctor record
insert into public.doctors (id, name, specialization, phone, email, fee, working_days, working_hours, availability, room, color, status)
values ('D-101', 'Dr. Jane Smith', 'General Physician', '+91 90000 00000', 'doctor@yourclinic.com', 500,
        array['Monday','Tuesday','Wednesday','Thursday','Friday'], '09:00 AM - 02:00 PM', 'Available', 'Room 1', 'blue', 'Active');

-- 2) After creating the auth user for doctor@yourclinic.com, link profile:
update public.profiles
set role = 'doctor', full_name = 'Dr. Jane Smith', doctor_id = 'D-101'
where email = 'doctor@yourclinic.com';
```

Example (receptionist):
```sql
insert into public.staff (id, name, role, phone, email, shift, status, joined_on)
values ('S-101', 'Reception Staff', 'Receptionist', '+91 90000 00001', 'reception@yourclinic.com', 'Morning (8:00 AM - 2:00 PM)', 'Active', current_date);

update public.profiles
set role = 'receptionist', full_name = 'Reception Staff', staff_id = 'S-101'
where email = 'reception@yourclinic.com';
```

Example (patient):
```sql
insert into public.patients (id, name, phone, email, gender, status, registered_on)
values ('P-1001', 'Patient Name', '+91 90000 00002', 'patient@yourclinic.com', 'Female', 'Active', current_date);

update public.profiles
set role = 'patient', full_name = 'Patient Name', patient_id = 'P-1001'
where email = 'patient@yourclinic.com';
```

## 5) Auth settings (recommended)
In Supabase **Authentication -> Providers -> Email**:
- Enable Email provider.
- For internal clinic use, you may disable "Confirm email" during setup (optional). If enabled, users must confirm email before login.

## 6) Run the app
Serve the folder locally (static server) and open `index.html` / `login.html`:
```bash
python3 -m http.server 8765
```
Then open http://localhost:8765

## Notes
- No demo/localStorage seed data is used when Supabase is configured.
- RLS policies enforce role-based access. If a page shows "no access"/empty data, confirm the user's `profiles.role` and linked IDs.
- The schema uses friendly text IDs (`P-1001`, `D-101`, `APT-1001`, etc.) to match the existing UI.
- For production, review and tighten policies to match your clinic's exact workflow.
