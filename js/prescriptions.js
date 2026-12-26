/* Prescriptions module */
(function () {
  let session;
  let editingId = null;

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin','doctor','patient']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'prescriptions.html');
    App.initShell();
    applyRole();
    bind();
    populateSelects();
    resetForm();
    renderHistory();
    handleDeepLink();
    App.initIcons();
  }

  function isPatient() { return session.role === 'patient'; }
  function isDoctor() { return session.role === 'doctor'; }
  function canCreate() { return session.role === 'admin' || session.role === 'doctor'; }

  function applyRole() {
    if (isPatient()) {
      App.qs('#rxPageTitle').textContent = 'My Prescriptions';
      App.qs('#rxPageSub').textContent = 'View and download your prescriptions.';
      App.qs('#rxFormCard').style.display = 'none';
      App.qs('#newRxBtn').style.display = 'none';
    }
    if (isDoctor()) {
      // doctor can create
      App.qs('#rxDoctor').disabled = true;
    }
  }

  function bind() {
    App.qs('#addMedicineBtn').addEventListener('click', () => addMedicineRow());
    App.qs('#saveRxBtn').addEventListener('click', save);
    App.qs('#rxClearBtn').addEventListener('click', resetForm);
    App.qs('#newRxBtn').addEventListener('click', resetForm);
    App.qs('#printRxBtn').addEventListener('click', printPreview);
    App.qs('#rxSearch').addEventListener('input', App.debounce(renderHistory, 200));
    ['rxPatient','rxDoctor','rxDate','rxDiagnosis','rxSymptoms','rxNotes','rxFollowUp'].forEach(id => {
      const el = App.qs('#'+id);
      el.addEventListener('input', updatePreview);
      el.addEventListener('change', updatePreview);
    });
    document.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove-med]');
      const view = e.target.closest('[data-view-rx]');
      const edit = e.target.closest('[data-edit-rx]');
      const print = e.target.closest('[data-print-rx]');
      if (rm) { rm.closest('.medicine-row').remove(); updatePreview(); }
      if (view) loadIntoPreview(view.getAttribute('data-view-rx'));
      if (edit) editRx(edit.getAttribute('data-edit-rx'));
      if (print) { loadIntoPreview(print.getAttribute('data-print-rx')); setTimeout(printPreview, 200); }
    });
    App.qs('#medicinesContainer').addEventListener('input', updatePreview);
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add' && canCreate()) resetForm(true);
  }

  function populateSelects() {
    const data = Store.getData();
    const pSel = App.qs('#rxPatient');
    const dSel = App.qs('#rxDoctor');
    pSel.innerHTML = '<option value="">Select patient</option>' + (data.patients||[]).map(p => `<option value="${p.id}">${App.escapeHTML(p.name)} (${p.id})</option>`).join('');
    dSel.innerHTML = '<option value="">Select doctor</option>' + (data.doctors||[]).map(d => `<option value="${d.id}">${App.escapeHTML(d.name)}</option>`).join('');
    if (isDoctor()) {
      dSel.value = session.doctorId || '';
      dSel.disabled = true;
    }
    if (isPatient()) {
      pSel.innerHTML = '';
    }
  }

  function addMedicineRow(med) {
    const m = med || { name:'', dosage:'', frequency:'', duration:'', instructions:'' };
    const row = document.createElement('div');
    row.className = 'medicine-row';
    row.innerHTML = `
      <div class="form-group med-name"><label class="form-label">Medicine name</label><input class="form-control med-field" data-med="name" placeholder="Medicine name" value="${App.escapeHTML(m.name)}"></div>
      <div class="form-group"><label class="form-label">Dosage</label><input class="form-control med-field" data-med="dosage" placeholder="1 tablet" value="${App.escapeHTML(m.dosage)}"></div>
      <div class="form-group"><label class="form-label">Frequency</label><input class="form-control med-field" data-med="frequency" placeholder="Twice daily" value="${App.escapeHTML(m.frequency)}"></div>
      <div class="form-group"><label class="form-label">Duration</label><input class="form-control med-field" data-med="duration" placeholder="5 days" value="${App.escapeHTML(m.duration)}"></div>
      <div class="form-group"><label class="form-label">Instructions</label><input class="form-control med-field" data-med="instructions" placeholder="After food" value="${App.escapeHTML(m.instructions)}"></div>
      <div class="form-group" style="display:flex;align-items:flex-end;"><button type="button" class="icon-btn danger" data-remove-med title="Remove"><i data-lucide="trash-2"></i></button></div>
    `;
    App.qs('#medicinesContainer').appendChild(row);
    App.initIcons(row);
    updatePreview();
  }

  function getMedicines() {
    return Array.from(App.qsa('.medicine-row')).map(row => {
      const get = (k) => row.querySelector(`[data-med="${k}"]`)?.value.trim() || '';
      return { name: get('name'), dosage: get('dosage'), frequency: get('frequency'), duration: get('duration'), instructions: get('instructions') };
    }).filter(m => m.name || m.dosage || m.frequency || m.duration || m.instructions);
  }

  function resetForm(focus) {
    if (!canCreate() && !focus) return;
    editingId = null;
    App.qs('#rxId').value = '';
    App.qs('#rxPatient').value = '';
    if (!isDoctor()) App.qs('#rxDoctor').value = session.doctorId || '';
    else App.qs('#rxDoctor').value = session.doctorId || '';
    App.qs('#rxDate').value = App.todayISO();
    App.qs('#rxFollowUp').value = '';
    App.qs('#rxDiagnosis').value = '';
    App.qs('#rxSymptoms').value = '';
    App.qs('#rxNotes').value = '';
    App.qs('#rxStatus').value = 'Finalized';
    App.qs('#medicinesContainer').innerHTML = '';
    addMedicineRow();
    App.qs('#rxFormTitle').textContent = 'Create Prescription';
    App.clearErrors(App.qs('#rxForm'));
    App.qs('#rxMedicinesError').textContent = '';
    updatePreview();
    if (focus) App.qs('#rxPatient').focus();
  }

  function updatePreview() {
    const p = Store.getById('patients', App.qs('#rxPatient').value);
    const d = Store.getById('doctors', App.qs('#rxDoctor').value);
    App.qs('#pvPatient').textContent = p ? `${p.name} (${p.id})` : '—';
    App.qs('#pvDoctor').textContent = d ? d.name : '—';
    App.qs('#pvDate').textContent = App.qs('#rxDate').value ? App.fmtDate(App.qs('#rxDate').value) : '—';
    App.qs('#pvId').textContent = App.qs('#rxId').value || 'New';
    App.qs('#pvDiagnosis').textContent = App.qs('#rxDiagnosis').value.trim() || '—';
    App.qs('#pvSymptoms').textContent = App.qs('#rxSymptoms').value.trim() ? 'Symptoms: ' + App.qs('#rxSymptoms').value.trim() : '';
    App.qs('#pvNotes').textContent = App.qs('#rxNotes').value.trim() || '—';
    App.qs('#pvFollowUp').textContent = App.qs('#rxFollowUp').value ? App.fmtDate(App.qs('#rxFollowUp').value) : '—';
    App.qs('#pvSign').textContent = d ? d.name : 'Doctor';
    const meds = getMedicines();
    App.qs('#pvMedicines').innerHTML = meds.length ? `
      <div class="rx-table-wrap"><table class="rx-table"><thead><tr><th>#</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead>
      <tbody>${meds.map((m,i)=>`<tr><td>${i+1}</td><td>${App.escapeHTML(m.name||'-')}</td><td>${App.escapeHTML(m.dosage||'-')}</td><td>${App.escapeHTML(m.frequency||'-')}</td><td>${App.escapeHTML(m.duration||'-')}</td><td>${App.escapeHTML(m.instructions||'-')}</td></tr>`).join('')}</tbody></table></div>
    ` : '<p class="text-muted text-sm">No medicines added yet.</p>';
  }

  function save() {
    if (!canCreate()) return;
    App.clearErrors(App.qs('#rxForm'));
    App.qs('#rxMedicinesError').textContent = '';
    const patientId = App.qs('#rxPatient').value;
    const doctorId = App.qs('#rxDoctor').value;
    const date = App.qs('#rxDate').value;
    const diagnosis = App.qs('#rxDiagnosis').value.trim();
    const meds = getMedicines();
    let ok = true;
    if (!patientId) { App.showFieldError(App.qs('#rxForm'), 'rxPatient', 'Select a patient.'); ok = false; }
    if (!doctorId) { App.showFieldError(App.qs('#rxForm'), 'rxDoctor', 'Select a doctor.'); ok = false; }
    if (!diagnosis) { App.showFieldError(App.qs('#rxForm'), 'rxDiagnosis', 'Diagnosis is required.'); ok = false; }
    if (!meds.length) { App.qs('#rxMedicinesError').textContent = 'Add at least one medicine.'; ok = false; }
    if (!ok) return;

    const id = App.qs('#rxId').value || Store.generateId('RX-', 'prescriptionSeq');
    const record = {
      id, patientId, doctorId, date: date || App.todayISO(),
      diagnosis,
      symptoms: App.qs('#rxSymptoms').value.trim(),
      medicines: meds,
      notes: App.qs('#rxNotes').value.trim(),
      followUp: App.qs('#rxFollowUp').value || '',
      status: App.qs('#rxStatus').value || 'Finalized',
      appointmentId: null
    };
    const existing = Store.getById('prescriptions', id);
    Store.upsert('prescriptions', record);
    Store.addActivity(`<strong>Prescription ${existing ? 'updated' : 'created'}:</strong> ${id} for ${App.escapeHTML(App.getPatientName(patientId))}`, 'file-prescription', 'teal');
    App.qs('#rxId').value = id;
    updatePreview();
    renderHistory();
    App.showToast(`Prescription ${existing ? 'updated' : 'saved'} successfully.`, 'success');
  }

  function editRx(id) {
    if (!canCreate()) { loadIntoPreview(id); return; }
    const r = Store.getById('prescriptions', id);
    if (!r) return;
    editingId = id;
    App.qs('#rxId').value = r.id;
    App.qs('#rxPatient').value = r.patientId;
    App.qs('#rxDoctor').value = r.doctorId;
    if (isDoctor()) App.qs('#rxDoctor').disabled = true;
    App.qs('#rxDate').value = r.date || '';
    App.qs('#rxFollowUp').value = r.followUp || '';
    App.qs('#rxDiagnosis').value = r.diagnosis || '';
    App.qs('#rxSymptoms').value = r.symptoms || '';
    App.qs('#rxNotes').value = r.notes || '';
    App.qs('#rxStatus').value = r.status || 'Finalized';
    App.qs('#medicinesContainer').innerHTML = '';
    (r.medicines && r.medicines.length ? r.medicines : [{}]).forEach(m => addMedicineRow(m));
    App.qs('#rxFormTitle').textContent = 'Edit Prescription';
    updatePreview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function loadIntoPreview(id) {
    const r = Store.getById('prescriptions', id);
    if (!r) return;
    // If patient, just show in preview
    if (isPatient()) {
      App.qs('#pvPatient').textContent = `${App.getPatientName(r.patientId)} (${r.patientId})`;
      App.qs('#pvDoctor').textContent = App.getDoctorName(r.doctorId);
      App.qs('#pvDate').textContent = App.fmtDate(r.date);
      App.qs('#pvId').textContent = r.id;
      App.qs('#pvDiagnosis').textContent = r.diagnosis || '—';
      App.qs('#pvSymptoms').textContent = r.symptoms ? 'Symptoms: ' + r.symptoms : '';
      App.qs('#pvNotes').textContent = r.notes || '—';
      App.qs('#pvFollowUp').textContent = r.followUp ? App.fmtDate(r.followUp) : '—';
      App.qs('#pvSign').textContent = App.getDoctorName(r.doctorId);
      const meds = r.medicines || [];
      App.qs('#pvMedicines').innerHTML = meds.length ? `
        <div class="rx-table-wrap"><table class="rx-table"><thead><tr><th>#</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead>
        <tbody>${meds.map((m,i)=>`<tr><td>${i+1}</td><td>${App.escapeHTML(m.name||'-')}</td><td>${App.escapeHTML(m.dosage||'-')}</td><td>${App.escapeHTML(m.frequency||'-')}</td><td>${App.escapeHTML(m.duration||'-')}</td><td>${App.escapeHTML(m.instructions||'-')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="text-muted text-sm">No medicines.</p>';
      // show a modal-like preview for patient
      showRxModal(r);
      return;
    }
    editRx(id);
  }

  function showRxModal(r) {
    let modal = document.getElementById('rxViewModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'modal-overlay'; modal.id = 'rxViewModal';
      modal.innerHTML = `<div class="modal modal-lg"><div class="modal-header"><div><h3 class="modal-title">Prescription</h3><p class="modal-subtitle" id="rxViewSub"></p></div><button class="modal-close" data-close-modal="rxViewModal" aria-label="Close"><i data-lucide="x"></i></button></div><div class="modal-body" id="rxViewBody"></div><div class="modal-footer"><button class="btn btn-outline" data-close-modal="rxViewModal">Close</button><button class="btn btn-primary" id="rxViewPrintBtn"><i data-lucide="printer"></i>Print / Download PDF</button></div></div>`;
      document.body.appendChild(modal);
      modal.addEventListener('click', (e) => { if (e.target === modal) App.closeModal('rxViewModal'); });
      modal.querySelector('[data-close-modal]').addEventListener('click', () => App.closeModal('rxViewModal'));
      modal.querySelector('#rxViewPrintBtn').addEventListener('click', () => window.print());
    }
    App.qs('#rxViewSub').textContent = r.id;
    App.qs('#rxViewBody').innerHTML = document.getElementById('rxPreview').outerHTML.replace('id="rxPreview"', 'id="rxPreviewClone"');
    App.initIcons(modal);
    App.openModal('rxViewModal');
  }

  function renderHistory() {
    const q = (App.qs('#rxSearch').value || '').toLowerCase().trim();
    let list = Store.getData().prescriptions || [];
    if (isPatient()) list = list.filter(r => r.patientId === session.patientId);
    if (isDoctor()) list = list.filter(r => r.doctorId === session.doctorId);
    if (q) list = list.filter(r => [r.id, App.getPatientName(r.patientId), App.getDoctorName(r.doctorId), r.diagnosis].some(v => String(v||'').toLowerCase().includes(q)));
    list.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    const tbody = App.qs('#rxTableBody');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state" style="padding:28px 0;"><p>No prescriptions found.</p></div></td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(r => `
      <tr>
        <td><span class="cell-primary">${App.escapeHTML(r.id)}</span></td>
        <td>${App.fmtDate(r.date)}</td>
        <td>${App.escapeHTML(App.getPatientName(r.patientId))}</td>
        <td>${App.escapeHTML(App.getDoctorName(r.doctorId))}</td>
        <td>${App.escapeHTML(r.diagnosis || '-')}</td>
        <td>${App.statusBadge(r.status)}</td>
        <td><div class="table-actions">
          <button class="icon-btn" data-view-rx="${r.id}" title="View"><i data-lucide="eye"></i></button>
          ${canCreate() ? `<button class="icon-btn" data-edit-rx="${r.id}" title="Edit"><i data-lucide="pencil"></i></button>` : ''}
          <button class="icon-btn" data-print-rx="${r.id}" title="Print"><i data-lucide="printer"></i></button>
        </div></td>
      </tr>`).join('');
    App.initIcons(tbody);
  }

  function printPreview() {
    window.print();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
