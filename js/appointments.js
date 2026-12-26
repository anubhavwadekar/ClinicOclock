/* Appointments module */
(function () {
  let session;
  let editingId = null;
  let calMonth = new Date();

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin', 'doctor', 'receptionist', 'patient']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, session.role === 'patient' && location.search.includes('action=book') ? 'appointments-book' : 'appointments.html');
    App.initShell();
    applyRole();
    bind();
    populateFilters();
    populateFormOptions();
    render();
    handleDeepLink();
    App.initIcons();
  }

  function isPatient() { return session.role === 'patient'; }
  function isDoctor() { return session.role === 'doctor'; }
  function canManageAll() { return session.role === 'admin' || session.role === 'receptionist'; }

  function applyRole() {
    if (isPatient()) {
      App.qs('#aptsPageTitle').textContent = 'My Appointments';
      App.qs('#aptsPageSub').textContent = 'View and manage your appointments.';
      App.qs('#bookAppointmentBtn').innerHTML = '<i data-lucide="calendar-plus"></i>Book Appointment';
      App.qs('#aptDoctorFilter').closest('.form-group')?.classList.add('hidden');
    }
    if (isDoctor()) {
      App.qs('#aptsPageTitle').textContent = 'My Appointments';
      App.qs('#aptsPageSub').textContent = 'View and manage your scheduled appointments.';
      App.qs('#bookAppointmentBtn').style.display = 'none';
    }
  }

  function bind() {
    App.qs('#bookAppointmentBtn').addEventListener('click', () => openForm());
    App.qs('#saveAppointmentBtn').addEventListener('click', save);
    ['aptSearch','aptDateFilter','aptStatusFilter','aptDoctorFilter'].forEach(id => {
      const el = App.qs('#'+id);
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { render(); });
    });
    App.qs('#aptTableViewBtn').addEventListener('click', () => setView('table'));
    App.qs('#aptCalendarViewBtn').addEventListener('click', () => setView('calendar'));
    App.qs('#calPrev').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth()-1); renderCalendar(); });
    App.qs('#calNext').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth()+1); renderCalendar(); });
    App.qs('#calToday').addEventListener('click', () => { calMonth = new Date(); renderCalendar(); });
    App.qs('#aptDoctor').addEventListener('change', syncTimeSlots);

    document.addEventListener('click', (e) => {
      const view = e.target.closest('[data-view-apt]');
      const edit = e.target.closest('[data-edit-apt]');
      const cancel = e.target.closest('[data-cancel-apt]');
      const status = e.target.closest('[data-status-apt]');
      if (view) openView(view.getAttribute('data-view-apt'));
      if (edit) openForm(edit.getAttribute('data-edit-apt'));
      if (cancel) cancelApt(cancel.getAttribute('data-cancel-apt'));
      if (status) updateStatus(status.getAttribute('data-status-apt'), status.getAttribute('data-status-val'));
    });
  }

  function setView(view) {
    const table = view === 'table';
    App.qs('#aptTableCard').classList.toggle('hidden', !table);
    App.qs('#aptCalendarCard').classList.toggle('hidden', table);
    App.qs('#aptTableViewBtn').classList.toggle('active', table);
    App.qs('#aptCalendarViewBtn').classList.toggle('active', !table);
    if (!table) renderCalendar();
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    if ((params.get('action') === 'add' || params.get('action') === 'book')) openForm();
  }

  function populateFilters() {
    const docSel = App.qs('#aptDoctorFilter');
    const doctors = Store.getData().doctors || [];
    docSel.innerHTML = '<option value="">All Doctors</option>' + doctors.map(d => `<option value="${App.escapeHTML(d.id)}">${App.escapeHTML(d.name)}</option>`).join('');
    if (isDoctor()) {
      docSel.value = session.doctorId || '';
      docSel.style.display = 'none';
    }
  }

  function populateFormOptions() {
    const data = Store.getData();
    const patientSel = App.qs('#aptPatient');
    const doctorSel = App.qs('#aptDoctor');
    const patients = data.patients || [];
    const doctors = data.doctors || [];
    patientSel.innerHTML = '<option value="">Select patient</option>' + patients.map(p => `<option value="${p.id}">${App.escapeHTML(p.name)} (${p.id})</option>`).join('');
    doctorSel.innerHTML = '<option value="">Select doctor</option>' + doctors.map(d => `<option value="${d.id}">${App.escapeHTML(d.name)} — ${App.escapeHTML(d.specialization)}</option>`).join('');
    syncTimeSlots();

    if (isPatient()) {
      patientSel.value = session.patientId || '';
      patientSel.disabled = true;
      // hide status field for patient
      App.qs('#aptStatus').value = 'Scheduled';
      App.qs('#aptStatus').disabled = true;
    } else {
      patientSel.disabled = false;
      App.qs('#aptStatus').disabled = false;
    }
  }

  function syncTimeSlots() {
    const sel = App.qs('#aptTime');
    const current = sel.value;
    const slots = [];
    const start = 9 * 60; // 9:00 AM
    const end = 18 * 60; // 6:00 PM
    for (let m = start; m < end; m += 20) {
      const h = Math.floor(m/60);
      const min = m % 60;
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = ((h + 11) % 12) + 1;
      const label = `${String(h12).padStart(2,'0')}:${String(min).padStart(2,'0')} ${ampm}`;
      slots.push(label);
    }
    sel.innerHTML = '<option value="">Select time slot</option>' + slots.map(s => `<option value="${s}">${s}</option>`).join('');
    if (current) sel.value = current;
  }

  function getFiltered() {
    const data = Store.getData();
    let list = data.appointments || [];
    const q = (App.qs('#aptSearch').value || '').toLowerCase().trim();
    const date = App.qs('#aptDateFilter').value;
    const status = App.qs('#aptStatusFilter').value;
    const doctor = App.qs('#aptDoctorFilter').value;
    if (isPatient()) list = list.filter(a => a.patientId === session.patientId);
    if (isDoctor()) list = list.filter(a => a.doctorId === session.doctorId);
    if (q) list = list.filter(a => {
      const p = App.getPatientName(a.patientId).toLowerCase();
      const d = App.getDoctorName(a.doctorId).toLowerCase();
      return [a.id, p, d, a.reason, a.status].some(v => String(v||'').toLowerCase().includes(q));
    });
    if (date) list = list.filter(a => a.date === date);
    if (status) list = list.filter(a => a.status === status);
    if (doctor) list = list.filter(a => a.doctorId === doctor);
    return list.sort((a,b) => (b.date||'').localeCompare(a.date||'') || App.timeToMinutes(a.time)-App.timeToMinutes(b.time));
  }

  function render() {
    const list = getFiltered();
    App.qs('#aptsCount').textContent = `${list.length} appointment${list.length===1?'':'s'}`;
    const tbody = App.qs('#appointmentsTableBody');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-icon"><i data-lucide="calendar-x"></i></div><h4>No appointments found</h4><p>Try adjusting filters or book a new appointment.</p></div></td></tr>`;
      App.initIcons(tbody);
    } else {
      tbody.innerHTML = list.map(a => {
        const p = App.getPatient(a.patientId);
        const d = App.getDoctor(a.doctorId);
        const canEdit = canManageAll() || (isPatient() && ['Scheduled','Confirmed'].includes(a.status));
        const canCancel = (canManageAll() || isPatient()) && !['Completed','Cancelled','No Show'].includes(a.status);
        return `<tr>
          <td><span class="cell-primary">${App.escapeHTML(a.id)}</span></td>
          <td><div class="user-cell"><div class="avatar sm ${App.avatarColor(p?.name)}">${App.getInitials(p?.name||'U')}</div><div><p class="name">${App.escapeHTML(p?.name||'Unknown')}</p><p class="cell-muted">${App.escapeHTML(a.patientId)}</p></div></div></td>
          <td><div>${App.escapeHTML(d?.name||'Unknown')}</div><div class="cell-muted">${App.escapeHTML(d?.specialization||'')}</div></td>
          <td>${App.fmtDate(a.date)}</td>
          <td>${App.escapeHTML(a.time)}</td>
          <td>${App.statusBadge(a.status)}</td>
          <td><div class="table-actions">
            <button class="icon-btn" data-view-apt="${a.id}" title="View"><i data-lucide="eye"></i></button>
            ${canManageAll() || (isPatient() && ['Scheduled','Confirmed'].includes(a.status)) ? `<button class="icon-btn" data-edit-apt="${a.id}" title="Reschedule/Edit"><i data-lucide="pencil"></i></button>` : ''}
            ${canCancel ? `<button class="icon-btn danger" data-cancel-apt="${a.id}" title="Cancel"><i data-lucide="x-circle"></i></button>` : ''}
          </div></td>
        </tr>`;
      }).join('');
      App.initIcons(tbody);
    }
    if (!App.qs('#aptCalendarCard').classList.contains('hidden')) renderCalendar();
  }

  function openForm(id) {
    editingId = id || null;
    const form = App.qs('#appointmentForm');
    App.clearForm(form);
    App.qs('#aptModalTitle').textContent = id ? 'Edit / Reschedule Appointment' : (isPatient() ? 'Book Appointment' : 'Book Appointment');
    populateFormOptions();
    if (id) {
      const a = Store.getById('appointments', id);
      if (!a) return;
      form.elements.namedItem('id').value = a.id;
      form.elements.namedItem('patientId').value = a.patientId;
      form.elements.namedItem('doctorId').value = a.doctorId;
      form.elements.namedItem('date').value = a.date;
      syncTimeSlots();
      form.elements.namedItem('time').value = a.time;
      form.elements.namedItem('type').value = a.type || 'Consultation';
      form.elements.namedItem('status').value = a.status || 'Scheduled';
      form.elements.namedItem('reason').value = a.reason || '';
      if (isPatient()) {
        form.elements.namedItem('patientId').disabled = true;
        form.elements.namedItem('status').disabled = true;
      }
    } else {
      form.elements.namedItem('id').value = '';
      form.elements.namedItem('date').value = App.todayISO();
      if (isPatient()) {
        form.elements.namedItem('patientId').value = session.patientId;
        form.elements.namedItem('patientId').disabled = true;
        form.elements.namedItem('status').value = 'Scheduled';
        form.elements.namedItem('status').disabled = true;
      } else {
        form.elements.namedItem('status').value = 'Scheduled';
      }
    }
    App.openModal('appointmentModal');
  }

  function save() {
    const form = App.qs('#appointmentForm');
    App.clearErrors(form);
    const get = (n) => { const el = form.elements.namedItem(n); return el ? el.value.trim() : ''; };
    const id = get('id');
    const patientId = get('patientId');
    const doctorId = get('doctorId');
    const date = get('date');
    const time = get('time');
    const reason = get('reason');
    let ok = true;
    if (!patientId) { App.showFieldError(form, 'patientId', 'Please select a patient.'); ok = false; }
    if (!doctorId) { App.showFieldError(form, 'doctorId', 'Please select a doctor.'); ok = false; }
    if (!date) { App.showFieldError(form, 'date', 'Please select a date.'); ok = false; }
    if (!time) { App.showFieldError(form, 'time', 'Please select a time slot.'); ok = false; }
    if (!reason) { App.showFieldError(form, 'reason', 'Please enter a reason for visit.'); ok = false; }
    if (!ok) return;

    if (id) {
      const existing = Store.getById('appointments', id);
      if (!existing) return;
      const updated = Object.assign({}, existing, {
        patientId, doctorId, date, time, reason,
        type: get('type') || 'Consultation',
        status: isPatient() ? existing.status : (get('status') || existing.status)
      });
      Store.upsert('appointments', updated);
      Store.addActivity(`<strong>Appointment updated:</strong> ${App.escapeHTML(App.getPatientName(patientId))} (${App.escapeHTML(id)})`, 'calendar-check', 'blue');
      App.showToast('Appointment updated successfully.', 'success');
    } else {
      const newId = Store.generateId('APT-', 'appointmentSeq');
      const record = {
        id: newId, patientId, doctorId, date, time, reason,
        type: get('type') || 'Consultation',
        status: isPatient() ? 'Scheduled' : (get('status') || 'Scheduled'),
        notes: ''
      };
      Store.upsert('appointments', record);
      Store.addActivity(`<strong>Appointment booked:</strong> ${App.escapeHTML(App.getPatientName(patientId))} with ${App.escapeHTML(App.getDoctorName(doctorId))}`, 'calendar-plus', 'green');
      App.showToast('Appointment booked successfully.', 'success');
    }
    App.closeModal('appointmentModal');
    render();
  }

  function cancelApt(id) {
    const a = Store.getById('appointments', id);
    if (!a) return;
    App.confirmAction({
      title: 'Cancel appointment',
      message: `Cancel appointment ${a.id} for ${App.getPatientName(a.patientId)}?`,
      okText: 'Cancel appointment',
      okClass: 'btn-danger',
      onOk: () => {
        a.status = 'Cancelled';
        Store.upsert('appointments', a);
        Store.addActivity(`<strong>Appointment cancelled:</strong> ${App.escapeHTML(App.getPatientName(a.patientId))} (${a.id})`, 'x-circle', 'red');
        App.showToast('Appointment cancelled.', 'success');
        render();
      }
    });
  }

  function updateStatus(id, status) {
    const a = Store.getById('appointments', id);
    if (!a) return;
    a.status = status;
    Store.upsert('appointments', a);
    App.showToast(`Appointment marked as ${status}.`, 'success');
    render();
    App.closeModal('aptViewModal');
  }

  function openView(id) {
    const a = Store.getById('appointments', id);
    if (!a) return;
    const p = App.getPatient(a.patientId);
    const d = App.getDoctor(a.doctorId);
    App.qs('#aptViewSub').textContent = a.id;
    App.qs('#aptViewBody').innerHTML = `
      <div class="detail-grid">
        <div class="detail-item"><label>Patient</label><p>${App.escapeHTML(p?.name||'Unknown')} (${App.escapeHTML(a.patientId)})</p></div>
        <div class="detail-item"><label>Doctor</label><p>${App.escapeHTML(d?.name||'Unknown')}</p></div>
        <div class="detail-item"><label>Date</label><p>${App.fmtDate(a.date)}</p></div>
        <div class="detail-item"><label>Time</label><p>${App.escapeHTML(a.time)}</p></div>
        <div class="detail-item"><label>Type</label><p>${App.escapeHTML(a.type||'-')}</p></div>
        <div class="detail-item"><label>Status</label><p>${App.statusBadge(a.status)}</p></div>
        <div class="detail-item" style="grid-column:1/-1;"><label>Reason</label><p>${App.escapeHTML(a.reason||'-')}</p></div>
      </div>`;
    const footer = App.qs('#aptViewFooter');
    let actions = '<button class="btn btn-outline" data-close-modal="aptViewModal">Close</button>';
    if (canManageAll() || isDoctor()) {
      if (['Scheduled','Confirmed','Waiting'].includes(a.status)) actions += `<button class="btn btn-secondary" data-status-apt="${a.id}" data-status-val="In Consultation">Start Consultation</button>`;
      if (a.status === 'In Consultation') actions += `<button class="btn btn-primary" data-status-apt="${a.id}" data-status-val="Completed">Mark Completed</button>`;
      if (['Scheduled','Confirmed'].includes(a.status)) actions += `<button class="btn btn-outline" data-status-apt="${a.id}" data-status-val="No Show">No Show</button>`;
    }
    if ((canManageAll() || isPatient()) && !['Completed','Cancelled','No Show'].includes(a.status)) {
      actions += `<button class="btn btn-danger" data-cancel-apt="${a.id}">Cancel</button>`;
    }
    footer.innerHTML = actions;
    App.initIcons(footer);
    App.openModal('aptViewModal');
  }

  function renderCalendar() {
    const grid = App.qs('#calendarGrid');
    const label = App.qs('#calendarMonthLabel');
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0);
    const startDay = first.getDay(); // 0 Sun
    const daysInMonth = last.getDate();
    const prevLast = new Date(year, month, 0).getDate();
    label.textContent = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    const data = Store.getData();
    let list = data.appointments || [];
    if (isPatient()) list = list.filter(a => a.patientId === session.patientId);
    if (isDoctor()) list = list.filter(a => a.doctorId === session.doctorId);

    const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    let html = dayNames.map(d => `<div class="cal-day-head">${d}</div>`).join('');
    const totalCells = Math.ceil((startDay + daysInMonth) / 7) * 7;
    const today = App.todayISO();

    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startDay + 1;
      let dateObj, inMonth = true;
      if (dayNum < 1) { dateObj = new Date(year, month-1, prevLast + dayNum); inMonth = false; }
      else if (dayNum > daysInMonth) { dateObj = new Date(year, month+1, dayNum - daysInMonth); inMonth = false; }
      else { dateObj = new Date(year, month, dayNum); }
      const iso = dateObj.toISOString().slice(0,10);
      const dayApts = list.filter(a => a.date === iso).slice(0,3);
      const more = list.filter(a => a.date === iso).length - dayApts.length;
      const isToday = iso === today;
      html += `<div class="cal-cell ${inMonth ? '' : 'muted'} ${isToday ? 'today' : ''}">
        <div class="cal-date">${dateObj.getDate()}</div>
        ${dayApts.map(a => {
          const cls = a.status === 'Completed' ? 'green' : a.status === 'Cancelled' ? 'red' : a.status === 'Waiting' || a.status === 'In Consultation' ? 'amber' : a.status === 'Confirmed' ? 'teal' : 'blue';
          const name = isPatient() ? App.getDoctorName(a.doctorId).replace('Dr. ','') : App.getPatientName(a.patientId).split(' ')[0];
          return `<div class="cal-event ${cls}" data-view-apt="${a.id}" title="${App.escapeHTML(a.time + ' - ' + name)}">${App.escapeHTML(a.time.replace(':00',''))} ${App.escapeHTML(name)}</div>`;
        }).join('')}
        ${more > 0 ? `<div class="cal-more">+${more} more</div>` : ''}
      </div>`;
    }
    grid.innerHTML = html;
  }

  document.addEventListener('DOMContentLoaded', init);
})();
