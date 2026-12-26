/* ==========================================================
   Dashboard rendering (Admin / Doctor / Receptionist / Patient)
   ========================================================== */
(function () {
  const page = document.body.getAttribute('data-page');

  function guard() {
    const map = {
      'admin-dashboard.html': ['admin'],
      'doctor-dashboard.html': ['doctor'],
      'receptionist-dashboard.html': ['receptionist'],
      'patient-dashboard.html': ['patient']
    };
    const allowed = map[page];
    if (allowed) {
      const session = Auth.requireRole(allowed);
      if (!session) return null;
      return session;
    }
    return Auth.getSession();
  }

  async function init() {
    await Auth.init();
    const session = guard();
    if (!session && ['admin-dashboard.html','doctor-dashboard.html','receptionist-dashboard.html','patient-dashboard.html'].includes(page)) return;
    await Store.init();

    App.initShell();
    App.initIcons();

    if (page === 'admin-dashboard.html') renderAdminDashboard();
    if (page === 'doctor-dashboard.html') renderDoctorDashboard(session);
    if (page === 'receptionist-dashboard.html') renderReceptionistDashboard();
    if (page === 'patient-dashboard.html') renderPatientDashboard(session);

    // Global search (admin/receptionist) - simple navigation to patients page with query
    const gs = App.qs('#globalSearch');
    if (gs) {
      gs.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const q = gs.value.trim();
          if (!q) return;
          // Route to patients page with search
          window.location.href = 'patients.html?q=' + encodeURIComponent(q);
        }
      });
    }

    // Notifications button demo
    const notif = App.qs('#notifBtn');
    if (notif) notif.addEventListener('click', () => {
      App.showToast('You have 3 new updates today. Check Recent Activities for details.', 'info', 'Notifications');
    });
  }

  function renderAdminDashboard() {
    const data = Store.getData();
    const today = App.todayISO();
    const patients = data.patients || [];
    const doctors = data.doctors || [];
    const appointments = data.appointments || [];
    const bills = data.bills || [];
    const queue = data.queue || [];

    const todaysAppointments = appointments.filter(a => a.date === today);
    const completedToday = todaysAppointments.filter(a => a.status === 'Completed').length;
    const pending = appointments.filter(a => ['Scheduled','Confirmed','Waiting','In Consultation'].includes(a.status)).length;
    const completedAll = appointments.filter(a => a.status === 'Completed').length;
    const availableDoctors = doctors.filter(d => d.availability === 'Available').length;

    // This month patients
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    const newThisMonth = patients.filter(p => (p.registeredOn || '').startsWith(monthPrefix)).length;

    const totalRevenue = bills.filter(b => b.status === 'Paid' || b.status === 'Partially Paid').reduce((s,b) => s + Number(b.total || 0), 0);
    const todayRevenue = bills.filter(b => b.date === today && (b.status === 'Paid' || b.status === 'Partially Paid')).reduce((s,b) => s + Number(b.total || 0), 0);

    setText('statPatients', patients.length);
    setText('statPatientsMeta', `+${newThisMonth}`);
    setText('statDoctors', doctors.length);
    setText('statDoctorsMeta', availableDoctors);
    setText('statAppointments', todaysAppointments.length);
    setText('statAppointmentsMeta', completedToday);
    setText('statRevenue', App.fmtCurrency(totalRevenue));
    setText('statRevenueMeta', App.fmtCurrency(todayRevenue));
    setText('statPending', pending);
    setText('statCompleted', completedAll);

    renderAppointmentsChart(appointments);
    renderRevenueChart(bills);
    renderQueueOverview(queue, data);
    renderActivities(data.activities || []);
    renderRecentAppointments(appointments, data);
    renderDoctorAvailability(doctors, appointments);
  }

  function setText(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }

  function renderAppointmentsChart(appointments) {
    const ctx = document.getElementById('appointmentsChart');
    if (!ctx || typeof Chart === 'undefined') return;
    // Last 7 days
    const labels = [];
    const totals = [];
    const completed = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0,10);
      labels.push(d.toLocaleDateString('en-IN', { weekday: 'short' }));
      const day = appointments.filter(a => a.date === iso);
      totals.push(day.length);
      completed.push(day.filter(a => a.status === 'Completed').length);
    }
    new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Total', data: totals, borderColor: '#2563EB', backgroundColor: 'rgba(37,99,235,0.08)', tension: 0.4, fill: true, pointRadius: 3, pointHoverRadius: 4 },
          { label: 'Completed', data: completed, borderColor: '#0D9488', backgroundColor: 'rgba(13,148,136,0.06)', tension: 0.4, fill: true, pointRadius: 3, pointHoverRadius: 4 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0, color: '#64748B' }, grid: { color: '#EEF2F7' }, border: { display: false } },
          x: { ticks: { color: '#64748B' }, grid: { display: false }, border: { display: false } }
        }
      }
    });
  }

  function renderRevenueChart(bills) {
    const ctx = document.getElementById('revenueChart');
    if (!ctx || typeof Chart === 'undefined') return;
    const months = [];
    const values = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
      months.push(d.toLocaleDateString('en-IN', { month: 'short' }));
      const sum = bills
        .filter(b => (b.date || '').startsWith(key) && (b.status === 'Paid' || b.status === 'Partially Paid'))
        .reduce((s,b) => s + Number(b.total || 0), 0);
      values.push(sum);
    }
    // Ensure some visual data if sparse
    if (values.every(v => v === 0)) { values[4] = 8200; values[5] = 5200; }
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: months,
        datasets: [{
          label: 'Revenue',
          data: values,
          backgroundColor: 'rgba(37,99,235,0.75)',
          hoverBackgroundColor: '#2563EB',
          borderRadius: 8,
          borderSkipped: false,
          barPercentage: 0.55
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { color: '#64748B', callback: (v) => '₹' + v }, grid: { color: '#EEF2F7' }, border: { display: false } },
          x: { ticks: { color: '#64748B' }, grid: { display: false }, border: { display: false } }
        }
      }
    });
  }

  function renderQueueOverview(queue, data) {
    const el = document.getElementById('dashboardQueueList');
    if (!el) return;
    const items = queue.slice().sort((a,b) => {
      const order = { 'In Consultation': 0, 'Waiting': 1, 'Completed': 2, 'Skipped': 3 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9);
    }).slice(0, 5);
    if (!items.length) { el.innerHTML = '<div class="empty-state"><p>No patients in queue today.</p></div>'; return; }
    el.innerHTML = items.map(q => {
      const p = (data.patients || []).find(x => x.id === q.patientId);
      const d = (data.doctors || []).find(x => x.id === q.doctorId);
      const cls = q.status === 'In Consultation' ? 'is-consultation' : q.status === 'Waiting' ? 'is-waiting' : q.status === 'Completed' ? 'is-completed' : 'is-skipped';
      return `
        <div class="queue-card ${cls}">
          <div class="queue-token">${App.escapeHTML(q.token)}</div>
          <div class="queue-info">
            <p class="queue-name">${App.escapeHTML(p ? p.name : 'Unknown')}</p>
            <p class="queue-meta">${App.escapeHTML(d ? d.name : '')} • ${App.escapeHTML(q.checkInTime || '')}</p>
          </div>
          ${App.statusBadge(q.status)}
        </div>`;
    }).join('');
  }

  function renderActivities(activities) {
    const el = document.getElementById('dashboardActivityList');
    if (!el) return;
    const items = activities.slice().sort((a,b) => (b.ts||0)-(a.ts||0)).slice(0, 6);
    if (!items.length) { el.innerHTML = '<p class="text-muted text-sm">No recent activity.</p>'; return; }
    el.innerHTML = items.map(a => `
      <div class="activity-item">
        <div class="activity-dot ${App.escapeHTML(a.color || 'blue')}"><i data-lucide="${App.escapeHTML(a.icon || 'info')}"></i></div>
        <div>
          <p class="activity-text">${a.text}</p>
          <p class="activity-time">${App.escapeHTML(a.time || '')}</p>
        </div>
      </div>
    `).join('');
    App.initIcons(el);
  }

  function renderRecentAppointments(appointments, data) {
    const el = document.getElementById('dashboardAppointmentsTable');
    if (!el) return;
    const items = appointments.slice().sort((a,b) => {
      if (a.date === b.date) return App.timeToMinutes(b.time) - App.timeToMinutes(a.time);
      return (b.date || '').localeCompare(a.date || '');
    }).slice(0, 6);
    el.innerHTML = items.map(a => {
      const p = (data.patients || []).find(x => x.id === a.patientId);
      const d = (data.doctors || []).find(x => x.id === a.doctorId);
      return `
        <tr>
          <td>
            <div class="user-cell">
              <div class="avatar sm ${App.avatarColor(p?.name)}">${App.getInitials(p?.name || 'U')}</div>
              <div>
                <p class="name">${App.escapeHTML(p?.name || 'Unknown')}</p>
                <p class="cell-muted">${App.escapeHTML(a.patientId)}</p>
              </div>
            </div>
          </td>
          <td>${App.escapeHTML(d?.name || 'Unknown')}</td>
          <td>${App.fmtDate(a.date)}</td>
          <td>${App.escapeHTML(a.time)}</td>
          <td>${App.statusBadge(a.status)}</td>
        </tr>`;
    }).join('');
  }

  function renderDoctorAvailability(doctors, appointments) {
    const el = document.getElementById('dashboardDoctorAvailability');
    if (!el) return;
    const today = App.todayISO();
    el.innerHTML = doctors.map(d => {
      const count = appointments.filter(a => a.doctorId === d.id && a.date === today).length;
      return `
        <div class="simple-list-item">
          <div class="user-cell">
            <div class="avatar ${App.avatarColor(d.name)}">${App.getInitials(d.name)}</div>
            <div>
              <p class="sli-title">${App.escapeHTML(d.name)}</p>
              <p class="sli-sub">${App.escapeHTML(d.specialization)} • ${count} appt(s) today</p>
            </div>
          </div>
          <div class="sli-meta">${App.statusBadge(d.availability)}</div>
        </div>`;
    }).join('');
  }

  function renderDoctorDashboard(session) {
    const data = Store.getData();
    const doctorId = session.doctorId || 'D-101';
    const doctor = (data.doctors || []).find(d => d.id === doctorId) || (data.doctors || [])[0] || null;
    const doctorMatch = (id) => doctor ? id === doctor.id : id === doctorId;
    const today = App.todayISO();
    const myAppointments = (data.appointments || []).filter(a => doctorMatch(a.doctorId));
    const todayApts = myAppointments.filter(a => a.date === today).sort((a,b) => App.timeToMinutes(a.time)-App.timeToMinutes(b.time));
    const waiting = (data.queue || []).filter(q => doctorMatch(q.doctorId) && q.status === 'Waiting').length;
    const completedToday = todayApts.filter(a => a.status === 'Completed').length;
    const upcoming = myAppointments.filter(a => a.date >= today && ['Scheduled','Confirmed','Waiting','In Consultation'].includes(a.status)).length;

    setText('docStatToday', todayApts.length);
    setText('docStatWaiting', waiting);
    setText('docStatCompleted', completedToday);
    setText('docStatUpcoming', upcoming);
    const welcome = App.qs('#doctorWelcome');
    if (welcome) welcome.textContent = `Welcome back, ${doctor ? doctor.name : (session.name || 'Doctor')}`;

    // Today's schedule table
    const tbody = document.getElementById('doctorTodayTable');
    if (tbody) {
      if (!todayApts.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748B;padding:28px;">No appointments scheduled for today.</td></tr>';
      } else {
        tbody.innerHTML = todayApts.map(a => {
          const p = (data.patients || []).find(x => x.id === a.patientId);
          return `<tr>
            <td>${App.escapeHTML(a.time)}</td>
            <td><div class="user-cell"><div class="avatar sm ${App.avatarColor(p?.name)}">${App.getInitials(p?.name||'U')}</div><div><p class="name">${App.escapeHTML(p?.name||'Unknown')}</p><p class="cell-muted">${App.escapeHTML(a.patientId)}</p></div></div></td>
            <td>${App.escapeHTML(a.reason || '-')}</td>
            <td>${App.statusBadge(a.status)}</td>
            <td><a class="btn btn-outline btn-sm" href="appointments.html?doctor=${encodeURIComponent(doctor ? doctor.id : a.doctorId)}">View</a></td>
          </tr>`;
        }).join('');
      }
    }

    // Next patients (queue)
    const qEl = document.getElementById('doctorQueueList');
    if (qEl) {
      const items = (data.queue || []).filter(q => doctorMatch(q.doctorId) && q.status !== 'Completed').sort((a,b)=>{
        const o={ 'In Consultation':0,'Waiting':1,'Skipped':2}; return (o[a.status]??9)-(o[b.status]??9);
      }).slice(0,5);
      qEl.innerHTML = items.length ? items.map(q => {
        const p = (data.patients || []).find(x => x.id === q.patientId);
        const cls = q.status === 'In Consultation' ? 'is-consultation' : q.status === 'Waiting' ? 'is-waiting' : 'is-skipped';
        return `<div class="queue-card ${cls}">
          <div class="queue-token">${App.escapeHTML(q.token)}</div>
          <div class="queue-info"><p class="queue-name">${App.escapeHTML(p?.name||'Unknown')}</p><p class="queue-meta">${App.escapeHTML(q.checkInTime||'')}</p></div>
          ${App.statusBadge(q.status)}
        </div>`;
      }).join('') : '<p class="text-muted text-sm">No patients in queue.</p>';
    }

    // Upcoming appointments
    const upEl = document.getElementById('doctorUpcomingList');
    if (upEl) {
      const items = myAppointments.filter(a => a.date > today && ['Scheduled','Confirmed'].includes(a.status))
        .sort((a,b)=> (a.date||'').localeCompare(b.date||'') || App.timeToMinutes(a.time)-App.timeToMinutes(b.time)).slice(0,5);
      upEl.innerHTML = items.length ? items.map(a => {
        const p = (data.patients || []).find(x => x.id === a.patientId);
        return `<div class="simple-list-item">
          <div class="user-cell"><div class="avatar sm ${App.avatarColor(p?.name)}">${App.getInitials(p?.name||'U')}</div>
          <div><p class="sli-title">${App.escapeHTML(p?.name||'Unknown')}</p><p class="sli-sub">${App.escapeHTML(a.reason||'Consultation')}</p></div></div>
          <div class="sli-meta"><p class="sli-value" style="font-size:0.8125rem;">${App.fmtDate(a.date)}</p><p class="sli-sub">${App.escapeHTML(a.time)}</p></div>
        </div>`;
      }).join('') : '<p class="text-muted text-sm">No upcoming appointments.</p>';
    }
  }

  function renderReceptionistDashboard() {
    const data = Store.getData();
    const today = App.todayISO();
    const appointments = data.appointments || [];
    const todays = appointments.filter(a => a.date === today);
    const waiting = (data.queue || []).filter(q => q.status === 'Waiting').length;
    const pendingPayments = (data.bills || []).filter(b => b.status === 'Pending' || b.status === 'Partially Paid').length;

    setText('recepStatToday', todays.length);
    setText('recepStatPatients', (data.patients || []).length);
    setText('recepStatWaiting', waiting);
    setText('recepStatPendingPayments', pendingPayments);

    // Today's appointments
    const tbody = document.getElementById('recepTodayTable');
    if (tbody) {
      const items = todays.slice().sort((a,b)=>App.timeToMinutes(a.time)-App.timeToMinutes(b.time)).slice(0,8);
      tbody.innerHTML = items.length ? items.map(a => {
        const p = (data.patients||[]).find(x=>x.id===a.patientId);
        const d = (data.doctors||[]).find(x=>x.id===a.doctorId);
        return `<tr>
          <td>${App.escapeHTML(a.time)}</td>
          <td>${App.escapeHTML(p?.name||'Unknown')}</td>
          <td>${App.escapeHTML(d?.name||'Unknown')}</td>
          <td>${App.statusBadge(a.status)}</td>
          <td><a class="btn btn-outline btn-sm" href="appointments.html">Manage</a></td>
        </tr>`;
      }).join('') : '<tr><td colspan="5" style="text-align:center;color:#64748B;padding:28px;">No appointments for today.</td></tr>';
    }

    // Queue summary
    const qEl = document.getElementById('recepQueueList');
    if (qEl) {
      const items = (data.queue || []).filter(q => q.status !== 'Completed').slice(0,5);
      qEl.innerHTML = items.length ? items.map(q => {
        const p = (data.patients||[]).find(x=>x.id===q.patientId);
        const cls = q.status === 'In Consultation' ? 'is-consultation' : q.status === 'Waiting' ? 'is-waiting' : 'is-skipped';
        return `<div class="queue-card ${cls}">
          <div class="queue-token">${App.escapeHTML(q.token)}</div>
          <div class="queue-info"><p class="queue-name">${App.escapeHTML(p?.name||'Unknown')}</p><p class="queue-meta">${App.escapeHTML(App.getDoctorName(q.doctorId))}</p></div>
          ${App.statusBadge(q.status)}
        </div>`;
      }).join('') : '<p class="text-muted text-sm">No active queue.</p>';
    }
  }

  function renderPatientDashboard(session) {
    const data = Store.getData();
    const patientId = session.patientId || 'P-1001';
    const patient = (data.patients || []).find(p => p.id === patientId) || data.patients[0];
    if (!patient) return;

    const today = App.todayISO();
    const myApts = (data.appointments || []).filter(a => a.patientId === patient.id);
    const upcoming = myApts.filter(a => a.date >= today && !['Cancelled','Completed','No Show'].includes(a.status))
      .sort((a,b)=> (a.date||'').localeCompare(b.date||'') || App.timeToMinutes(a.time)-App.timeToMinutes(b.time));
    const past = myApts.filter(a => a.date < today || ['Completed','Cancelled','No Show'].includes(a.status))
      .sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    const myRx = (data.prescriptions || []).filter(r => r.patientId === patient.id).sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    const myBills = (data.bills || []).filter(b => b.patientId === patient.id).sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    const pendingAmt = myBills.filter(b => b.status === 'Pending' || b.status === 'Partially Paid').reduce((s,b)=>s+Number(b.total||0),0);

    setText('patientWelcomeName', patient.name.split(' ')[0]);
    setText('patientIdPill', patient.id);
    setText('patientStatUpcoming', upcoming.length);
    setText('patientStatPrescriptions', myRx.length);
    setText('patientStatBills', App.fmtCurrency(pendingAmt));

    // Upcoming appointment card
    const next = upcoming[0];
    const nextEl = document.getElementById('patientNextAppointment');
    if (nextEl) {
      if (next) {
        const doc = (data.doctors||[]).find(d=>d.id===next.doctorId);
        nextEl.innerHTML = `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;">
            <div>
              <p style="font-size:0.8125rem;color:#64748B;font-weight:600;margin-bottom:6px;">Next appointment</p>
              <p style="font-size:1.25rem;font-weight:800;color:#1E293B;margin-bottom:6px;">${App.escapeHTML(doc?.name||'Doctor')}</p>
              <p style="color:#64748B;font-size:0.9rem;margin-bottom:10px;">${App.escapeHTML(doc?.specialization||'')}</p>
              <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.875rem;color:#334155;">
                <span style="display:inline-flex;align-items:center;gap:6px;"><i data-lucide="calendar" style="width:16px;height:16px;color:#2563EB;"></i>${App.fmtDate(next.date)}</span>
                <span style="display:inline-flex;align-items:center;gap:6px;"><i data-lucide="clock-3" style="width:16px;height:16px;color:#2563EB;"></i>${App.escapeHTML(next.time)}</span>
              </div>
            </div>
            <div style="text-align:right;">${App.statusBadge(next.status)}<p style="margin-top:10px;font-size:0.8125rem;color:#64748B;">${App.escapeHTML(next.reason||'')}</p></div>
          </div>`;
      } else {
        nextEl.innerHTML = `<div class="empty-state" style="padding:24px 0;"><p>No upcoming appointments.</p><a class="btn btn-primary btn-sm" style="margin-top:12px;" href="appointments.html?action=book">Book an appointment</a></div>`;
      }
      App.initIcons(nextEl);
    }

    // Recent appointments
    const apEl = document.getElementById('patientRecentAppointments');
    if (apEl) {
      const items = myApts.slice().sort((a,b)=> (b.date||'').localeCompare(a.date||'') || App.timeToMinutes(b.time)-App.timeToMinutes(a.time)).slice(0,4);
      apEl.innerHTML = items.length ? items.map(a => {
        const doc = (data.doctors||[]).find(d=>d.id===a.doctorId);
        return `<div class="simple-list-item">
          <div><p class="sli-title">${App.escapeHTML(doc?.name||'Doctor')}</p><p class="sli-sub">${App.fmtDate(a.date)} • ${App.escapeHTML(a.time)}</p></div>
          <div class="sli-meta">${App.statusBadge(a.status)}</div>
        </div>`;
      }).join('') : '<p class="text-muted text-sm">No appointments yet.</p>';
    }

    // Latest prescription
    const rxEl = document.getElementById('patientLatestRx');
    if (rxEl) {
      const rx = myRx[0];
      if (rx) {
        const doc = (data.doctors||[]).find(d=>d.id===rx.doctorId);
        rxEl.innerHTML = `
          <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
            <div><p class="sli-title">${App.escapeHTML(rx.diagnosis || 'Prescription')}</p><p class="sli-sub">${App.escapeHTML(doc?.name||'')} • ${App.fmtDate(rx.date)}</p></div>
            ${App.statusBadge(rx.status)}
          </div>
          <p style="font-size:0.8125rem;color:#64748B;margin-bottom:8px;">Medicines: ${rx.medicines.length}</p>
          <a class="btn btn-outline btn-sm" href="prescriptions.html">View prescriptions</a>`;
      } else {
        rxEl.innerHTML = '<p class="text-muted text-sm">No prescriptions available.</p>';
      }
    }

    // Pending bills
    const billEl = document.getElementById('patientPendingBills');
    if (billEl) {
      const pending = myBills.filter(b => b.status === 'Pending' || b.status === 'Partially Paid');
      billEl.innerHTML = pending.length ? pending.map(b => `
        <div class="simple-list-item">
          <div><p class="sli-title">${App.escapeHTML(b.id)}</p><p class="sli-sub">${App.fmtDate(b.date)}</p></div>
          <div class="sli-meta"><p class="sli-value">${App.fmtCurrency(b.total)}</p><div style="margin-top:6px;">${App.statusBadge(b.status)}</div></div>
        </div>`).join('') : '<p class="text-muted text-sm">No pending payments. You\'re all caught up!</p>';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
