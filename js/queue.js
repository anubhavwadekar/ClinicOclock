/* OPD Queue module */
(function () {
  let session;
  let selectedDoctor = '';

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin', 'doctor', 'receptionist']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'queue.html');
    App.initShell();
    bind();
    populateDoctors();
    render();
    App.initIcons();
  }

  function bind() {
    App.qs('#queueDoctorFilter').addEventListener('change', (e) => { selectedDoctor = e.target.value; render(); });
    App.qs('#addToQueueBtn').addEventListener('click', openAddModal);
    App.qs('#confirmAddQueueBtn').addEventListener('click', addToQueue);
    App.qs('#queueFormDoctor').addEventListener('change', populateAppointmentOptions);
    App.qs('#callNextBtn').addEventListener('click', callNext);
    App.qs('#completeCurrentBtn').addEventListener('click', completeCurrent);
    App.qs('#skipCurrentBtn').addEventListener('click', skipCurrent);

    document.addEventListener('click', (e) => {
      const call = e.target.closest('[data-call-token]');
      const skip = e.target.closest('[data-skip-token]');
      const recall = e.target.closest('[data-recall-token]');
      const complete = e.target.closest('[data-complete-token]');
      if (call) setStatus(call.getAttribute('data-call-token'), 'In Consultation');
      if (skip) setStatus(skip.getAttribute('data-skip-token'), 'Skipped');
      if (recall) setStatus(recall.getAttribute('data-recall-token'), 'Waiting');
      if (complete) setStatus(complete.getAttribute('data-complete-token'), 'Completed');
    });
  }

  function populateDoctors() {
    const data = Store.getData();
    const docs = data.doctors || [];
    const sel = App.qs('#queueDoctorFilter');
    const formSel = App.qs('#queueFormDoctor');
    const options = '<option value="">All Doctors</option>' + docs.map(d => `<option value="${d.id}">${App.escapeHTML(d.name)}</option>`).join('');
    sel.innerHTML = options;
    formSel.innerHTML = '<option value="">Select doctor</option>' + docs.map(d => `<option value="${d.id}">${App.escapeHTML(d.name)}</option>`).join('');
    if (session.role === 'doctor') {
      selectedDoctor = session.doctorId || (docs[0]?.id || '');
      sel.value = selectedDoctor;
      sel.disabled = true;
      formSel.value = selectedDoctor;
    } else {
      selectedDoctor = docs[0]?.id || '';
      sel.value = selectedDoctor;
    }
  }

  function getQueue() {
    let list = Store.getData().queue || [];
    if (selectedDoctor) list = list.filter(q => q.doctorId === selectedDoctor);
    const order = { 'In Consultation': 0, 'Waiting': 1, 'Skipped': 2, 'Completed': 3 };
    return list.slice().sort((a,b) => (order[a.status]??9) - (order[b.status]??9) || String(a.token).localeCompare(String(b.token)));
  }

  function render() {
    const list = getQueue();
    const waiting = list.filter(q => q.status === 'Waiting').length;
    const inConsult = list.filter(q => q.status === 'In Consultation').length;
    const completed = list.filter(q => q.status === 'Completed').length;
    App.qs('#qWaiting').textContent = waiting;
    App.qs('#qInConsult').textContent = inConsult;
    App.qs('#qCompleted').textContent = completed;

    const current = list.find(q => q.status === 'In Consultation');
    App.qs('#nowToken').textContent = current ? current.token : '—';
    App.qs('#nowPatient').textContent = current ? App.getPatientName(current.patientId) : 'No patient in consultation';
    App.qs('#nowMeta').textContent = current ? `${App.getDoctorName(current.doctorId)} • Checked in ${current.checkInTime || ''}` : 'Call the next patient to begin consultation.';

    const listEl = App.qs('#queueList');
    if (!list.length) {
      listEl.innerHTML = '<div class="empty-state" style="padding:28px 0;"><div class="empty-icon"><i data-lucide="list-ordered"></i></div><h4>No queue entries</h4><p>Add a checked-in appointment to generate a token.</p></div>';
    } else {
      listEl.innerHTML = list.map(q => {
        const p = App.getPatient(q.patientId);
        const cls = q.status === 'In Consultation' ? 'is-consultation' : q.status === 'Waiting' ? 'is-waiting' : q.status === 'Completed' ? 'is-completed' : 'is-skipped';
        return `<div class="queue-card ${cls}">
          <div class="queue-token">${App.escapeHTML(q.token)}</div>
          <div class="queue-info">
            <p class="queue-name">${App.escapeHTML(p?.name || 'Unknown')}</p>
            <p class="queue-meta">${App.escapeHTML(App.getDoctorName(q.doctorId))} • ${App.escapeHTML(q.checkInTime || '')}</p>
          </div>
          ${App.statusBadge(q.status)}
          <div class="queue-actions">
            ${q.status === 'Waiting' ? `<button class="btn btn-sm btn-outline" data-call-token="${q.id}">Call</button><button class="icon-btn" data-skip-token="${q.id}" title="Skip"><i data-lucide="skip-forward"></i></button>` : ''}
            ${q.status === 'In Consultation' ? `<button class="btn btn-sm btn-primary" data-complete-token="${q.id}">Complete</button>` : ''}
            ${q.status === 'Skipped' ? `<button class="btn btn-sm btn-outline" data-recall-token="${q.id}">Recall</button>` : ''}
          </div>
        </div>`;
      }).join('');
    }

    const nextUp = list.filter(q => q.status === 'Waiting').slice(0, 4);
    App.qs('#nextUpList').innerHTML = nextUp.length ? nextUp.map((q, i) => `
      <div class="simple-list-item">
        <div class="user-cell"><div class="avatar sm ${App.avatarColor(App.getPatientName(q.patientId))}">${App.getInitials(App.getPatientName(q.patientId))}</div>
        <div><p class="sli-title">${App.escapeHTML(App.getPatientName(q.patientId))}</p><p class="sli-sub">Token ${App.escapeHTML(q.token)}</p></div></div>
        <span class="badge ${i===0?'badge-amber':'badge-blue'}">${i===0?'Next':'Waiting'}</span>
      </div>`).join('') : '<p class="text-muted text-sm">No waiting patients.</p>';

    App.initIcons(App.qs('.page-content'));
  }

  function openAddModal() {
    App.qs('#queueFormError').textContent = '';
    const docSel = App.qs('#queueFormDoctor');
    if (selectedDoctor) docSel.value = selectedDoctor;
    if (session.role === 'doctor') docSel.disabled = true;
    populateAppointmentOptions();
    App.openModal('queueModal');
  }

  function populateAppointmentOptions() {
    const docId = App.qs('#queueFormDoctor').value;
    const data = Store.getData();
    const today = App.todayISO();
    const queuedAptIds = new Set((data.queue || []).map(q => q.appointmentId));
    const apts = (data.appointments || []).filter(a => a.date === today && (!docId || a.doctorId === docId) && !queuedAptIds.has(a.id) && a.status !== 'Cancelled' && a.status !== 'No Show');
    const sel = App.qs('#queueFormAppointment');
    sel.innerHTML = apts.length
      ? '<option value="">Select appointment</option>' + apts.map(a => `<option value="${a.id}">${App.escapeHTML(App.getPatientName(a.patientId))} — ${App.escapeHTML(a.time)} (${a.id})</option>`).join('')
      : '<option value="">No eligible appointments for today</option>';
  }

  function addToQueue() {
    const docId = App.qs('#queueFormDoctor').value;
    const aptId = App.qs('#queueFormAppointment').value;
    const err = App.qs('#queueFormError');
    err.textContent = '';
    if (!docId) { err.textContent = 'Please select a doctor.'; return; }
    if (!aptId) { err.textContent = 'Please select an appointment.'; return; }
    const data = Store.getData();
    const apt = (data.appointments || []).find(a => a.id === aptId);
    if (!apt) { err.textContent = 'Appointment not found.'; return; }
    // Generate token
    const tokenNum = (function(){ const n = Store.generateId('', 'token').replace(/^0*/,''); return n; })();
    const token = 'A-' + String(tokenNum).padStart(3, '0');
    const now = new Date();
    const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const entry = {
      id: Store.generateId('Q-', 'queue'),
      token,
      appointmentId: apt.id,
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      status: 'Waiting',
      checkInTime: time,
      priority: 'Normal',
      date: Store.todayISO()
    };
    Store.upsert('queue', entry);
    // also mark appointment as Waiting if scheduled/confirmed
    if (['Scheduled','Confirmed'].includes(apt.status)) {
      Store.upsert('appointments', { ...apt, status: 'Waiting' });
    }
    Store.addActivity(`<strong>Token generated:</strong> ${token} for ${App.escapeHTML(App.getPatientName(apt.patientId))}`, 'ticket', 'teal');
    App.closeModal('queueModal');
    App.showToast(`Token ${token} generated.`, 'success');
    render();
  }

  function setStatus(queueId, status) {
    const data = Store.getData();
    const item = (data.queue || []).find(q => q.id === queueId);
    if (!item) return;
    if (status === 'In Consultation') {
      (data.queue || []).forEach(q => {
        if (q.doctorId === item.doctorId && q.status === 'In Consultation' && q.id !== item.id) {
          Store.upsert('queue', { ...q, status: 'Waiting' });
        }
      });
      const apt = (data.appointments || []).find(a => a.id === item.appointmentId);
      if (apt) Store.upsert('appointments', { ...apt, status: 'In Consultation' });
    }
    if (status === 'Completed') {
      const apt = (data.appointments || []).find(a => a.id === item.appointmentId);
      if (apt) Store.upsert('appointments', { ...apt, status: 'Completed' });
    }
    if (status === 'Waiting') {
      const apt = (data.appointments || []).find(a => a.id === item.appointmentId);
      if (apt && apt.status !== 'Completed') Store.upsert('appointments', { ...apt, status: 'Waiting' });
    }
    Store.upsert('queue', { ...item, status });
    Store.addActivity(`<strong>Queue updated:</strong> Token ${item.token} marked as ${status}`, 'list-ordered', 'amber');
    render();
  }

  function callNext() {
    const list = getQueue();
    const next = list.find(q => q.status === 'Waiting');
    if (!next) { App.showToast('No waiting patients in the queue.', 'info'); return; }
    setStatus(next.id, 'In Consultation');
  }
  function completeCurrent() {
    const list = getQueue();
    const current = list.find(q => q.status === 'In Consultation');
    if (!current) { App.showToast('No patient is currently in consultation.', 'info'); return; }
    setStatus(current.id, 'Completed');
  }
  function skipCurrent() {
    const list = getQueue();
    const current = list.find(q => q.status === 'In Consultation');
    if (!current) { App.showToast('No patient is currently in consultation.', 'info'); return; }
    setStatus(current.id, 'Skipped');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
