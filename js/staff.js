/* Staff module */
(function () {
  let session;
  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'staff.html');
    App.initShell();
    bind(); render(); App.initIcons();
  }
  function bind() {
    App.qs('#addStaffBtn').addEventListener('click', () => openForm());
    App.qs('#saveStaffBtn').addEventListener('click', save);
    App.qs('#staffSearch').addEventListener('input', App.debounce(render, 200));
    App.qs('#staffStatusFilter').addEventListener('change', render);
    document.addEventListener('click', (e) => {
      const edit = e.target.closest('[data-edit-staff]');
      const toggle = e.target.closest('[data-toggle-staff]');
      const del = e.target.closest('[data-delete-staff]');
      if (edit) openForm(edit.getAttribute('data-edit-staff'));
      if (toggle) toggleStatus(toggle.getAttribute('data-toggle-staff'));
      if (del) removeStaff(del.getAttribute('data-delete-staff'));
    });
  }
  function render() {
    const q = (App.qs('#staffSearch').value||'').toLowerCase().trim();
    const status = App.qs('#staffStatusFilter').value;
    let list = Store.getData().staff || [];
    if (q) list = list.filter(s => [s.name,s.role,s.email,s.phone].some(v => String(v||'').toLowerCase().includes(q)));
    if (status) list = list.filter(s => s.status === status);
    App.qs('#staffCount').textContent = `${list.length} staff member${list.length===1?'':'s'}`;
    const tbody = App.qs('#staffTableBody');
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state" style="padding:28px 0;"><p>No staff found.</p></div></td></tr>'; return; }
    tbody.innerHTML = list.map(s => `
      <tr>
        <td><div class="user-cell"><div class="avatar ${App.avatarColor(s.name)}">${App.getInitials(s.name)}</div><div><p class="name">${App.escapeHTML(s.name)}</p><p class="cell-muted">${App.escapeHTML(s.id)}</p></div></div></td>
        <td>${App.escapeHTML(s.role)}</td>
        <td><div>${App.escapeHTML(s.phone||'-')}</div><div class="cell-muted">${App.escapeHTML(s.email||'')}</div></td>
        <td>${App.escapeHTML(s.shift||'-')}</td>
        <td>${App.statusBadge(s.status)}</td>
        <td><div class="table-actions">
          <button class="icon-btn" data-edit-staff="${s.id}" title="Edit"><i data-lucide="pencil"></i></button>
          <button class="icon-btn" data-toggle-staff="${s.id}" title="${s.status==='Active'?'Deactivate':'Activate'}"><i data-lucide="${s.status==='Active'?'user-x':'user-check'}"></i></button>
          <button class="icon-btn danger" data-delete-staff="${s.id}" title="Delete"><i data-lucide="trash-2"></i></button>
        </div></td>
      </tr>`).join('');
    App.initIcons(tbody);
  }
  function openForm(id) {
    const form = App.qs('#staffForm');
    App.clearErrors(form);
    App.qs('#staffId').value = '';
    form.reset();
    App.qs('#staffModalTitle').textContent = id ? 'Edit Staff' : 'Add Staff';
    if (id) {
      const s = Store.getById('staff', id); if (!s) return;
      App.qs('#staffId').value = s.id;
      App.qs('#staffName').value = s.name || '';
      App.qs('#staffRole').value = s.role || 'Receptionist';
      App.qs('#staffPhone').value = s.phone || '';
      App.qs('#staffEmail').value = s.email || '';
      App.qs('#staffShift').value = s.shift || '';
      App.qs('#staffStatus').value = s.status || 'Active';
    }
    App.openModal('staffModal');
  }
  function save() {
    const name = App.qs('#staffName').value.trim();
    App.clearErrors(App.qs('#staffForm'));
    if (!name) { App.showFieldError(App.qs('#staffForm'), 'staffName', 'Name is required.'); return; }
    const id = App.qs('#staffId').value || Store.generateId('S-', 'staffSeq');
    const existing = Store.getById('staff', id) || {};
    const record = Object.assign({}, existing, {
      id, name,
      role: App.qs('#staffRole').value,
      phone: App.qs('#staffPhone').value.trim(),
      email: App.qs('#staffEmail').value.trim(),
      shift: App.qs('#staffShift').value.trim(),
      status: App.qs('#staffStatus').value,
      joinedOn: existing.joinedOn || App.todayISO()
    });
    Store.upsert('staff', record);
    Store.addActivity(`<strong>Staff ${existing.name?'updated':'added'}:</strong> ${App.escapeHTML(name)}`, 'user-cog', 'blue');
    App.closeModal('staffModal'); render();
    App.showToast(`Staff ${existing.name?'updated':'added'} successfully.`, 'success');
  }
  function toggleStatus(id) {
    const s = Store.getById('staff', id); if (!s) return;
    s.status = s.status === 'Active' ? 'Inactive' : 'Active';
    Store.upsert('staff', s); render();
    App.showToast(`${s.name} is now ${s.status.toLowerCase()}.`, 'success');
  }
  function removeStaff(id) {
    const s = Store.getById('staff', id); if (!s) return;
    App.confirmAction({ title:'Remove staff member', message:`Remove ${s.name} from staff list?`, okText:'Remove', onOk: () => { Store.removeById('staff', id); render(); App.showToast('Staff member removed.', 'success'); } });
  }
  document.addEventListener('DOMContentLoaded', init);
})();
