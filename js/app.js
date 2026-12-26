/* ==========================================================
   CLINIC O'CLOCK - Shared App Utilities
   ========================================================== */
(function () {
  // ---------- Utilities ----------
  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtCurrency(amount) {
    const n = Number(amount || 0);
    return '₹' + n.toLocaleString('en-IN');
  }

  function fmtDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtDateLong(iso) {
    if (!iso) return '-';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  }

  function todayISO() { return Store.todayISO(); }

  function isToday(iso) { return iso === todayISO(); }

  function getInitials(name) {
    return String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(p => p[0].toUpperCase())
      .join('') || 'U';
  }

  function avatarColor(name) {
    const colors = ['blue', 'teal', 'amber', 'purple', 'green', 'rose'];
    let hash = 0;
    const s = String(name || '');
    for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  }

  function statusBadge(status) {
    const map = {
      'Scheduled': 'badge-scheduled',
      'Confirmed': 'badge-confirmed',
      'Waiting': 'badge-waiting',
      'In Consultation': 'badge-in-consultation',
      'Completed': 'badge-completed',
      'Cancelled': 'badge-cancelled',
      'No Show': 'badge-no-show',
      'Paid': 'badge-paid',
      'Pending': 'badge-pending',
      'Partially Paid': 'badge-partial',
      'Refunded': 'badge-refunded',
      'Active': 'badge-active',
      'Inactive': 'badge-inactive',
      'Available': 'badge-completed',
      'Unavailable': 'badge-cancelled',
      'On Leave': 'badge-pending',
      'Draft': 'badge-pending',
      'Finalized': 'badge-completed',
      'Skipped': 'badge-gray'
    };
    const cls = map[status] || 'badge-gray';
    return `<span class="badge ${cls}"><span class="badge-dot"></span>${escapeHTML(status)}</span>`;
  }

  function getPatientName(id) {
    const p = Store.getById('patients', id);
    return p ? p.name : 'Unknown Patient';
  }
  function getDoctorName(id) {
    const d = Store.getById('doctors', id);
    return d ? d.name : 'Unknown Doctor';
  }
  function getPatient(id) { return Store.getById('patients', id); }
  function getDoctor(id) { return Store.getById('doctors', id); }

  function calcAge(dob) {
    if (!dob) return '-';
    const d = new Date(dob + 'T00:00:00');
    if (isNaN(d.getTime())) return '-';
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
    return age;
  }

  function timeToMinutes(t) {
    // "09:30 AM"
    if (!t) return 0;
    const m = String(t).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return 0;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ap = m[3].toUpperCase();
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  }

  function sortByTime(arr, field) {
    return arr.slice().sort((a, b) => timeToMinutes(a[field]) - timeToMinutes(b[field]));
  }

  function debounce(fn, delay) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  // ---------- Toast ----------
  function showToast(message, type, title) {
    let container = qs('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const icons = { success: 'check-circle-2', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };
    const titles = { success: 'Success', error: 'Error', warning: 'Notice', info: 'Info' };
    const t = type || 'info';
    const el = document.createElement('div');
    el.className = `toast ${t}`;
    el.innerHTML = `
      <div class="toast-icon"><i data-lucide="${icons[t] || 'info'}"></i></div>
      <div class="toast-content">
        <div class="toast-title">${escapeHTML(title || titles[t] || 'Info')}</div>
        <div class="toast-msg">${escapeHTML(message || '')}</div>
      </div>
    `;
    container.appendChild(el);
    if (window.lucide) lucide.createIcons({ nodes: [el] });
    setTimeout(() => {
      el.classList.add('hiding');
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }, 3200);
  }

  // ---------- Modal ----------
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (window.lucide) lucide.createIcons();
  }
  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('open');
    if (!qs('.modal-overlay.open')) document.body.style.overflow = '';
  }
  function wireModalClosers() {
    qsa('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('open');
          if (!qs('.modal-overlay.open')) document.body.style.overflow = '';
        }
      });
    });
    qsa('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-close-modal');
        if (id) closeModal(id);
        else {
          const overlay = btn.closest('.modal-overlay');
          if (overlay) { overlay.classList.remove('open'); if (!qs('.modal-overlay.open')) document.body.style.overflow = ''; }
        }
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        qsa('.modal-overlay.open').forEach(m => m.classList.remove('open'));
        document.body.style.overflow = '';
      }
    });
  }

  // ---------- Confirm ----------
  function confirmAction({ title, message, okText, okClass, onOk }) {
    let overlay = document.getElementById('confirmModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.id = 'confirmModal';
      overlay.innerHTML = `
        <div class="modal modal-sm" role="dialog" aria-modal="true" aria-label="Confirm action">
          <div class="modal-header">
            <div>
              <h3 class="modal-title" id="confirmTitle">Confirm</h3>
              <p class="modal-subtitle" id="confirmMsg"></p>
            </div>
            <button class="modal-close" data-confirm-cancel aria-label="Close"><i data-lucide="x"></i></button>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" data-confirm-cancel>Cancel</button>
            <button class="btn btn-danger" id="confirmOkBtn">Delete</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal('confirmModal'); });
      overlay.querySelectorAll('[data-confirm-cancel]').forEach(b => b.addEventListener('click', () => closeModal('confirmModal')));
    }
    qs('#confirmTitle', overlay).textContent = title || 'Confirm';
    qs('#confirmMsg', overlay).textContent = message || 'Are you sure?';
    const okBtn = qs('#confirmOkBtn', overlay);
    okBtn.textContent = okText || 'Delete';
    okBtn.className = 'btn ' + (okClass || 'btn-danger');
    const newBtn = okBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newBtn, okBtn);
    newBtn.addEventListener('click', () => {
      closeModal('confirmModal');
      if (typeof onOk === 'function') onOk();
    });
    if (window.lucide) lucide.createIcons({ nodes: [overlay] });
    openModal('confirmModal');
  }

  // ---------- Shell (sidebar/topbar) ----------
  function initShell() {
    const toggle = qs('#sidebarToggle');
    const sidebar = qs('.sidebar');
    const overlay = qs('#sidebarOverlay');
    const close = qs('#sidebarClose');
    function openSidebar() {
      sidebar && sidebar.classList.add('open');
      overlay && overlay.classList.add('open');
      toggle && toggle.setAttribute('aria-expanded', 'true');
      sidebar && sidebar.setAttribute('aria-hidden', 'false');
      if (sidebar) sidebar.scrollTop = 0;
      close && close.focus({ preventScroll: true });
    }
    function closeSidebar(restoreFocus) {
      sidebar && sidebar.classList.remove('open');
      overlay && overlay.classList.remove('open');
      toggle && toggle.setAttribute('aria-expanded', 'false');
      sidebar && sidebar.setAttribute('aria-hidden', 'true');
      if (restoreFocus && toggle && window.innerWidth <= 980) toggle.focus({ preventScroll: true });
    }
    if (sidebar) sidebar.setAttribute('aria-hidden', window.innerWidth > 980 ? 'false' : 'true');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    toggle && toggle.addEventListener('click', () => {
      sidebar && sidebar.classList.contains('open') ? closeSidebar(true) : openSidebar();
    });
    close && close.addEventListener('click', () => closeSidebar(true));
    overlay && overlay.addEventListener('click', () => closeSidebar(true));
    qsa('.sidebar-nav a, .sidebar-footer a', sidebar).forEach(link => {
      link.addEventListener('click', () => closeSidebar());
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar && sidebar.classList.contains('open')) closeSidebar(true);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 980 && sidebar && sidebar.classList.contains('open')) closeSidebar();
    }, { passive: true });

    // Active nav link
    const path = window.location.pathname.split('/').pop() || 'index.html';
    qsa('.sidebar-link[data-page]').forEach(link => {
      const page = link.getAttribute('data-page');
      link.classList.toggle('active', page === path);
    });

    // Session user
    const session = Store.getSession();
    if (session) {
      const nameEl = qs('#sidebarUserName');
      const roleEl = qs('#sidebarUserRole');
      const avatarEl = qs('#sidebarAvatar');
      const topAvatar = qs('#topbarAvatar');
      if (nameEl) nameEl.textContent = session.name;
      if (roleEl) roleEl.textContent = formatRole(session.role);
      if (avatarEl) avatarEl.textContent = session.avatar || getInitials(session.name);
      if (topAvatar) topAvatar.textContent = session.avatar || getInitials(session.name);
    }

    // Logout
    qsa('[data-logout]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        Auth.logout('login.html');
      });
    });

    // Topbar date
    const dateEl = qs('#topbarDate');
    if (dateEl) {
      const d = new Date();
      dateEl.textContent = d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    }

    wireModalClosers();
  }

  function formatRole(role) {
    const map = { admin: 'Administrator', doctor: 'Doctor', receptionist: 'Receptionist', patient: 'Patient' };
    return map[role] || role;
  }

  function setPageTitle(title) {
    const el = qs('#pageTitle');
    if (el) el.textContent = title;
    document.title = title ? `${title} | Clinic O'Clock` : "Clinic O'Clock";
  }

  // ---------- Form helpers ----------
  function getFormData(form) {
    const fd = new FormData(form);
    const obj = {};
    for (const [k, v] of fd.entries()) obj[k] = String(v).trim();
    return obj;
  }

  function setFormData(form, data) {
    Object.keys(data || {}).forEach(k => {
      const field = form.elements.namedItem(k);
      if (!field) return;
      if (field.type === 'checkbox') field.checked = !!data[k];
      else field.value = data[k] ?? '';
    });
  }

  function clearForm(form) {
    form.reset();
    qsa('.form-error', form).forEach(el => { el.textContent = ''; });
    qsa('.form-control.error', form).forEach(el => el.classList.remove('error'));
  }

  function showFieldError(form, name, message) {
    const field = form.elements.namedItem(name);
    if (field && field.classList) field.classList.add('error');
    const err = qs(`[data-error-for="${name}"]`, form);
    if (err) err.textContent = message || '';
  }

  function clearErrors(form) {
    qsa('.form-error', form).forEach(el => { el.textContent = ''; });
    qsa('.form-control.error', form).forEach(el => el.classList.remove('error'));
  }

  function validateRequired(form, fields) {
    let ok = true;
    clearErrors(form);
    fields.forEach(f => {
      const val = (form.elements.namedItem(f.name)?.value || '').trim();
      if (!val) { showFieldError(form, f.name, f.message || 'This field is required.'); ok = false; }
      else if (f.pattern && !f.pattern.test(val)) { showFieldError(form, f.name, f.message || 'Invalid value.'); ok = false; }
      else if (f.minLength && val.length < f.minLength) { showFieldError(form, f.name, f.message || `Minimum ${f.minLength} characters.`); ok = false; }
    });
    return ok;
  }

  // ---------- Icons ----------
  function initIcons(root) {
    if (window.lucide) lucide.createIcons(root ? { nodes: [root] } : undefined);
  }

  // ---------- Expose ----------
  window.App = {
    escapeHTML, fmtCurrency, fmtDate, fmtDateLong, todayISO, isToday,
    getInitials, avatarColor, statusBadge,
    getPatientName, getDoctorName, getPatient, getDoctor,
    calcAge, timeToMinutes, sortByTime, debounce, qs, qsa,
    showToast, openModal, closeModal, confirmAction,
    initShell, formatRole, setPageTitle,
    getFormData, setFormData, clearForm, showFieldError, clearErrors, validateRequired,
    initIcons
  };
})();

  // ---------- Role-aware sidebar ----------
  const NAVS = {
    admin: [
      { section: 'Main' },
      { page: 'admin-dashboard.html', href: 'admin-dashboard.html', icon: 'layout-dashboard', label: 'Dashboard' },
      { page: 'patients.html', href: 'patients.html', icon: 'users', label: 'Patients' },
      { page: 'doctors.html', href: 'doctors.html', icon: 'stethoscope', label: 'Doctors' },
      { page: 'appointments.html', href: 'appointments.html', icon: 'calendar-check', label: 'Appointments' },
      { page: 'queue.html', href: 'queue.html', icon: 'list-ordered', label: 'OPD Queue' },
      { section: 'Clinical' },
      { page: 'prescriptions.html', href: 'prescriptions.html', icon: 'file-prescription', label: 'Prescriptions' },
      { page: 'billing.html', href: 'billing.html', icon: 'receipt', label: 'Billing' },
      { page: 'reports.html', href: 'reports.html', icon: 'bar-chart-3', label: 'Reports' },
      { section: 'Admin' },
      { page: 'staff.html', href: 'staff.html', icon: 'user-cog', label: 'Staff Management' },
      { page: 'settings.html', href: 'settings.html', icon: 'settings', label: 'Settings' },
    ],
    doctor: [
      { section: 'Doctor Portal' },
      { page: 'doctor-dashboard.html', href: 'doctor-dashboard.html', icon: 'layout-dashboard', label: 'Dashboard' },
      { page: 'appointments.html', href: 'appointments.html', icon: 'calendar-check', label: 'My Appointments' },
      { page: 'queue.html', href: 'queue.html', icon: 'list-ordered', label: 'OPD Queue' },
      { page: 'patients.html', href: 'patients.html', icon: 'users', label: 'Patients' },
      { page: 'prescriptions.html', href: 'prescriptions.html', icon: 'file-prescription', label: 'Prescriptions' },
      { section: 'Account' },
      { page: 'settings.html', href: 'settings.html#profile', icon: 'user', label: 'My Profile' },
    ],
    receptionist: [
      { section: 'Reception' },
      { page: 'receptionist-dashboard.html', href: 'receptionist-dashboard.html', icon: 'layout-dashboard', label: 'Dashboard' },
      { page: 'patients.html', href: 'patients.html', icon: 'users', label: 'Patients' },
      { page: 'appointments.html', href: 'appointments.html', icon: 'calendar-check', label: 'Appointments' },
      { page: 'queue.html', href: 'queue.html', icon: 'list-ordered', label: 'OPD Queue' },
      { page: 'billing.html', href: 'billing.html', icon: 'receipt', label: 'Billing' },
      { section: 'Account' },
      { page: 'settings.html', href: 'settings.html#profile', icon: 'user', label: 'My Profile' },
    ],
    patient: [
      { section: 'Patient Portal' },
      { page: 'patient-dashboard.html', href: 'patient-dashboard.html', icon: 'layout-dashboard', label: 'My Dashboard' },
      { page: 'settings.html', href: 'settings.html#profile', icon: 'user', label: 'My Profile' },
      { page: 'appointments-book', href: 'appointments.html?action=book', icon: 'calendar-plus', label: 'Book Appointment' },
      { page: 'appointments.html', href: 'appointments.html', icon: 'calendar-check', label: 'My Appointments' },
      { page: 'patients.html', href: 'patients.html#history', icon: 'heart-pulse', label: 'Medical History' },
      { page: 'prescriptions.html', href: 'prescriptions.html', icon: 'file-prescription', label: 'My Prescriptions' },
      { page: 'billing.html', href: 'billing.html', icon: 'receipt', label: 'My Bills' },
      { section: 'Account' },
      { page: 'settings.html', href: 'settings.html', icon: 'settings', label: 'Settings' },
    ]
  };

  function renderSidebarForRole(role, activePage) {
    const nav = document.querySelector('#sidebarNav');
    if (!nav) return;
    const esc = (window.App && App.escapeHTML) ? App.escapeHTML : (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const items = NAVS[role] || NAVS.admin;
    const current = activePage || (window.location.pathname.split('/').pop() || '');
    const hash = window.location.hash;
    nav.innerHTML = items.map(item => {
      if (item.section) return `<p class="nav-section-label">${esc(item.section)}</p>`;
      let active = false;
      if (item.page === 'appointments-book') {
        active = current === 'appointments.html' && window.location.search.includes('action=book');
      } else if (item.href.includes('#profile')) {
        active = current === 'settings.html' && hash === '#profile';
      } else if (item.href.includes('#history')) {
        active = current === 'patients.html' && hash === '#history';
      } else if (item.page === 'settings.html' && !item.href.includes('#')) {
        active = current === 'settings.html' && hash !== '#profile';
      } else if (item.page === 'appointments.html' && !item.href.includes('action=book')) {
        active = current === 'appointments.html' && !window.location.search.includes('action=book');
      } else if (item.page === 'patients.html' && !item.href.includes('#')) {
        active = current === 'patients.html' && hash !== '#history';
      } else {
        active = current === item.page;
      }
      return `<a class="sidebar-link ${active ? 'active' : ''}" data-page="${esc(item.page)}" href="${esc(item.href)}"><i data-lucide="${esc(item.icon)}"></i><span>${esc(item.label)}</span></a>`;
    }).join('');
    if (window.App && App.initIcons) App.initIcons(nav);

    const brandLink = document.querySelector('.sidebar-brand .brand');
    if (brandLink && window.Auth && Auth.roleHome) brandLink.href = Auth.roleHome(role);
  }

  window.App = window.App || {};
  window.App.renderSidebarForRole = renderSidebarForRole;
  window.App.NAVS = NAVS;
