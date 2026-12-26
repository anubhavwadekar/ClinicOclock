/* ==========================================================
   CLINIC O'CLOCK - Real Auth (Supabase)
   - No demo accounts, no dummy data.
   - Uses Supabase Auth + profiles table for role-based access.
   ========================================================== */
(function () {
  const SESSION_KEY = 'clinicOclockSession';

  function configured() {
    return !!(window.SUPABASE_CONFIGURED && window.sb);
  }
  function sb() { return window.sb; }

  function roleHome(role) {
    const map = {
      admin: 'admin-dashboard.html',
      doctor: 'doctor-dashboard.html',
      receptionist: 'receptionist-dashboard.html',
      patient: 'patient-dashboard.html'
    };
    return map[role] || 'login.html';
  }

  function avatarFromName(name, email) {
    const src = (name || email || 'U').trim();
    const parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }

  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }
  function setSession(session) { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
  function clearSession() { localStorage.removeItem(SESSION_KEY); }

  async function fetchProfile(userId) {
    const { data, error } = await sb()
      .from('profiles')
      .select('id, email, full_name, role, phone, doctor_id, patient_id, staff_id')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function sessionFromUserAndProfile(user, profile) {
    const name = (profile && profile.full_name) || user.user_metadata?.full_name || user.email || 'User';
    const role = (profile && profile.role) || user.user_metadata?.role || 'patient';
    return {
      userId: user.id,
      role,
      name,
      email: (profile && profile.email) || user.email || '',
      avatar: avatarFromName(name, user.email),
      doctorId: (profile && profile.doctor_id) || null,
      patientId: (profile && profile.patient_id) || null,
      staffId: (profile && profile.staff_id) || null,
      loggedInAt: new Date().toISOString()
    };
  }

  async function getResolvedSession() {
    if (!configured()) {
      clearSession();
      return null;
    }
    const { data: { session }, error } = await sb().auth.getSession();
    if (error) { console.warn('[Auth] getSession error', error); clearSession(); return null; }
    if (!session || !session.user) { clearSession(); return null; }

    let profile = null;
    try {
      profile = await fetchProfile(session.user.id);
    } catch (e) {
      console.error('[Auth] profile fetch failed', e);
      // Don't lock user out completely; fall back to metadata if present.
      profile = null;
    }
    if (!profile) {
      // If no profile row exists, treat as unauthenticated for safety.
      clearSession();
      return null;
    }
    const appSession = sessionFromUserAndProfile(session.user, profile);
    setSession(appSession);
    return appSession;
  }

  async function login(email, password) {
    if (!configured()) {
      return { ok: false, message: 'Backend is not configured. Add your Supabase URL and anon key in js/supabase-config.js.' };
    }
    const { data, error } = await sb().auth.signInWithPassword({ email: String(email || '').trim(), password: String(password || '') });
    if (error) {
      const msg = /invalid login credentials/i.test(error.message)
        ? 'Incorrect email or password.'
        : error.message || 'Unable to sign in.';
      return { ok: false, message: msg };
    }
    const user = data.user;
    if (!user) return { ok: false, message: 'Sign-in failed. Please try again.' };

    let profile = null;
    try {
      profile = await fetchProfile(user.id);
    } catch (e) {
      console.error('[Auth] profile fetch failed', e);
      await sb().auth.signOut();
      clearSession();
      return { ok: false, message: 'Signed in, but your profile could not be loaded. Make sure supabase/schema.sql has been run and your account has a profile/role.' };
    }
    if (!profile) {
      await sb().auth.signOut();
      clearSession();
      return { ok: false, message: 'Your account has no profile/role assigned yet. Ask an administrator to set up your profile in Supabase.' };
    }
    const session = sessionFromUserAndProfile(user, profile);
    setSession(session);
    return { ok: true, session, redirect: roleHome(session.role) };
  }

  async function signUp({ name, email, password }) {
    if (!configured()) {
      return { ok: false, message: 'Backend is not configured. Add your Supabase URL and anon key in js/supabase-config.js.' };
    }
    const cleanEmail = String(email || '').trim();
    const cleanName = String(name || '').trim();
    const { data, error } = await sb().auth.signUp({
      email: cleanEmail,
      password: String(password || ''),
      options: {
        data: { full_name: cleanName, role: 'patient' }
      }
    });
    if (error) return { ok: false, message: error.message || 'Could not create account.' };

    // If email confirmation is enabled, there may be no active session yet.
    const user = data.user;
    const sessionObj = data.session;
    if (!user) return { ok: false, message: 'Sign-up failed. Please try again.' };

    // Create a basic patient record and link profile (best-effort; requires DB schema/RLS to allow)
    // The profile row is auto-created by DB trigger. We try to create/link a patient record client-side.
    if (sessionObj) {
      try {
        const patientId = 'P-' + Date.now().toString().slice(-6);
        await sb().from('patients').insert({
          id: patientId,
          name: cleanName || cleanEmail,
          email: cleanEmail,
          status: 'Active',
          registered_on: new Date().toISOString().slice(0,10)
        });
        await sb().from('profiles').update({ full_name: cleanName || cleanEmail, role: 'patient', patient_id: patientId }).eq('id', user.id);
        const profile = await fetchProfile(user.id);
        const appSession = sessionFromUserAndProfile(user, profile || { full_name: cleanName, role: 'patient', email: cleanEmail, patient_id: patientId });
        setSession(appSession);
        return { ok: true, session: appSession, redirect: roleHome('patient'), needsConfirmation: false };
      } catch (e) {
        // If RLS blocks patient creation, still allow login if session exists.
        console.warn('[Auth] patient bootstrap failed', e);
        const profile = await fetchProfile(user.id).catch(() => null);
        const appSession = sessionFromUserAndProfile(user, profile || { full_name: cleanName, role: 'patient', email: cleanEmail });
        setSession(appSession);
        return { ok: true, session: appSession, redirect: roleHome(appSession.role), needsConfirmation: false };
      }
    }

    return { ok: true, needsConfirmation: true, message: 'Account created. Please check your email to confirm your account, then sign in.' };
  }

  async function logout(redirectTo) {
    try { if (configured()) await sb().auth.signOut(); } catch (e) { console.warn('[Auth] signOut', e); }
    clearSession();
    window.location.href = redirectTo || 'login.html';
  }

  async function init() {
    // Resolve real session (also refreshes cached profile/role).
    const session = await getResolvedSession();
    return session;
  }

  function isLoggedIn() {
    return !!getSession();
  }

  function requireRole(allowedRoles) {
    const session = getSession();
    if (!session) {
      window.location.replace('login.html');
      return null;
    }
    if (allowedRoles && allowedRoles.length && !allowedRoles.includes(session.role)) {
      window.location.replace(roleHome(session.role));
      return null;
    }
    return session;
  }

  function demoLogin() {
    return { ok: false, message: 'Demo accounts are disabled. Sign in with a real account.' };
  }

  function getDemoUsers() { return []; }

  // Keep auth state in sync across tabs/pages.
  if (configured()) {
    sb().auth.onAuthStateChange(async (_event, sess) => {
      if (!sess) { clearSession(); return; }
      // Refresh cached profile on sign-in/token refresh.
      try {
        const profile = await fetchProfile(sess.user.id);
        if (profile) setSession(sessionFromUserAndProfile(sess.user, profile));
      } catch (e) { /* ignore */ }
    });
  }

  window.Auth = {
    init,
    login,
    signUp,
    logout,
    getSession,
    getResolvedSession,
    isLoggedIn,
    requireRole,
    roleHome,
    demoLogin,
    getDemoUsers
  };
})();
