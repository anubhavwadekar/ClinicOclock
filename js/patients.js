/* Patients module */
(function () {
  let session;
  let editingId = null;

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin', 'doctor', 'receptionist', 'patient']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'patients.html');
    App.initShell();
    bindEvents();
    applyRoleUI();
    renderPatients();
    handleDeepLink();
    App.initIcons();
  }

  function canEdit() { return session.role === 'admin' || session.role === 'receptionist'; }
  function canDelete() { return session.role === 'admin'; }
  function isPatient() { return session.role === 'patient'; }

  function applyRoleUI() {
    const addBtn = App.qs('#addPatientBtn');
    const title = App.qs('#patientsPageTitle');
    const sub = App.qs('#patientsPageSub');
    const breadcrumb = App.qs('#breadcrumbPage');

    if (isPatient()) {
      if (title) title.textContent = 'My Medical History';
      if (sub) sub.textContent = 'View your personal information, medical history, and visit records.';
      if (breadcrumb) breadcrumb.textContent = 'Medical History';
      if (addBtn) addBtn.style.display = 'none';
      // Hide list card and show profile directly
      App.qs('#patientsListCard').style.display = 'none';
      App.qs('#patientsHeaderActions').innerHTML = '<button class="btn btn-outline" id="editMyProfileBtn"><i data-lucide="pencil"></i>Edit My Details</button>';
      App.initIcons(App.qs('#patientsHeaderActions'));
      renderOwnProfile();
      return;
    }

    if (session.role === 'doctor') {
      if (title) title.textContent = 'Patients';
      if (sub) sub.textContent = 'View assigned patient records and medical history.';
      if (breadcrumb) breadcrumb.textContent = 'Patients';
      if (addBtn) addBtn.style.display = 'none';
    }

    if (session.role === 'receptionist') {
      if (title) title.textContent = 'Patient Management';
      if (sub) sub.textContent = 'Register patients and manage patient records.';
    }
  }

  function bindEvents() {
    const addBtn = App.qs('#addPatientBtn');
    if (addBtn) addBtn.addEventListener('click', () => openPatientForm());

    App.qs('#savePatientBtn').addEventListener('click', savePatient);
    App.qs('#patientSearch').addEventListener('input', App.debounce(renderPatients, 200));
    App.qs('#patientGenderFilter').addEventListener('change', renderPatients);
    App.qs('#patientBloodFilter').addEventListener('change', renderPatients);

    // Profile tabs
    App.qsa('#patientProfileTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        App.qsa('#patientProfileTabs .tab-btn').forEach(b => b.classList.remove('active'));
        App.qsa('#patientProfileModal .tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        App.qs('#tab-' + btn.dataset.tab).classList.add('active');
      });
    });

    document.addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-patient]');
      const viewBtn = e.target.closest('[data-view-patient]');
      const delBtn = e.target.closest('[data-delete-patient]');
      const editOwn = e.target.closest('#editMyProfileBtn');
      if (editBtn) openPatientForm(editBtn.getAttribute('data-edit-patient'));
      if (viewBtn) openPatientProfile(viewBtn.getAttribute('data-view-patient'));
      if (delBtn) deletePatient(delBtn.getAttribute('data-delete-patient'));
      if (editOwn) openPatientForm(session.patientId, true);
    });
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q');
    if (q && App.qs('#patientSearch')) { App.qs('#patientSearch').value = q; renderPatients(); }
    if (params.get('action') === 'add' && canEdit()) openPatientForm();
  }

  function getFilteredPatients() {
    const data = Store.getData();
    let list = data.patients || [];
    const q = (App.qs('#patientSearch')?.value || '').trim().toLowerCase();
    const gender = App.qs('#patientGenderFilter')?.value || '';
    const blood = App.qs('#patientBloodFilter')?.value || '';
    if (q) {
      list = list.filter(p => [p.name, p.id, p.phone, p.email, p.address].some(v => String(v||'').toLowerCase().includes(q)));
    }
    if (gender) list = list.filter(p => p.gender === gender);
    if (blood) list = list.filter(p => p.bloodGroup === blood);
    // Doctor sees only their patients (those who have appointments with them)
    if (session.role === 'doctor') {
      const doctorId = session.doctorId;
      const ids = new Set((data.appointments||[]).filter(a => a.doctorId === doctorId).map(a => a.patientId));
      list = list.filter(p => ids.has(p.id));
    }
    return list;
  }

  function renderPatients() {
    if (isPatient()) return;
    const list = getFilteredPatients();
    const tbody = App.qs('#patientsTableBody');
    App.qs('#patientsCount').textContent = `${list.length} patient${list.length === 1 ? '' : 's'}`;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon"><i data-lucide="users"></i></div><h4>No patients found</h4><p>Try adjusting your search or add a new patient record.</p></div></td></tr>`;
      App.initIcons(tbody);
      return;
    }
    tbody.innerHTML = list.map(p => `
      <tr>
        <td>
          <div class="user-cell">
            <div class="avatar ${App.avatarColor(p.name)}">${App.getInitials(p.name)}</div>
            <div>
              <p class="name">${App.escapeHTML(p.name)}</p>
              <p class="cell-muted">${App.escapeHTML(p.id)}</p>
            </div>
          </div>
        </td>
        <td><div>${App.escapeHTML(p.phone || '-')}</div><div class="cell-muted">${App.escapeHTML(p.email || '')}</div></td>
        <td>${App.escapeHTML(p.gender || '-')}</td>
        <td>${p.bloodGroup ? `<span class="badge badge-blue">${App.escapeHTML(p.bloodGroup)}</span>` : '<span class="text-muted">-</span>'}</td>
        <td>${App.fmtDate(p.registeredOn)}</td>
        <td>
          <div class="table-actions">
            <button class="icon-btn" data-view-patient="${App.escapeHTML(p.id)}" title="View profile"><i data-lucide="eye"></i></button>
            ${canEdit() ? `<button class="icon-btn" data-edit-patient="${App.escapeHTML(p.id)}" title="Edit"><i data-lucide="pencil"></i></button>` : ''}
            ${canDelete() ? `<button class="icon-btn danger" data-delete-patient="${App.escapeHTML(p.id)}" title="Delete"><i data-lucide="trash-2"></i></button>` : ''}
          </div>
        </td>
      </tr>`).join('');
    App.initIcons(tbody);
  }

  function openPatientForm(id, limited) {
    editingId = id || null;
    const form = App.qs('#patientForm');
    App.clearForm(form);
    App.qs('#patientModalTitle').textContent = id ? (limited ? 'Edit My Details' : 'Edit Patient') : 'Add Patient';
    if (id) {
      const p = Store.getById('patients', id);
      if (!p) return;
      App.setFormData(form, p);
      // Patient can only edit permitted fields
      if (limited) {
        ['name','dob','gender','bloodGroup','medicalHistory'].forEach(n => { const f = form.elements.namedItem(n); if (f) f.disabled = true; });
        form.elements.namedItem('phone').disabled = false;
        form.elements.namedItem('email').disabled = false;
        form.elements.namedItem('address').disabled = false;
        form.elements.namedItem('emergencyContact').disabled = false;
        form.elements.namedItem('allergies').disabled = false;
      } else {
        Array.from(form.elements).forEach(f => f.disabled = false);
      }
    } else {
      Array.from(form.elements).forEach(f => f.disabled = false);
      form.elements.namedItem('id').value = '';
    }
    // keep hidden id enabled
    form.elements.namedItem('id').disabled = false;
    App.openModal('patientModal');
  }

  function savePatient() {
    const form = App.qs('#patientForm');
    // Enable disabled fields temporarily for validation/read? we'll read manually
    const get = (n) => { const el = form.elements.namedItem(n); return el ? el.value.trim() : ''; };
    const name = get('name');
    const dob = get('dob');
    const gender = get('gender');
    const phone = get('phone');
    const email = get('email');

    let ok = true;
    App.clearErrors(form);
    if (!name) { App.showFieldError(form, 'name', 'Full name is required.'); ok = false; }
    if (!dob) { App.showFieldError(form, 'dob', 'Date of birth is required.'); ok = false; }
    if (!gender) { App.showFieldError(form, 'gender', 'Please select a gender.'); ok = false; }
    if (!phone) { App.showFieldError(form, 'phone', 'Phone number is required.'); ok = false; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { App.showFieldError(form, 'email', 'Enter a valid email address.'); ok = false; }
    if (!ok) return;

    const data = Store.getData();
    const id = get('id') || editingId;
    if (id) {
      const existing = (data.patients || []).find(p => p.id === id);
      if (!existing) return;
      const updated = Object.assign({}, existing, {
        name, dob, gender, phone, email,
        address: get('address'),
        bloodGroup: get('bloodGroup'),
        emergencyContact: get('emergencyContact'),
        allergies: get('allergies'),
        medicalHistory: get('medicalHistory')
      });
      Store.upsert('patients', updated);
      Store.addActivity(`<strong>Patient updated:</strong> ${App.escapeHTML(name)} (${App.escapeHTML(id)})`, 'user-cog', 'blue');
      App.showToast('Patient details saved.', 'success');
    } else {
      const newId = Store.generateId('P-', 'patientSeq');
      const record = {
        id: newId, name, dob, gender, phone, email,
        address: get('address'),
        bloodGroup: get('bloodGroup'),
        emergencyContact: get('emergencyContact'),
        allergies: get('allergies'),
        medicalHistory: get('medicalHistory'),
        status: 'Active',
        registeredOn: App.todayISO()
      };
      Store.upsert('patients', record);
      Store.addActivity(`<strong>New patient registered:</strong> ${App.escapeHTML(name)} (${App.escapeHTML(newId)})`, 'user-plus', 'blue');
      App.showToast('Patient added successfully.', 'success');
    }
    App.closeModal('patientModal');
    renderPatients();
    if (isPatient()) renderOwnProfile();
  }

  function deletePatient(id) {
    const p = Store.getById('patients', id);
    if (!p) return;
    App.confirmAction({
      title: 'Delete patient',
      message: `Delete ${p.name} (${p.id})? This will remove the patient record from this demo. This action cannot be undone.`,
      okText: 'Delete patient',
      okClass: 'btn-danger',
      onOk: () => {
        Store.removeById('patients', id);
        Store.addActivity(`<strong>Patient deleted:</strong> ${App.escapeHTML(p.name)} (${App.escapeHTML(id)})`, 'trash-2', 'red');
        App.showToast('Patient record deleted.', 'success');
        renderPatients();
      }
    });
  }

  function openPatientProfile(id) {
    const p = Store.getById('patients', id);
    if (!p) return;
    App.qs('#patientProfileTitle').textContent = p.name;
    App.qs('#patientProfileSub').textContent = `${p.id} • ${p.gender || ''} • ${App.calcAge(p.dob)} yrs`;
    renderProfileTabs(p);
    // reset to personal tab
    App.qsa('#patientProfileTabs .tab-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
    App.qsa('#patientProfileModal .tab-panel').forEach((pnl, i) => pnl.classList.toggle('active', i === 0));
    App.openModal('patientProfileModal');
  }

  function renderProfileTabs(p) {
    const data = Store.getData();
    const appts = (data.appointments || []).filter(a => a.patientId === p.id).sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    const rxs = (data.prescriptions || []).filter(r => r.patientId === p.id).sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    const bills = (data.bills || []).filter(b => b.patientId === p.id).sort((a,b)=> (b.date||'').localeCompare(a.date||''));

    App.qs('#tab-personal').innerHTML = `
      <div class="detail-grid">
        <div class="detail-item"><label>Patient ID</label><p>${App.escapeHTML(p.id)}</p></div>
        <div class="detail-item"><label>Full Name</label><p>${App.escapeHTML(p.name)}</p></div>
        <div class="detail-item"><label>Date of Birth</label><p>${App.fmtDate(p.dob)} (${App.calcAge(p.dob)} years)</p></div>
        <div class="detail-item"><label>Gender</label><p>${App.escapeHTML(p.gender || '-')}</p></div>
        <div class="detail-item"><label>Phone</label><p>${App.escapeHTML(p.phone || '-')}</p></div>
        <div class="detail-item"><label>Email</label><p>${App.escapeHTML(p.email || '-')}</p></div>
        <div class="detail-item"><label>Blood Group</label><p>${App.escapeHTML(p.bloodGroup || '-')}</p></div>
        <div class="detail-item"><label>Emergency Contact</label><p>${App.escapeHTML(p.emergencyContact || '-')}</p></div>
        <div class="detail-item" style="grid-column:1/-1;"><label>Address</label><p>${App.escapeHTML(p.address || '-')}</p></div>
        <div class="detail-item"><label>Allergies</label><p>${App.escapeHTML(p.allergies || 'None')}</p></div>
        <div class="detail-item"><label>Registered On</label><p>${App.fmtDate(p.registeredOn)}</p></div>
      </div>`;

    App.qs('#tab-medical').innerHTML = `
      <div class="detail-grid">
        <div class="detail-item" style="grid-column:1/-1;"><label>Medical History</label><p>${App.escapeHTML(p.medicalHistory || 'No medical history recorded.')}</p></div>
        <div class="detail-item"><label>Allergies</label><p>${App.escapeHTML(p.allergies || 'None')}</p></div>
        <div class="detail-item"><label>Blood Group</label><p>${App.escapeHTML(p.bloodGroup || '-')}</p></div>
      </div>
      <div style="margin-top:24px;">
        <h4 style="margin-bottom:12px;">Previous Diagnoses (from prescriptions)</h4>
        ${rxs.length ? `<div class="simple-list">${rxs.map(r => `
          <div class="simple-list-item">
            <div><p class="sli-title">${App.escapeHTML(r.diagnosis || 'Diagnosis')}</p><p class="sli-sub">${App.fmtDate(r.date)} • ${App.escapeHTML(App.getDoctorName(r.doctorId))}</p></div>
            <div class="sli-meta">${App.statusBadge(r.status)}</div>
          </div>`).join('')}</div>` : '<p class="text-muted text-sm">No diagnosis records found.</p>'}
      </div>`;

    App.qs('#tab-appointments').innerHTML = appts.length ? `
      <div class="table-wrap"><table class="table" style="min-width:520px;">
        <thead><tr><th>Date</th><th>Time</th><th>Doctor</th><th>Reason</th><th>Status</th></tr></thead>
        <tbody>${appts.map(a => `<tr>
          <td>${App.fmtDate(a.date)}</td><td>${App.escapeHTML(a.time)}</td><td>${App.escapeHTML(App.getDoctorName(a.doctorId))}</td>
          <td>${App.escapeHTML(a.reason || '-')}</td><td>${App.statusBadge(a.status)}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<p class="text-muted">No appointments found for this patient.</p>';

    App.qs('#tab-prescriptions').innerHTML = rxs.length ? `
      <div class="table-wrap"><table class="table" style="min-width:520px;">
        <thead><tr><th>ID</th><th>Date</th><th>Doctor</th><th>Diagnosis</th><th>Status</th></tr></thead>
        <tbody>${rxs.map(r => `<tr>
          <td><span class="cell-primary">${App.escapeHTML(r.id)}</span></td><td>${App.fmtDate(r.date)}</td>
          <td>${App.escapeHTML(App.getDoctorName(r.doctorId))}</td><td>${App.escapeHTML(r.diagnosis || '-')}</td><td>${App.statusBadge(r.status)}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<p class="text-muted">No prescriptions found for this patient.</p>';

    App.qs('#tab-billing').innerHTML = bills.length ? `
      <div class="table-wrap"><table class="table" style="min-width:520px;">
        <thead><tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead>
        <tbody>${bills.map(b => `<tr>
          <td><span class="cell-primary">${App.escapeHTML(b.id)}</span></td><td>${App.fmtDate(b.date)}</td>
          <td>${App.fmtCurrency(b.total)}</td><td>${App.escapeHTML(b.paymentMethod || '-')}</td><td>${App.statusBadge(b.status)}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<p class="text-muted">No billing records found for this patient.</p>';
  }

  function renderOwnProfile() {
    const p = Store.getById('patients', session.patientId);
    const main = App.qs('.page-content');
    if (!p) { main.innerHTML += '<div class="card"><div class="card-body"><p class="text-muted">Patient record not found.</p></div></div>'; return; }
    // Render a friendly profile card inline
    const data = Store.getData();
    const container = document.createElement('div');
    container.id = 'patientSelfView';
    container.innerHTML = `
      <div class="card mb-24">
        <div class="profile-header">
          <div class="profile-identity">
            <div class="avatar xl ${App.avatarColor(p.name)}">${App.getInitials(p.name)}</div>
            <div>
              <h2 class="profile-name">${App.escapeHTML(p.name)}</h2>
              <div class="profile-meta">
                <span>${App.escapeHTML(p.id)}</span><span class="sep">•</span>
                <span>${App.escapeHTML(p.gender || '')}</span><span class="sep">•</span>
                <span>${App.calcAge(p.dob)} years</span><span class="sep">•</span>
                <span>Blood Group: ${App.escapeHTML(p.bloodGroup || '-')}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="card-body" style="padding-top:0;">
          <div class="tabs" id="selfTabs" style="padding:0; margin:0 -24px 20px; padding-left:24px; padding-right:24px;">
            <button class="tab-btn active" data-tab="personal">Personal Info</button>
            <button class="tab-btn" data-tab="medical">Medical History</button>
            <button class="tab-btn" data-tab="appointments">Appointments</button>
            <button class="tab-btn" data-tab="prescriptions">Prescriptions</button>
            <button class="tab-btn" data-tab="billing">Billing</button>
          </div>
          <div class="tab-panel active" id="self-tab-personal"></div>
          <div class="tab-panel" id="self-tab-medical"></div>
          <div class="tab-panel" id="self-tab-appointments"></div>
          <div class="tab-panel" id="self-tab-prescriptions"></div>
          <div class="tab-panel" id="self-tab-billing"></div>
        </div>
      </div>`;
    main.appendChild(container);

    // fill tabs using same renderer but targeting self-tab ids
    // temporarily map
    const map = {
      'tab-personal': 'self-tab-personal',
      'tab-medical': 'self-tab-medical',
      'tab-appointments': 'self-tab-appointments',
      'tab-prescriptions': 'self-tab-prescriptions',
      'tab-billing': 'self-tab-billing'
    };
    // render into the modal targets then copy? easier to render manually
    renderProfileTabs(p);
    Object.keys(map).forEach(src => {
      const from = document.getElementById(src);
      const to = document.getElementById(map[src]);
      if (from && to) to.innerHTML = from.innerHTML;
    });

    container.querySelectorAll('#selfTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('#selfTabs .tab-btn').forEach(b => b.classList.remove('active'));
        container.querySelectorAll('.tab-panel').forEach(pnl => pnl.classList.remove('active'));
        btn.classList.add('active');
        container.querySelector('#self-tab-' + btn.dataset.tab).classList.add('active');
      });
    });

    // Hide the modal-based profile on patient view (we used it for rendering)
    App.qs('#patientProfileModal').style.display = 'none';
    App.qs('#patientModal'); // keep
  }

  document.addEventListener('DOMContentLoaded', init);
})();
