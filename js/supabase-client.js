/* Supabase client bootstrap (UMD). Requires supabase-config.js + supabase-js CDN. */
(function () {
  const url = (window.SUPABASE_URL || '').trim();
  const key = (window.SUPABASE_ANON_KEY || '').trim();
  const configured = !!(url && key && !url.includes('YOUR_PROJECT_ID') && !key.includes('YOUR_SUPABASE_ANON_KEY'));

  window.SUPABASE_CONFIGURED = configured;

  if (!configured) {
    window.sb = null;
    console.info('[ClinicOClock] Supabase is not configured. Add credentials to js/supabase-config.js');
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('[ClinicOClock] supabase-js not loaded. Include the Supabase CDN script before supabase-client.js');
    window.sb = null;
    window.SUPABASE_CONFIGURED = false;
    return;
  }

  window.sb = window.supabase.createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
})();
