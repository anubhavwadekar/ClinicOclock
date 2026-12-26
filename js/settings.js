/* Settings module */
(function () {
  let session;
  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin','doctor','receptionist','patient']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'settings.html');
    App.initShell();
    bind();
    applyRole();
    loadClinic();
    loadProfile();
    handleHash();
    App.initIcons();
  }

  function bind() {
    App.qsa('[data-settings-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-settings-tab')));
    });
    App.qs('#saveClinicBtn').addEventListener('click', saveClinic);
    App.qs('#saveApptSettingsBtn').addEventListener('click', saveClinic);
    App.qs('#saveBillingSettingsBtn').addEventListener('click', saveClinic);
    App.qs('#saveProfileBtn').addEventListener('click', saveProfile);
  }

  function switchTab(tab) {
    App.qsa('[data-settings-tab]').forEach(b => b.classList.toggle('active', b.getAttribute('data-settings-tab') === tab));
    App.qsa('.settings-panel').forEach(p => p.classList.toggle('active', p.id === 'settings-' + tab));
  }

  function handleHash() {
    if (window.location.hash === '#profile') switchTab('profile');
  }

  function applyRole() {
    const isAdmin = session.role === 'admin';
    App.qs('#clinicTabBtn').style.display = isAdmin ? '' : 'none';
    App.qs('#apptTabBtn').style.display = isAdmin ? '' : 'none';
    App.qs('#billingTabBtn').style.display = isAdmin ? '' : 'none';
    if (!isAdmin) switchTab('profile');

    if (session.role === 'patient') {
      App.qs('#settingsTitle').textContent = 'Settings';
      App.qs('#settingsSub').textContent = 'View and update your profile details.';
      App.qs('#profileNotesLabel').textContent = 'Medical notes (view only)';
      App.qs('#profileNotes').readOnly = true;
    } else if (session.role === 'doctor') {
      App.qs('#profileNotesLabel').textContent = 'Professional bio';
    } else {
      App.qs('#profileNotesLabel').textContent = 'Notes';
    }
  }

  function loadClinic() {
    const c = Store.getData().clinic || {};
    App.qs('#clinicName').value = c.name || '';
    App.qs('#clinicTagline').value = c.tagline || '';
    App.qs('#clinicPhone').value = c.phone || '';
    App.qs('#clinicEmail').value = c.email || '';
    App.qs('#clinicAddress').value = c.address || '';
    App.qs('#clinicTimings').value = c.timings || '';
    App.qs('#clinicWorkingDays').value = (c.workingDays || []).join(', ');
    App.qs('#settingApptDuration').value = c.appointmentDuration ?? 20;
    App.qs('#settingConsultFee').value = c.consultationFee ?? 500;
    App.qs('#settingInvoicePrefix').value = c.invoicePrefix || 'INV-';
    App.qs('#settingTax').value = c.taxPercent ?? 5;
    App.qs('#settingCurrency').value = c.currency || 'INR';
  }

  async function saveClinic() {
    if (session.role !== 'admin') return;
    const patch = {
      name: App.qs('#clinicName').value.trim(),
      tagline: App.qs('#clinicTagline').value.trim(),
      phone: App.qs('#clinicPhone').value.trim(),
      email: App.qs('#clinicEmail').value.trim(),
      address: App.qs('#clinicAddress').value.trim(),
      timings: App.qs('#clinicTimings').value.trim(),
      workingDays: App.qs('#clinicWorkingDays').value.split(',').map(s=>s.trim()).filter(Boolean),
      appointmentDuration: Number(App.qs('#settingApptDuration').value || 20),
      consultationFee: Number(App.qs('#settingConsultFee').value || 0),
      invoicePrefix: App.qs('#settingInvoicePrefix').value.trim() || 'INV-',
      taxPercent: Number(App.qs('#settingTax').value || 0),
      currency: App.qs('#settingCurrency').value.trim() || 'INR'
    };
    try {
      await Store.saveClinicSettings(patch);
      App.showToast('Settings saved successfully.', 'success');
    } catch (e) {
      App.showToast(e.message || 'Could not save settings.', 'error');
    }
  }

  function loadProfile() {
    const data = Store.getData();
    App.qs('#profileRole').value = App.formatRole(session.role);
    if (session.role === 'patient') {
      const p = (data.patients||[]).find(x => x.id === session.patientId) || {};
      App.qs('#profileName').value = p.name || session.name;
      App.qs('#profileEmail').value = p.email || session.email || '';
      App.qs('#profilePhone').value = p.phone || '';
      App.qs('#profileAddress').value = p.address || '';
      App.qs('#profileNotes').value = p.medicalHistory || '';
      App.qs('#profileName').readOnly = true; // patients edit limited fields
    } else if (session.role === 'doctor') {
      const d = (data.doctors||[]).find(x => x.id === session.doctorId) || {};
      App.qs('#profileName').value = d.name || session.name;
      App.qs('#profileEmail').value = d.email || session.email || '';
      App.qs('#profilePhone').value = d.phone || '';
      App.qs('#profileAddress').value = d.workingHours ? `Working hours: ${d.workingHours}` : '';
      App.qs('#profileNotes').value = d.bio || '';
    } else if (session.role === 'receptionist') {
      const s = (data.staff||[]).find(x => x.id === session.staffId) || {};
      App.qs('#profileName').value = s.name || session.name;
      App.qs('#profileEmail').value = s.email || session.email || '';
      App.qs('#profilePhone').value = s.phone || '';
      App.qs('#profileAddress').value = s.shift ? `Shift: ${s.shift}` : '';
      App.qs('#profileNotes').value = '';
      App.qs('#profileAddressGroup').style.display = '';
    } else {
      App.qs('#profileName').value = session.name;
      App.qs('#profileEmail').value = session.email || '';
      App.qs('#profilePhone').value = data.clinic?.phone || '';
      App.qs('#profileAddress').value = data.clinic?.address || '';
      App.qs('#profileNotes').value = 'Administrator account.';
      App.qs('#profileName').readOnly = false;
    }
  }

  async function saveProfile() {
    const data = Store.getData();
    const name = App.qs('#profileName').value.trim();
    const email = App.qs('#profileEmail').value.trim();
    const phone = App.qs('#profilePhone').value.trim();
    const address = App.qs('#profileAddress').value.trim();
    const notes = App.qs('#profileNotes').value.trim();

    if (session.role === 'patient') {
      const p = (data.patients||[]).find(x => x.id === session.patientId);
      if (p) await Store.upsert('patients', { ...p, email, phone, address });
    } else if (session.role === 'doctor') {
      const d = (data.doctors||[]).find(x => x.id === session.doctorId);
      if (d) {
        await Store.upsert('doctors', { ...d, name: name || d.name, email, phone, bio: notes });
        session.name = name || d.name;
      }
    } else if (session.role === 'receptionist') {
      const s = (data.staff||[]).find(x => x.id === session.staffId);
      if (s) {
        await Store.upsert('staff', { ...s, name: name || s.name, email, phone });
        session.name = name || s.name;
      }
    } else {
      session.name = name || session.name;
      session.email = email || session.email;
    }

    // Update profile record in Supabase (name/phone/email mirror)
    if (window.SUPABASE_CONFIGURED && window.sb && session.userId) {
      try {
        await window.sb.from('profiles').update({ full_name: session.name, phone: phone || null }).eq('id', session.userId);
      } catch (e) { console.warn('Profile update:', e); }
    }

    Store.setSession(session);
    App.showToast('Profile saved.', 'success');
    App.initShell();
    App.renderSidebarForRole(session.role, 'settings.html');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
