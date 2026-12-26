/* Billing module */
(function () {
  let session;
  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin','receptionist','patient']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'billing.html');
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
  function canManage() { return session.role === 'admin' || session.role === 'receptionist'; }

  function applyRole() {
    if (isPatient()) {
      App.qs('#billingPageTitle').textContent = 'My Bills';
      App.qs('#billingPageSub').textContent = 'View your invoices and payment history.';
      App.qs('#billingFormWrap').style.display = 'none';
      App.qs('#newBillBtn').style.display = 'none';
    }
  }

  function bind() {
    App.qs('#addChargeBtn').addEventListener('click', () => addChargeRow());
    App.qs('#saveBillBtn').addEventListener('click', save);
    App.qs('#newBillBtn').addEventListener('click', resetForm);
    App.qs('#printBillBtn').addEventListener('click', () => window.print());
    App.qs('#billSearch').addEventListener('input', App.debounce(renderHistory, 200));
    ['billPatient','billDoctor','billDate','billDiscount','billTax','billMethod','billStatus','billNotes'].forEach(id => {
      const el = App.qs('#'+id);
      el.addEventListener('input', updatePreview);
      el.addEventListener('change', updatePreview);
    });
    App.qs('#chargesContainer').addEventListener('input', updatePreview);
    document.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove-charge]');
      const view = e.target.closest('[data-view-bill]');
      const print = e.target.closest('[data-print-bill]');
      const del = e.target.closest('[data-delete-bill]');
      const mark = e.target.closest('[data-mark-paid]');
      if (rm) { rm.closest('.service-line').remove(); updatePreview(); }
      if (view) loadBill(view.getAttribute('data-view-bill'));
      if (print) { loadBill(print.getAttribute('data-print-bill')); setTimeout(()=>window.print(), 200); }
      if (del) deleteBill(del.getAttribute('data-delete-bill'));
      if (mark) markPaid(mark.getAttribute('data-mark-paid'));
    });
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add' && canManage()) resetForm();
  }

  function populateSelects() {
    const data = Store.getData();
    App.qs('#billPatient').innerHTML = '<option value="">Select patient</option>' + (data.patients||[]).map(p => `<option value="${p.id}">${App.escapeHTML(p.name)} (${p.id})</option>`).join('');
    App.qs('#billDoctor').innerHTML = '<option value="">Select doctor (optional)</option>' + (data.doctors||[]).map(d => `<option value="${d.id}">${App.escapeHTML(d.name)}</option>`).join('');
  }

  function addChargeRow(item) {
    const it = item || { description: '', amount: '' };
    const row = document.createElement('div');
    row.className = 'service-line';
    row.innerHTML = `
      <div class="form-group"><input class="form-control charge-desc" placeholder="Service description" value="${App.escapeHTML(it.description||'')}"></div>
      <div class="form-group"><input class="form-control charge-amt" type="number" min="0" placeholder="Amount" value="${App.escapeHTML(String(it.amount ?? ''))}"></div>
      <div class="form-group" style="display:flex;align-items:flex-end;"><button type="button" class="icon-btn danger" data-remove-charge title="Remove"><i data-lucide="trash-2"></i></button></div>`;
    App.qs('#chargesContainer').appendChild(row);
    App.initIcons(row);
    updatePreview();
  }

  function getCharges() {
    return Array.from(App.qsa('.service-line')).map(row => ({
      description: row.querySelector('.charge-desc').value.trim(),
      amount: Number(row.querySelector('.charge-amt').value || 0)
    })).filter(i => i.description || i.amount);
  }

  function resetForm() {
    if (!canManage()) return;
    App.qs('#billId').value = '';
    App.qs('#billPatient').value = '';
    App.qs('#billDoctor').value = '';
    App.qs('#billDate').value = App.todayISO();
    App.qs('#billDiscount').value = 0;
    App.qs('#billTax').value = 5;
    App.qs('#billMethod').value = 'Cash';
    App.qs('#billStatus').value = 'Pending';
    App.qs('#billNotes').value = '';
    App.qs('#chargesContainer').innerHTML = '';
    addChargeRow({ description: 'Consultation', amount: 500 });
    App.qs('#billFormTitle').textContent = 'Create Invoice';
    updatePreview();
  }

  function calcTotals() {
    const items = getCharges();
    const subtotal = items.reduce((s,i) => s + Number(i.amount||0), 0);
    const discount = Number(App.qs('#billDiscount').value || 0);
    const taxPercent = Number(App.qs('#billTax').value || 0);
    const taxable = Math.max(subtotal - discount, 0);
    const tax = Math.round(taxable * (taxPercent/100));
    const total = taxable + tax;
    return { items, subtotal, discount, taxPercent, tax, total };
  }

  function updatePreview() {
    if (!canManage()) return;
    const { items, subtotal, discount, taxPercent, tax, total } = calcTotals();
    const p = Store.getById('patients', App.qs('#billPatient').value);
    const d = Store.getById('doctors', App.qs('#billDoctor').value);
    App.qs('#previewInvId').textContent = App.qs('#billId').value || 'New invoice';
    App.qs('#previewDate').textContent = App.qs('#billDate').value ? App.fmtDate(App.qs('#billDate').value) : '—';
    App.qs('#previewMethod').textContent = App.qs('#billMethod').value;
    App.qs('#previewPatient').textContent = p ? `${p.name} (${p.id})` : '—';
    App.qs('#previewDoctor').textContent = d ? d.name : '—';
    App.qs('#previewItems').innerHTML = items.length ? items.map(i => `<tr><td>${App.escapeHTML(i.description||'-')}</td><td style="text-align:right;">${App.fmtCurrency(i.amount)}</td></tr>`).join('') : '<tr><td colspan="2" class="text-muted">No charges added.</td></tr>';
    App.qs('#previewSubtotal').textContent = App.fmtCurrency(subtotal);
    App.qs('#previewDiscount').textContent = '- ' + App.fmtCurrency(discount);
    App.qs('#previewTax').textContent = `${App.fmtCurrency(tax)} (${taxPercent}%)`;
    App.qs('#previewTotal').textContent = App.fmtCurrency(total);
    const status = App.qs('#billStatus').value;
    const badge = App.qs('#previewInvStatus');
    badge.className = 'badge ' + ({'Paid':'badge-paid','Pending':'badge-pending','Partially Paid':'badge-partial','Refunded':'badge-refunded'}[status] || 'badge-gray');
    badge.innerHTML = '<span class="badge-dot"></span>' + App.escapeHTML(status);
  }

  function save() {
    if (!canManage()) return;
    const patientId = App.qs('#billPatient').value;
    App.clearErrors(App.qs('#billForm'));
    if (!patientId) { App.showFieldError(App.qs('#billForm'), 'billPatient', 'Select a patient.'); App.showToast('Please select a patient.', 'error'); return; }
    const { items, subtotal, discount, taxPercent, tax, total } = calcTotals();
    if (!items.length) { App.showToast('Add at least one charge.', 'error'); return; }
    const id = App.qs('#billId').value || Store.generateId('INV-', 'invoiceSeq');
    const existing = Store.getById('bills', id);
    const record = {
      id, patientId,
      doctorId: App.qs('#billDoctor').value || '',
      date: App.qs('#billDate').value || App.todayISO(),
      items, discount, taxPercent, subtotal, tax, total,
      paymentMethod: App.qs('#billMethod').value,
      status: App.qs('#billStatus').value,
      notes: App.qs('#billNotes').value.trim()
    };
    Store.upsert('bills', record);
    Store.addActivity(`<strong>Invoice ${existing?'updated':'created'}:</strong> ${id} (${App.fmtCurrency(total)})`, 'receipt', 'green');
    App.qs('#billId').value = id;
    App.qs('#billFormTitle').textContent = 'Edit Invoice';
    App.qs('#previewInvId').textContent = id;
    renderHistory();
    App.showToast(`Invoice ${existing?'updated':'saved'} successfully.`, 'success');
  }

  function loadBill(id) {
    const b = Store.getById('bills', id);
    if (!b) return;
    if (isPatient()) {
      // show simple print preview
      App.qs('#billSearch').scrollIntoView({behavior:'smooth'});
      App.showToast(`Invoice ${b.id} • ${App.fmtCurrency(b.total)} • ${b.status}`, 'info', 'Invoice details');
      return;
    }
    App.qs('#billId').value = b.id;
    App.qs('#billPatient').value = b.patientId;
    App.qs('#billDoctor').value = b.doctorId || '';
    App.qs('#billDate').value = b.date || '';
    App.qs('#billDiscount').value = b.discount || 0;
    App.qs('#billTax').value = b.taxPercent ?? 5;
    App.qs('#billMethod').value = b.paymentMethod || 'Cash';
    App.qs('#billStatus').value = b.status || 'Pending';
    App.qs('#billNotes').value = b.notes || '';
    App.qs('#chargesContainer').innerHTML = '';
    (b.items && b.items.length ? b.items : [{description:'',amount:''}]).forEach(i => addChargeRow(i));
    App.qs('#billFormTitle').textContent = 'Edit Invoice';
    updatePreview();
    window.scrollTo({top:0, behavior:'smooth'});
  }

  function deleteBill(id) {
    const b = Store.getById('bills', id); if (!b) return;
    App.confirmAction({ title:'Delete invoice', message:`Delete ${b.id}? This cannot be undone.`, okText:'Delete invoice', onOk: () => {
      Store.removeById('bills', id);
      Store.addActivity(`<strong>Invoice deleted:</strong> ${b.id}`, 'trash-2', 'red');
      renderHistory(); resetForm(); App.showToast('Invoice deleted.', 'success');
    }});
  }

  function markPaid(id) {
    const b = Store.getById('bills', id); if (!b) return;
    b.status = 'Paid'; Store.upsert('bills', b);
    Store.addActivity(`<strong>Payment received:</strong> ${b.id} (${App.fmtCurrency(b.total)})`, 'indian-rupee', 'green');
    renderHistory(); if (App.qs('#billId').value === id) { App.qs('#billStatus').value='Paid'; updatePreview(); }
    App.showToast('Invoice marked as paid.', 'success');
  }

  function renderHistory() {
    const q = (App.qs('#billSearch').value || '').toLowerCase().trim();
    let list = Store.getData().bills || [];
    if (isPatient()) list = list.filter(b => b.patientId === session.patientId);
    if (q) list = list.filter(b => [b.id, App.getPatientName(b.patientId), b.status, b.paymentMethod].some(v => String(v||'').toLowerCase().includes(q)));
    list.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    const tbody = App.qs('#billsTableBody');
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state" style="padding:28px 0;"><p>No invoices found.</p></div></td></tr>'; return; }
    tbody.innerHTML = list.map(b => `
      <tr>
        <td><span class="cell-primary">${App.escapeHTML(b.id)}</span></td>
        <td>${App.fmtDate(b.date)}</td>
        <td>${App.escapeHTML(App.getPatientName(b.patientId))}</td>
        <td>${App.fmtCurrency(b.total)}</td>
        <td>${App.escapeHTML(b.paymentMethod||'-')}</td>
        <td>${App.statusBadge(b.status)}</td>
        <td><div class="table-actions">
          ${canManage() ? `<button class="icon-btn" data-view-bill="${b.id}" title="View/Edit"><i data-lucide="pencil"></i></button>` : `<button class="icon-btn" data-view-bill="${b.id}" title="View"><i data-lucide="eye"></i></button>`}
          ${canManage() && b.status !== 'Paid' ? `<button class="icon-btn" data-mark-paid="${b.id}" title="Mark paid"><i data-lucide="check-circle-2"></i></button>` : ''}
          <button class="icon-btn" data-print-bill="${b.id}" title="Print"><i data-lucide="printer"></i></button>
          ${canManage() ? `<button class="icon-btn danger" data-delete-bill="${b.id}" title="Delete"><i data-lucide="trash-2"></i></button>` : ''}
        </div></td>
      </tr>`).join('');
    App.initIcons(tbody);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
