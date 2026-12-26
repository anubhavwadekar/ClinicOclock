/* ==========================================================
   CLINIC O'CLOCK - Data Store (Supabase-backed)
   - No dummy/seed data.
   - When Supabase is configured, reads/writes real DB records.
   - Keeps a synchronous in-memory cache so existing UI modules work.
   ========================================================== */
(function () {
  const SESSION_KEY = 'clinicOclockSession';
  const CACHE = {
    loaded: false,
    loading: null,
    clinic: defaultClinic(),
    patients: [],
    doctors: [],
    appointments: [],
    queue: [],
    prescriptions: [],
    bills: [],
    staff: [],
    activities: [],
    meta: { patientSeq: 1000, doctorSeq: 100, appointmentSeq: 1000, prescriptionSeq: 1000, invoiceSeq: 1000, tokenSeq: 0, staffSeq: 100, queueSeq: 0 }
  };

  function defaultClinic() {
    return {
      name: "Clinic O'Clock",
      tagline: "Your Health, On Time.",
      phone: "",
      email: "",
      address: "Raipur, Chhattisgarh",
      timings: "Mon - Sat: 8:00 AM - 8:00 PM",
      workingDays: ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],
      appointmentDuration: 20,
      consultationFee: 500,
      taxPercent: 5,
      invoicePrefix: "INV-",
      currency: "INR"
    };
  }

  function configured() {
    return !!(window.SUPABASE_CONFIGURED && window.sb);
  }

  function sb() { return window.sb; }

  function todayISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function dateOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 10);
  }

  // ---------- Mapping (DB snake_case <-> app camelCase) ----------
  const MAP = {
    patients: {
      table: 'patients',
      toApp: (r) => ({
        id: r.id,
        name: r.name || '',
        dob: r.dob || '',
        gender: r.gender || '',
        phone: r.phone || '',
        email: r.email || '',
        address: r.address || '',
        bloodGroup: r.blood_group || '',
        emergencyContact: r.emergency_contact || '',
        allergies: r.allergies || '',
        medicalHistory: r.medical_history || '',
        status: r.status || 'Active',
        registeredOn: r.registered_on || ''
      }),
      toDb: (r) => omitNull({
        id: r.id,
        name: r.name,
        dob: emptyToNull(r.dob),
        gender: r.gender || null,
        phone: r.phone || null,
        email: r.email || null,
        address: r.address || null,
        blood_group: r.bloodGroup || null,
        emergency_contact: r.emergencyContact || null,
        allergies: r.allergies || null,
        medical_history: r.medicalHistory || null,
        status: r.status || 'Active',
        registered_on: r.registeredOn || todayISO()
      })
    },
    doctors: {
      table: 'doctors',
      toApp: (r) => ({
        id: r.id,
        name: r.name || '',
        specialization: r.specialization || '',
        qualification: r.qualification || '',
        experience: Number(r.experience || 0),
        phone: r.phone || '',
        email: r.email || '',
        fee: Number(r.fee || 0),
        workingDays: Array.isArray(r.working_days) ? r.working_days : [],
        workingHours: r.working_hours || '',
        availability: r.availability || 'Available',
        room: r.room || '',
        bio: r.bio || '',
        color: r.color || 'blue',
        status: r.status || 'Active'
      }),
      toDb: (r) => omitNull({
        id: r.id,
        name: r.name,
        specialization: r.specialization || null,
        qualification: r.qualification || null,
        experience: Number(r.experience || 0),
        phone: r.phone || null,
        email: r.email || null,
        fee: Number(r.fee || 0),
        working_days: Array.isArray(r.workingDays) ? r.workingDays : (typeof r.workingDays === 'string' ? r.workingDays.split(',').map(s=>s.trim()).filter(Boolean) : []),
        working_hours: r.workingHours || null,
        availability: r.availability || 'Available',
        room: r.room || null,
        bio: r.bio || null,
        color: r.color || 'blue',
        status: r.status || 'Active'
      })
    },
    appointments: {
      table: 'appointments',
      toApp: (r) => ({
        id: r.id,
        patientId: r.patient_id,
        doctorId: r.doctor_id,
        date: r.date || '',
        time: r.time || '',
        reason: r.reason || '',
        status: r.status || 'Scheduled',
        type: r.type || 'Consultation',
        notes: r.notes || ''
      }),
      toDb: (r) => omitNull({
        id: r.id,
        patient_id: r.patientId,
        doctor_id: r.doctorId,
        date: r.date,
        time: r.time,
        reason: r.reason || null,
        status: r.status || 'Scheduled',
        type: r.type || 'Consultation',
        notes: r.notes || null
      })
    },
    queue: {
      table: 'queue_entries',
      toApp: (r) => ({
        id: r.id,
        token: r.token || '',
        appointmentId: r.appointment_id || '',
        patientId: r.patient_id,
        doctorId: r.doctor_id,
        status: r.status || 'Waiting',
        checkInTime: r.check_in_time || '',
        priority: r.priority || 'Normal',
        date: r.date || ''
      }),
      toDb: (r) => omitNull({
        id: r.id,
        token: r.token,
        appointment_id: r.appointmentId || null,
        patient_id: r.patientId,
        doctor_id: r.doctorId,
        status: r.status || 'Waiting',
        check_in_time: r.checkInTime || null,
        priority: r.priority || 'Normal',
        date: r.date || todayISO()
      })
    },
    prescriptions: {
      table: 'prescriptions',
      toApp: (r) => ({
        id: r.id,
        appointmentId: r.appointment_id || '',
        patientId: r.patient_id,
        doctorId: r.doctor_id,
        date: r.date || '',
        diagnosis: r.diagnosis || '',
        symptoms: r.symptoms || '',
        medicines: Array.isArray(r.medicines) ? r.medicines : [],
        notes: r.notes || '',
        followUp: r.follow_up || '',
        status: r.status || 'Finalized'
      }),
      toDb: (r) => omitNull({
        id: r.id,
        appointment_id: r.appointmentId || null,
        patient_id: r.patientId,
        doctor_id: r.doctorId,
        date: r.date || todayISO(),
        diagnosis: r.diagnosis || null,
        symptoms: r.symptoms || null,
        medicines: Array.isArray(r.medicines) ? r.medicines : [],
        notes: r.notes || null,
        follow_up: emptyToNull(r.followUp),
        status: r.status || 'Finalized'
      })
    },
    bills: {
      table: 'bills',
      toApp: (r) => ({
        id: r.id,
        patientId: r.patient_id,
        doctorId: r.doctor_id || '',
        date: r.date || '',
        items: Array.isArray(r.items) ? r.items : [],
        discount: Number(r.discount || 0),
        taxPercent: Number(r.tax_percent || 0),
        subtotal: Number(r.subtotal || 0),
        tax: Number(r.tax || 0),
        total: Number(r.total || 0),
        paymentMethod: r.payment_method || 'Cash',
        status: r.status || 'Pending',
        notes: r.notes || ''
      }),
      toDb: (r) => omitNull({
        id: r.id,
        patient_id: r.patientId,
        doctor_id: r.doctorId || null,
        date: r.date || todayISO(),
        items: Array.isArray(r.items) ? r.items : [],
        discount: Number(r.discount || 0),
        tax_percent: Number(r.taxPercent || 0),
        subtotal: Number(r.subtotal || 0),
        tax: Number(r.tax || 0),
        total: Number(r.total || 0),
        payment_method: r.paymentMethod || 'Cash',
        status: r.status || 'Pending',
        notes: r.notes || null
      })
    },
    staff: {
      table: 'staff',
      toApp: (r) => ({
        id: r.id,
        name: r.name || '',
        role: r.role || '',
        phone: r.phone || '',
        email: r.email || '',
        shift: r.shift || '',
        status: r.status || 'Active',
        joinedOn: r.joined_on || ''
      }),
      toDb: (r) => omitNull({
        id: r.id,
        name: r.name,
        role: r.role || 'Receptionist',
        phone: r.phone || null,
        email: r.email || null,
        shift: r.shift || null,
        status: r.status || 'Active',
        joined_on: emptyToNull(r.joinedOn)
      })
    }
  };

  function emptyToNull(v) { return (v === '' || v === undefined) ? null : v; }
  function omitNull(obj) {
    const out = {};
    Object.keys(obj).forEach(k => { if (obj[k] !== undefined) out[k] = obj[k]; });
    return out;
  }

  // ---------- Init / load ----------
  async function init() {
    if (CACHE.loaded) return CACHE;
    if (CACHE.loading) return CACHE.loading;
    CACHE.loading = (async () => {
      if (!configured()) {
        // No backend configured: empty real-data state (no dummy data).
        CACHE.loaded = true;
        CACHE.loading = null;
        return CACHE;
      }
      try {
        await Promise.all([
          fetchCollection('patients'),
          fetchCollection('doctors'),
          fetchCollection('appointments'),
          fetchCollection('queue'),
          fetchCollection('prescriptions'),
          fetchCollection('bills'),
          fetchCollection('staff'),
          fetchActivities(),
          fetchClinicSettings()
        ]);
        CACHE.loaded = true;
      } catch (err) {
        console.error('[Store] init error', err);
        // keep empty cache, surface error via helper
        CACHE.lastError = err;
        CACHE.loaded = true;
      } finally {
        CACHE.loading = null;
      }
      return CACHE;
    })();
    return CACHE.loading;
  }

  async function fetchCollection(name) {
    const m = MAP[name];
    if (!m) return;
    const { data, error } = await sb().from(m.table).select('*').limit(2000);
    if (error) {
      console.warn('[Store] fetch failed for', name, error.message);
      CACHE[name] = [];
      return;
    }
    CACHE[name] = (data || []).map(m.toApp);
  }

  async function fetchActivities() {
    const { data, error } = await sb().from('activities').select('*').order('created_at', { ascending: false }).limit(30);
    if (error) { console.warn('[Store] activities', error.message); CACHE.activities = []; return; }
    CACHE.activities = (data || []).map(r => ({
      id: r.id,
      icon: r.icon || 'info',
      color: r.color || 'blue',
      text: r.text || '',
      time: fmtTimeAgo(r.created_at),
      ts: r.created_at ? new Date(r.created_at).getTime() : 0
    }));
  }

  async function fetchClinicSettings() {
    const { data, error } = await sb().from('clinic_settings').select('*').eq('id', 1).maybeSingle();
    if (error) { console.warn('[Store] settings', error.message); return; }
    if (data) {
      CACHE.clinic = {
        name: data.name || "Clinic O'Clock",
        tagline: data.tagline || "Your Health, On Time.",
        phone: data.phone || '',
        email: data.email || '',
        address: data.address || '',
        timings: data.timings || '',
        workingDays: Array.isArray(data.working_days) ? data.working_days : defaultClinic().workingDays,
        appointmentDuration: Number(data.appointment_duration || 20),
        consultationFee: Number(data.consultation_fee || 500),
        taxPercent: Number(data.tax_percent || 5),
        invoicePrefix: data.invoice_prefix || 'INV-',
        currency: data.currency || 'INR'
      };
    }
  }

  function fmtTimeAgo(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const yesterday = new Date(now); yesterday.setDate(now.getDate()-1);
    const pad = (n) => String(n).padStart(2, '0');
    const hrs = d.getHours(); const ampm = hrs >= 12 ? 'PM' : 'AM'; const h12 = ((hrs + 11) % 12) + 1;
    const t = `${pad(h12)}:${pad(d.getMinutes())} ${ampm}`;
    if (sameDay) return `Today, ${t}`;
    if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${t}`;
    return d.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) + ', ' + t;
  }

  // ---------- Sync read API (used by existing modules) ----------
  function getData() {
    return {
      meta: { ...CACHE.meta },
      clinic: { ...CACHE.clinic },
      patients: CACHE.patients,
      doctors: CACHE.doctors,
      appointments: CACHE.appointments,
      queue: CACHE.queue,
      prescriptions: CACHE.prescriptions,
      bills: CACHE.bills,
      staff: CACHE.staff,
      activities: CACHE.activities
    };
  }

  function getById(collection, id) {
    const list = CACHE[collection] || [];
    return list.find(x => x.id === id) || null;
  }

  // ---------- Mutations (optimistic cache + async persist) ----------
  function upsert(collection, record, idField) {
    const key = idField || 'id';
    const list = CACHE[collection] || [];
    const idx = list.findIndex(x => x[key] === record[key]);
    const isNew = idx < 0;
    const prev = idx >= 0 ? { ...list[idx] } : null;
    if (idx >= 0) list[idx] = { ...list[idx], ...record };
    else list.unshift({ ...record });
    CACHE[collection] = list;

    const persist = (async () => {
      if (!configured()) return record;
      const m = MAP[collection];
      if (!m) return record;
      const payload = m.toDb({ ...list.find(x => x[key] === record[key]) });
      const { data, error } = await sb().from(m.table).upsert(payload, { onConflict: key }).select().single();
      if (error) {
        console.error('[Store] upsert error', collection, error);
        // rollback
        if (isNew) CACHE[collection] = (CACHE[collection] || []).filter(x => x[key] !== record[key]);
        else if (prev) { const i = (CACHE[collection]||[]).findIndex(x => x[key] === record[key]); if (i>=0) CACHE[collection][i]=prev; }
        if (window.App && App.showToast) App.showToast(error.message || 'Could not save to database.', 'error', 'Save failed');
        return { error };
      }
      const mapped = m.toApp(data);
      const i2 = (CACHE[collection]||[]).findIndex(x => x[key] === mapped[key]);
      if (i2 >= 0) CACHE[collection][i2] = mapped; else CACHE[collection].unshift(mapped);
      return mapped;
    })();
    // never unhandled
    persist.catch((e) => console.error('[Store] upsert persist', e));
    return persist;
  }

  function removeById(collection, id) {
    const before = (CACHE[collection] || []).slice();
    CACHE[collection] = (CACHE[collection] || []).filter(x => x.id !== id);
    const persist = (async () => {
      if (!configured()) return { ok: true };
      const m = MAP[collection];
      if (!m) return { ok: true };
      const { error } = await sb().from(m.table).delete().eq('id', id);
      if (error) {
        console.error('[Store] delete error', collection, error);
        CACHE[collection] = before; // rollback
        if (window.App && App.showToast) App.showToast(error.message || 'Could not delete from database.', 'error', 'Delete failed');
        return { error };
      }
      return { ok: true };
    })();
    persist.catch((e) => console.error('[Store] remove persist', e));
    return persist;
  }

  function addActivity(text, icon, color) {
    const local = { id: uid('ACT'), icon: icon || 'info', color: color || 'blue', text, time: 'Just now', ts: Date.now() };
    CACHE.activities.unshift(local);
    CACHE.activities = CACHE.activities.slice(0, 30);
    const persist = (async () => {
      if (!configured()) return local;
      try {
        const { data, error } = await sb().from('activities').insert({ icon: local.icon, color: local.color, text: local.text }).select().single();
        if (error) { console.warn('[Store] addActivity', error.message); return local; }
        const mapped = { id: data.id, icon: data.icon, color: data.color, text: data.text, time: fmtTimeAgo(data.created_at), ts: new Date(data.created_at).getTime() };
        CACHE.activities[0] = mapped;
        return mapped;
      } catch (e) { console.warn('[Store] addActivity', e); return local; }
    })();
    persist.catch(()=>{});
    return persist;
  }

  async function saveClinicSettings(patch) {
    CACHE.clinic = { ...CACHE.clinic, ...patch };
    if (!configured()) return CACHE.clinic;
    const c = CACHE.clinic;
    const payload = {
      id: 1,
      name: c.name, tagline: c.tagline, phone: c.phone, email: c.email, address: c.address,
      timings: c.timings, working_days: c.workingDays, appointment_duration: Number(c.appointmentDuration||20),
      consultation_fee: Number(c.consultationFee||0), tax_percent: Number(c.taxPercent||0),
      invoice_prefix: c.invoicePrefix || 'INV-', currency: c.currency || 'INR'
    };
    const { error } = await sb().from('clinic_settings').upsert(payload, { onConflict: 'id' });
    if (error) { console.error('[Store] saveClinicSettings', error); throw error; }
    return CACHE.clinic;
  }

  // ---------- ID generation (sync, based on loaded data) ----------
  function generateId(prefix, counterKey) {
    // Use max existing numeric ID from loaded DB/cache to avoid collisions.
    const key = (counterKey || 'generic') + 'Seq';
    const maxExisting = maxNumericId(prefix);
    const base = Math.max(Number(CACHE.meta[key] || 0), maxExisting);
    const next = base + 1;
    CACHE.meta[key] = next;
    return prefix + String(next);
  }

  // For modules that call nextId(collection,prefix,seqKey) synchronously in old code:
  // We provide a sync version that uses local counter (and we also reconcile on init by scanning).
  function nextId(prefix, counterKey) {
    // sync fallback (used rarely) - prefer generateId
    const key = counterKey + 'Seq';
    const maxExisting = maxNumericId(prefix);
    const base = Math.max(CACHE.meta[key] || 0, maxExisting);
    const next = base + 1;
    CACHE.meta[key] = next;
    return prefix + next;
  }

  function maxNumericId(prefix) {
    let max = 0;
    const all = [].concat(CACHE.patients, CACHE.doctors, CACHE.appointments, CACHE.queue, CACHE.prescriptions, CACHE.bills, CACHE.staff);
    all.forEach(item => {
      if (item && typeof item.id === 'string' && item.id.startsWith(prefix)) {
        const n = parseInt(item.id.slice(prefix.length), 10);
        if (!isNaN(n) && n > max) max = n;
      }
    });
    return max;
  }

  // ---------- Session helpers (real session stored by auth.js, this is compat) ----------
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }
  function setSession(session) { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
  function clearSession() { localStorage.removeItem(SESSION_KEY); }

  // ---------- Reset (no-op for real backend; clears cache) ----------
  function resetData() {
    // Do NOT seed dummy data. Just clear local cache.
    CACHE.patients = []; CACHE.doctors = []; CACHE.appointments = []; CACHE.queue = [];
    CACHE.prescriptions = []; CACHE.bills = []; CACHE.staff = []; CACHE.activities = [];
    CACHE.clinic = defaultClinic();
    CACHE.loaded = false;
    return getData();
  }

  // ---------- Collection refresh ----------
  async function refresh(collection) {
    if (!configured()) return;
    if (collection === 'activities') return fetchActivities();
    if (collection === 'clinic' || collection === 'settings') return fetchClinicSettings();
    return fetchCollection(collection);
  }

  async function refreshAll() {
    CACHE.loaded = false;
    CACHE.loading = null;
    return init();
  }

  window.Store = {
    // state
    configured,
    init,
    refresh,
    refreshAll,
    getData,
    getById,
    upsert,
    removeById,
    addActivity,
    saveClinicSettings,
    generateId,
    nextId,
    resetData,
    // session compat
    getSession,
    setSession,
    clearSession,
    // utils
    todayISO,
    dateOffset,
    uid
  };
})();
