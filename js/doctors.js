/* Doctors module */
(function () {
  let session;
  let editingId = null;

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin', 'doctor', 'receptionist']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'doctors.html');
    App.initShell();
    bind();
    applyRole();
    populateSpecialtyFilter();
    render();
    handleDeepLink();
    App.initIcons();
  }

  function canManage() { return session.role === 'admin'; }

  function applyRole() {
    if (!canManage()) {
      const btn = App.qs('#addDoctorBtn');
      if (btn) btn.style.display = 'none';
    }
  }

  function bind() {
    App.qs('#addDoctorBtn').addEventListener('click', () => openForm());
    App.qs('#saveDoctorBtn').addEventListener('click', save);
    App.qs('#doctorSearch').addEventListener('input', App.debounce(render, 200));
    App.qs('#doctorSpecialtyFilter').addEventListener('change', render);
    App.qs('#doctorAvailabilityFilter').addEventListener('change', render);
    document.addEventListener('click', (e) => {
      const view = e.target.closest('[data-view-doctor]');
      const edit = e.target.closest('[data-edit-doctor]');
      const del = e.target.closest('[data-delete-doctor]');
      if (view) openProfile(view.getAttribute('data-view-doctor'));
      if (edit) openForm(edit.getAttribute('data-edit-doctor'));
      if (del) remove(del.getAttribute('data-delete-doctor'));
    });
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add' && canManage()) openForm();
  }

  function populateSpecialtyFilter() {
    const sel = App.qs('#doctorSpecialtyFilter');
    const specs = [...new Set((Store.getData().doctors || []).map(d => d.specialization).filter(Boolean))].sort();
    sel.innerHTML = '<option value="">All Specializations</option>' + specs.map(s => `<option>${App.escapeHTML(s)}</option>`).join('');
  }

  function getFiltered() {
    const q = (App.qs('#doctorSearch').value || '').toLowerCase().trim();
    const spec = App.qs('#doctorSpecialtyFilter').value;
    const avail = App.qs('#doctorAvailabilityFilter').value;
    let list = Store.getData().doctors || [];
    if (q) list = list.filter(d => [d.name, d.specialization, d.qualification, d.email, d.id].some(v => String(v||'').toLowerCase().includes(q)));
    if (spec) list = list.filter(d => d.specialization === spec);
    if (avail) list = list.filter(d => d.availability === avail);
    return list;
  }

  function render() {
    const list = getFiltered();
    App.qs('#doctorsCount').textContent = `${list.length} doctor${list.length===1?'':'s'}`;
    const tbody = App.qs('#doctorsTableBody');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon"><i data-lucide="stethoscope"></i></div><h4>No doctors found</h4><p>Try adjusting filters or add a new doctor.</p></div></td></tr>`;
      App.initIcons(tbody); return;
    }
    tbody.innerHTML = list.map(d => `
      <tr>
        <td><div class="user-cell"><div class="avatar ${App.avatarColor(d.name)}">${App.getInitials(d.name)}</div><div><p class="name">${App.escapeHTML(d.name)}</p><p class="cell-muted">${App.escapeHTML(d.qualification || d.id)}</p></div></div></td>
        <td>${App.escapeHTML(d.specialization || '-')}</td>
        <td>${App.escapeHTML(String(d.experience ?? '-'))} yrs</td>
        <td>${App.fmtCurrency(d.fee || 0)}</td>
        <td>${App.statusBadge(d.availability || 'Available')}</td>
        <td><div class="table-actions">
          <button class="icon-btn" data-view-doctor="${App.escapeHTML(d.id)}" title="View"><i data-lucide="eye"></i></button>
          ${canManage() ? `<button class="icon-btn" data-edit-doctor="${App.escapeHTML(d.id)}" title="Edit"><i data-lucide="pencil"></i></button>
          <button class="icon-btn danger" data-delete-doctor="${App.escapeHTML(d.id)}" title="Delete"><i data-lucide="trash-2"></i></button>` : ''}
        </div></td>
      </tr>`).join('');
    App.initIcons(tbody);
  }

  function openForm(id) {
    if (!canManage() && id) return; // only admin manages
    if (!canManage() && !id) return;
    editingId = id || null;
    const form = App.qs('#doctorForm');
    App.clearForm(form);
    App.qs('#doctorModalTitle').textContent = id ? 'Edit Doctor' : 'Add Doctor';
    if (id) {
      const d = Store.getById('doctors', id);
      if (!d) return;
      form.elements.namedItem('id').value = d.id;
      form.elements.namedItem('name').value = d.name || '';
      form.elements.namedItem('specialization').value = d.specialization || '';
      form.elements.namedItem('qualification').value = d.qualification || '';
      form.elements.namedItem('experience').value = d.experience ?? '';
      form.elements.namedItem('phone').value = d.phone || '';
      form.elements.namedItem('email').value = d.email || '';
      form.elements.namedItem('fee').value = d.fee ?? '';
      form.elements.namedItem('availability').value = d.availability || 'Available';
      form.elements.namedItem('workingDays').value = Array.isArray(d.workingDays) ? d.workingDays.join(', ') : (d.workingDays || '');
      form.elements.namedItem('workingHours').value = d.workingHours || '';
      form.elements.namedItem('bio').value = d.bio || '';
    }
    App.openModal('doctorModal');
  }

  function save() {
    const form = App.qs('#doctorForm');
    App.clearErrors(form);
    const get = (n) => form.elements.namedItem(n).value.trim();
    const name = get('name');
    const specialization = get('specialization');
    const fee = get('fee');
    let ok = true;
    if (!name) { App.showFieldError(form, 'name', 'Name is required.'); ok = false; }
    if (!specialization) { App.showFieldError(form, 'specialization', 'Specialization is required.'); ok = false; }
    if (fee === '' || isNaN(Number(fee))) { App.showFieldError(form, 'fee', 'Valid fee is required.'); ok = false; }
    if (!ok) return;
    const id = get('id') || Store.generateId('D-', 'doctorSeq');
    const existing = Store.getById('doctors', id) || {};
    const record = Object.assign({}, existing, {
      id, name, specialization,
      qualification: get('qualification'),
      experience: Number(get('experience') || 0),
      phone: get('phone'),
      email: get('email'),
      fee: Number(fee || 0),
      availability: get('availability') || 'Available',
      workingDays: get('workingDays').split(',').map(s=>s.trim()).filter(Boolean),
      workingHours: get('workingHours'),
      bio: get('bio'),
      room: existing.room || 'Room -'
    });
    Store.upsert('doctors', record);
    Store.addActivity(`<strong>Doctor ${existing.name ? 'updated' : 'added'}:</strong> ${App.escapeHTML(name)}`, 'stethoscope', 'teal');
    App.closeModal('doctorModal');
    populateSpecialtyFilter();
    render();
    App.showToast(`Doctor ${existing.name ? 'updated' : 'added'} successfully.`, 'success');
  }

  function remove(id) {
    const d = Store.getById('doctors', id);
    if (!d) return;
    App.confirmAction({
      title: 'Delete doctor',
      message: `Delete ${d.name}? This removes the doctor from the demo data.`,
      okText: 'Delete doctor',
      onOk: () => {
        Store.removeById('doctors', id);
        Store.addActivity(`<strong>Doctor deleted:</strong> ${App.escapeHTML(d.name)}`, 'trash-2', 'red');
        render();
        App.showToast('Doctor deleted.', 'success');
      }
    });
  }

  function openProfile(id) {
    const d = Store.getById('doctors', id);
    if (!d) return;
    const data = Store.getData();
    const appts = (data.appointments || []).filter(a => a.doctorId === d.id).sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,8);
    App.qs('#doctorProfileTitle').textContent = d.name;
    App.qs('#doctorProfileSub').textContent = `${d.specialization} • ${d.id}`;
    App.qs('#doctorProfileBody').innerHTML = `
      <div style="display:flex;gap:18px;align-items:center;margin-bottom:22px;flex-wrap:wrap;">
        <div class="avatar xl ${App.avatarColor(d.name)}">${App.getInitials(d.name)}</div>
        <div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
            <h3 style="font-size:1.35rem;">${App.escapeHTML(d.name)}</h3>
            ${App.statusBadge(d.availability || 'Available')}
          </div>
          <p class="text-muted">${App.escapeHTML(d.specialization || '')} • ${App.escapeHTML(d.qualification || '')}</p>
        </div>
      </div>
      <div class="detail-grid" style="margin-bottom:24px;">
        <div class="detail-item"><label>Experience</label><p>${App.escapeHTML(String(d.experience ?? '-'))} years</p></div>
        <div class="detail-item"><label>Consultation Fee</label><p>${App.fmtCurrency(d.fee || 0)}</p></div>
        <div class="detail-item"><label>Phone</label><p>${App.escapeHTML(d.phone || '-')}</p></div>
        <div class="detail-item"><label>Email</label><p>${App.escapeHTML(d.email || '-')}</p></div>
        <div class="detail-item"><label>Working Days</label><p>${App.escapeHTML(Array.isArray(d.workingDays)?d.workingDays.join(', '):(d.workingDays||'-'))}</p></div>
        <div class="detail-item"><label>Working Hours</label><p>${App.escapeHTML(d.workingHours || '-')}</p></div>
        <div class="detail-item" style="grid-column:1/-1;"><label>About</label><p>${App.escapeHTML(d.bio || '-')}</p></div>
      </div>
      <h4 style="margin-bottom:12px;">Recent Appointments</h4>
      ${appts.length ? `<div class="table-wrap"><table class="table" style="min-width:480px;"><thead><tr><th>Date</th><th>Patient</th><th>Time</th><th>Status</th></tr></thead><tbody>
        ${appts.map(a=>`<tr><td>${App.fmtDate(a.date)}</td><td>${App.escapeHTML(App.getPatientName(a.patientId))}</td><td>${App.escapeHTML(a.time)}</td><td>${App.statusBadge(a.status)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="text-muted text-sm">No appointments found.</p>'}
    `;
    App.openModal('doctorProfileModal');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
