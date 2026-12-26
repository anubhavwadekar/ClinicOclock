/* Reports module */
(function () {
  let session;
  let charts = {};

  async function init() {
    await Auth.init();
    session = Auth.requireRole(['admin']);
    if (!session) return;
    await Store.init();
    App.renderSidebarForRole(session.role, 'reports.html');
    App.initShell();
    bind();
    setDefaultDates();
    populateDoctors();
    render();
    App.initIcons();
  }

  function bind() {
    App.qs('#applyReportFilter').addEventListener('click', render);
    App.qs('#exportReportBtn').addEventListener('click', exportSummary);
  }

  function setDefaultDates() {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 13);
    App.qs('#reportTo').value = to.toISOString().slice(0,10);
    App.qs('#reportFrom').value = from.toISOString().slice(0,10);
  }

  function populateDoctors() {
    const sel = App.qs('#reportDoctor');
    const docs = Store.getData().doctors || [];
    sel.innerHTML = '<option value="">All Doctors</option>' + docs.map(d => `<option value="${d.id}">${App.escapeHTML(d.name)}</option>`).join('');
  }

  function inRange(date, from, to) {
    if (!date) return false;
    return date >= from && date <= to;
  }

  function render() {
    const data = Store.getData();
    const from = App.qs('#reportFrom').value || '2000-01-01';
    const to = App.qs('#reportTo').value || '2999-12-31';
    const doctorId = App.qs('#reportDoctor').value;

    const appointments = (data.appointments || []).filter(a => inRange(a.date, from, to) && (!doctorId || a.doctorId === doctorId));
    const bills = (data.bills || []).filter(b => inRange(b.date, from, to) && (!doctorId || b.doctorId === doctorId));
    const patients = (data.patients || []).filter(p => inRange(p.registeredOn, from, to));

    const revenue = bills.filter(b => b.status === 'Paid' || b.status === 'Partially Paid').reduce((s,b)=>s+Number(b.total||0),0);
    const pending = bills.filter(b => b.status === 'Pending' || b.status === 'Partially Paid').reduce((s,b)=>s+Number(b.total||0),0);
    const completed = appointments.filter(a => a.status === 'Completed').length;
    const cancelled = appointments.filter(a => a.status === 'Cancelled').length;
    const noShow = appointments.filter(a => a.status === 'No Show').length;

    App.qs('#repPatients').textContent = patients.length;
    App.qs('#repAppointments').textContent = appointments.length;
    App.qs('#repRevenue').textContent = App.fmtCurrency(revenue);
    App.qs('#repPending').textContent = App.fmtCurrency(pending);

    renderDailyCharts(appointments, bills, from, to);
    renderDoctorChart(appointments, data.doctors || []);
    renderStatusChart(appointments);
    renderSummary({ patients: patients.length, appointments: appointments.length, revenue, pending, completed, cancelled, noShow, bills: bills.length, from, to });
  }

  function dateRange(from, to) {
    const out = [];
    let d = new Date(from + 'T00:00:00');
    const end = new Date(to + 'T00:00:00');
    let guard = 0;
    while (d <= end && guard < 90) {
      out.push(d.toISOString().slice(0,10));
      d.setDate(d.getDate() + 1);
      guard++;
    }
    return out;
  }

  function destroy(name) { if (charts[name]) { charts[name].destroy(); charts[name] = null; } }

  function renderDailyCharts(appointments, bills, from, to) {
    const days = dateRange(from, to);
    const labels = days.map(d => { const dt = new Date(d+'T00:00:00'); return dt.toLocaleDateString('en-IN', { day:'2-digit', month:'short' }); });
    const apptCounts = days.map(d => appointments.filter(a => a.date === d).length);
    const revCounts = days.map(d => bills.filter(b => b.date === d && (b.status === 'Paid' || b.status === 'Partially Paid')).reduce((s,b)=>s+Number(b.total||0),0));

    destroy('appts');
    charts.appts = new Chart(App.qs('#reportAppointmentsChart'), {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Appointments', data: apptCounts, backgroundColor: 'rgba(37,99,235,0.75)', borderRadius: 6, borderSkipped:false }] },
      options: { responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ y:{beginAtZero:true,ticks:{precision:0,color:'#64748B'},grid:{color:'#EEF2F7'},border:{display:false}}, x:{ticks:{color:'#64748B',maxTicksLimit:10},grid:{display:false},border:{display:false}} } }
    });

    destroy('rev');
    charts.rev = new Chart(App.qs('#reportRevenueChart'), {
      type: 'line',
      data: { labels, datasets: [{ label: 'Revenue', data: revCounts, borderColor:'#16A34A', backgroundColor:'rgba(22,163,74,0.08)', fill:true, tension:0.35, pointRadius:2 }] },
      options: { responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ y:{beginAtZero:true,ticks:{color:'#64748B', callback:(v)=>'₹'+v},grid:{color:'#EEF2F7'},border:{display:false}}, x:{ticks:{color:'#64748B',maxTicksLimit:10},grid:{display:false},border:{display:false}} } }
    });
  }

  function renderDoctorChart(appointments, doctors) {
    const labels = doctors.map(d => d.name.replace('Dr. ',''));
    const counts = doctors.map(d => appointments.filter(a => a.doctorId === d.id).length);
    destroy('doc');
    charts.doc = new Chart(App.qs('#reportDoctorChart'), {
      type: 'bar',
      data: { labels, datasets: [{ label:'Appointments', data: counts, backgroundColor:['#2563EB','#0D9488','#F59E0B','#8B5CF6','#EC4899'], borderRadius:6, borderSkipped:false }] },
      options: { indexAxis:'y', responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ x:{beginAtZero:true,ticks:{precision:0,color:'#64748B'},grid:{color:'#EEF2F7'},border:{display:false}}, y:{ticks:{color:'#64748B'},grid:{display:false},border:{display:false}} } }
    });
  }

  function renderStatusChart(appointments) {
    const statuses = ['Completed','Scheduled','Confirmed','Waiting','In Consultation','Cancelled','No Show'];
    const counts = statuses.map(s => appointments.filter(a => a.status === s).length);
    destroy('status');
    charts.status = new Chart(App.qs('#reportStatusChart'), {
      type: 'doughnut',
      data: { labels: statuses, datasets: [{ data: counts, backgroundColor:['#16A34A','#2563EB','#0D9488','#F59E0B','#EA580C','#DC2626','#64748B'], borderWidth:0 }] },
      options: { responsive:true, maintainAspectRatio:false, plugins:{ legend:{ position:'bottom', labels:{ boxWidth:12, color:'#64748B' } } }, cutout:'65%' }
    });
  }

  function renderSummary(s) {
    const rows = [
      ['Period', `${App.fmtDate(s.from)} to ${App.fmtDate(s.to)}`],
      ['Patient registrations', s.patients],
      ['Total appointments', s.appointments],
      ['Completed consultations', s.completed],
      ['Cancelled appointments', s.cancelled],
      ['No-shows', s.noShow],
      ['Invoices generated', s.bills],
      ['Revenue collected', App.fmtCurrency(s.revenue)],
      ['Pending payments', App.fmtCurrency(s.pending)]
    ];
    App.qs('#reportSummaryTable').innerHTML = rows.map(([k,v]) => `<tr><td style="font-weight:600;color:#334155;">${App.escapeHTML(String(k))}</td><td>${App.escapeHTML(String(v))}</td></tr>`).join('');
  }

  function exportSummary() {
    const from = App.qs('#reportFrom').value;
    const to = App.qs('#reportTo').value;
    const rows = Array.from(App.qsa('#reportSummaryTable tr')).map(tr => Array.from(tr.querySelectorAll('td')).map(td => '"'+td.textContent.replace(/"/g,'""')+'"').join(','));
    const csv = ['Metric,Value', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `clinic-oclock-report-${from}-to-${to}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    App.showToast('Report summary exported as CSV.', 'success');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
