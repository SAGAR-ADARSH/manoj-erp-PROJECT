/**
 * Admin portal controller - BIT Mesra MCA ERP
 * Drives /admin/dashboard.html: KPIs, user provisioning (single + CSV bulk),
 * subject assignment, bulk enrolment and institution-wide notices.
 * Talks to the API through js/api.js (JWT + standard envelope).
 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const State = {
    view: 'dashboard',
    user: null,
    search: '',
    users: [],
    subjects: [],
    teachers: [],
    students: [],
    notices: [],
    kpis: null
  };

  // ---------------------------------------------------------------- helpers
  // Bootstrap is loaded from a CDN; if that request fails the portal must still
  // work, so modals and toasts fall back to a minimal built-in implementation.
  const hasBootstrap = () => typeof window.bootstrap !== 'undefined' && window.bootstrap.Modal;

  function openModal(selector) {
    const el = $(selector);
    if (!el) return null;
    if (hasBootstrap()) {
      const instance = window.bootstrap.Modal.getOrCreateInstance(el);
      instance.show();
      return instance;
    }
    el.classList.add('show');
    el.style.display = 'block';
    el.removeAttribute('aria-hidden');
    el.setAttribute('aria-modal', 'true');
    return { hide: () => closeModal(el) };
  }

  function closeModal(elOrSelector) {
    const el = typeof elOrSelector === 'string' ? $(elOrSelector) : elOrSelector;
    if (!el) return;
    if (hasBootstrap()) {
      const instance = window.bootstrap.Modal.getInstance(el);
      if (instance) instance.hide();
      return;
    }
    el.classList.remove('show');
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
  }

  function toast(message, type = 'info') {
    const c = $('#toastContainer');
    if (!c) return;
    const bg = { success: '#166534', error: '#991b1b', info: '#0f172a', warning: '#92400e' }[type] || '#0f172a';
    const el = document.createElement('div');
    el.className = 'toast align-items-center text-white border-0 mb-2';
    el.style.background = bg;
    el.innerHTML = `<div class="d-flex"><div class="toast-body small fw-semibold">${esc(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>`;
    c.appendChild(el);
    if (hasBootstrap() && window.bootstrap.Toast) {
      const t = new window.bootstrap.Toast(el, { delay: 4000 });
      t.show();
      el.addEventListener('hidden.bs.toast', () => el.remove());
      return;
    }
    el.classList.add('show');
    el.style.opacity = '1';
    setTimeout(() => el.remove(), 4000);
  }

  const fmtDate = (d) => {
    if (!d) return '-';
    const date = new Date(d);
    return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const initials = (name) => String(name || 'NA')
    .replace(/^(prof|dr|mr|ms|mrs)\.?\s+/i, '')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

  const badge = (text, tone = 'neutral') => {
    const tones = {
      neutral: 'background:var(--bg-soft);border:1px solid var(--border);color:var(--text);',
      green: 'background:#dcfce7;color:#166534;border:1px solid #bbf7d0;',
      red: 'background:#fee2e2;color:#991b1b;border:1px solid #fecaca;',
      amber: 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;',
      blue: 'background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe;'
    };
    return `<span class="badge rounded-pill" style="font-weight:700;${tones[tone] || tones.neutral}">${esc(text)}</span>`;
  };

  // ------------------------------------------------------------------ shell
  function setUser(user) {
    State.user = user;
    const name = user ? (user.name || user.fullName) : 'System Administrator';
    const av = initials(name);
    ['#headerUserName', '#sideUserName'].forEach((sel) => { const el = $(sel); if (el) el.textContent = name; });
    ['#headerAvatar', '#sideAvatar'].forEach((sel) => { const el = $(sel); if (el) el.textContent = av; });
  }

  function setView(view) {
    State.view = view;
    $$('.sidebar-nav .nav-link').forEach((b) => {
      if (b.dataset.view) b.classList.toggle('active', b.dataset.view === view);
    });
    const url = new URL(window.location.href);
    url.searchParams.set('view', view);
    window.history.replaceState({}, '', url);
    render();
  }

  function loading(rows = 3) {
    return `<div class="mb-3">${'<div class="skeleton-card mb-2" style="height:72px;border-radius:14px;"></div>'.repeat(rows)}</div>`;
  }

  // --------------------------------------------------------------- dashboard
  async function renderDashboard() {
    const el = $('#adminContent');
    el.innerHTML = loading(4);
    const data = await API.adminDashboard();
    State.kpis = data.kpis;

    const kpis = data.kpis;
    const cards = [
      { label: 'Total students', value: kpis.totalStudents, icon: 'fa-user-graduate', color: '#c8102e' },
      { label: 'Total faculty', value: kpis.totalFaculty, icon: 'fa-chalkboard-user', color: '#1d4ed8' },
      { label: 'Subjects', value: kpis.totalSubjects, icon: 'fa-book', color: '#059669' },
      { label: 'Active enrollments', value: kpis.activeEnrollments, icon: 'fa-user-plus', color: '#b45309' }
    ];

    el.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 class="page-title mb-0">Administration</h4>
          <div class="page-subtitle">Institution-wide control: accounts, subjects, enrollments and notices</div>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-primary-saas btn-sm" onclick="AdminUI.openCsv()"><i class="fa-solid fa-file-csv me-1"></i>Bulk import CSV</button>
          <button class="btn btn-ghost btn-sm" onclick="AdminUI.openUser()"><i class="fa-solid fa-user-plus me-1"></i>New account</button>
        </div>
      </div>

      <div class="row g-3 mb-3">
        ${cards.map((c) => `
          <div class="col-6 col-lg-3">
            <div class="card-saas p-3 h-100">
              <div class="d-flex justify-content-between align-items-start">
                <div class="small text-muted fw-semibold">${esc(c.label)}</div>
                <i class="fa-solid ${c.icon}" style="color:${c.color};opacity:0.85;"></i>
              </div>
              <div class="fw-bold mt-2" style="font-size:1.7rem;line-height:1;">${c.value}</div>
            </div>
          </div>`).join('')}
      </div>

      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card-saas">
            <div class="card-header-saas"><div class="fw-bold small">RECENT NOTICES</div>
              <button class="btn btn-ghost btn-sm" onclick="AdminUI.openNotice()"><i class="fa-solid fa-plus me-1"></i>New</button>
            </div>
            <div class="p-0">
              ${(data.recentNotices || []).map((n) => `
                <div class="p-3" style="border-bottom:1px solid var(--border);">
                  <div class="d-flex justify-content-between align-items-start gap-2">
                    <div class="fw-bold small">${esc(n.title)}</div>
                    ${badge(n.priority, n.priority === 'high' ? 'red' : n.priority === 'medium' ? 'amber' : 'neutral')}
                  </div>
                  <div class="small text-muted mt-1">${esc(n.content).slice(0, 140)}</div>
                  <div class="small text-muted mt-1">${esc(n.author)} • ${fmtDate(n.date)}</div>
                </div>`).join('') || '<div class="p-3 small text-muted">No notices yet.</div>'}
            </div>
          </div>
        </div>
        <div class="col-lg-5">
          <div class="card-saas">
            <div class="card-header-saas"><div class="fw-bold small">STUDENTS BY SEMESTER</div></div>
            <div class="p-3">
              ${(data.studentsBySemester || []).map((s) => {
                const max = Math.max(...data.studentsBySemester.map((x) => x.count), 1);
                return `<div class="mb-2">
                  <div class="d-flex justify-content-between small fw-semibold"><span>Semester ${s.semester}</span><span>${s.count}</span></div>
                  <div class="progress mt-1" style="height:8px;"><div class="progress-bar" style="width:${Math.round((s.count / max) * 100)}%;background:linear-gradient(90deg,#c8102e,#9f1239);"></div></div>
                </div>`;
              }).join('') || '<div class="small text-muted">No students yet.</div>'}
            </div>
          </div>
          <div class="card-saas mt-3">
            <div class="card-header-saas"><div class="fw-bold small">SYSTEM</div></div>
            <div class="p-3 small">
              <div class="d-flex justify-content-between py-1"><span class="text-muted">Active accounts</span><strong>${kpis.activeUsers}</strong></div>
              <div class="d-flex justify-content-between py-1"><span class="text-muted">Administrators</span><strong>${kpis.totalAdmins}</strong></div>
              <div class="d-flex justify-content-between py-1"><span class="text-muted">Submissions stored</span><strong>${kpis.totalSubmissions}</strong></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------------- users
  async function renderUsers() {
    const el = $('#adminContent');
    el.innerHTML = loading(3);
    const [students, teachers] = await Promise.all([
      API.adminUsers({ role: 'student', search: State.search || undefined, limit: 200 }),
      API.adminUsers({ role: 'teacher', search: State.search || undefined, limit: 200 })
    ]);
    State.users = [...students.users, ...teachers.users];

    el.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 class="page-title mb-0">Users</h4>
          <div class="page-subtitle">${students.total} students • ${teachers.total} teachers • provisioning via form or CSV</div>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-ghost btn-sm" onclick="AdminUI.openCsv()"><i class="fa-solid fa-file-csv me-1"></i>Bulk import</button>
          <button class="btn btn-primary-saas btn-sm" onclick="AdminUI.openUser()"><i class="fa-solid fa-user-plus me-1"></i>New account</button>
        </div>
      </div>

      <div class="card-saas">
        <div class="table-responsive">
          <table class="table table-saas align-middle mb-0">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Roll / Emp id</th><th>Sem</th><th>Status</th><th class="text-end">Actions</th></tr></thead>
            <tbody>
              ${State.users.map((u) => `
                <tr>
                  <td><div class="d-flex align-items-center gap-2">
                    <div style="width:32px;height:32px;border-radius:50%;background:var(--bg-soft);border:1px solid var(--border);display:grid;place-items:center;font-weight:800;font-size:0.72rem;">${esc(u.avatar)}</div>
                    <span class="fw-semibold small">${esc(u.fullName)}</span></div></td>
                  <td class="small text-muted">${esc(u.email)}</td>
                  <td>${badge(u.role, u.role === 'teacher' ? 'blue' : 'neutral')}</td>
                  <td class="small">${esc(u.rollNumber || u.employeeId || '-')}</td>
                  <td class="small">${u.semester ?? '-'}</td>
                  <td>${u.isActive ? badge('active', 'green') : badge('disabled', 'red')}</td>
                  <td class="text-end">
                    <button class="btn btn-ghost btn-sm ${u.isActive ? 'text-danger' : ''}"
                      onclick="AdminUI.toggleUser(${u.id}, ${u.isActive})">
                      <i class="fa-solid ${u.isActive ? 'fa-user-slash' : 'fa-user-check'}"></i>
                      ${u.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>`).join('') || '<tr><td colspan="7" class="text-center small text-muted py-4">No users found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------- subjects
  async function renderSubjects() {
    const el = $('#adminContent');
    el.innerHTML = loading(3);
    const [subjects, teachers] = await Promise.all([
      API.adminSubjects({ search: State.search || undefined }),
      API.adminUsers({ role: 'teacher', limit: 200 })
    ]);
    State.subjects = subjects;
    State.teachers = teachers.users;

    el.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 class="page-title mb-0">Subjects</h4>
          <div class="page-subtitle">${subjects.length} subjects • assign or reassign faculty inline</div>
        </div>
        <button class="btn btn-primary-saas btn-sm" onclick="AdminUI.openSubject()"><i class="fa-solid fa-plus me-1"></i>Create subject</button>
      </div>

      <div class="card-saas">
        <div class="table-responsive">
          <table class="table table-saas align-middle mb-0">
            <thead><tr><th>Subject</th><th>Code</th><th>Sem</th><th>Credits</th><th>Students</th><th>Faculty</th></tr></thead>
            <tbody>
              ${subjects.map((s) => `
                <tr>
                  <td><div class="fw-bold small">${esc(s.name)}</div><div class="small text-muted">${esc(s.type)}</div></td>
                  <td class="small">${esc(s.code)}</td>
                  <td class="small">${s.semester}</td>
                  <td class="small">${s.credits}</td>
                  <td class="small">${s.studentsCount ?? 0}</td>
                  <td>
                    <select class="form-select form-select-sm form-select-saas" style="min-width:200px;"
                      onchange="AdminUI.assignTeacher(${s.id}, this.value)">
                      <option value="">Unassigned</option>
                      ${State.teachers.map((t) => `<option value="${t.id}" ${t.id === s.teacherId ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
                    </select>
                  </td>
                </tr>`).join('') || '<tr><td colspan="6" class="text-center small text-muted py-4">No subjects yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------- enrollments
  async function renderEnrollments() {
    const el = $('#adminContent');
    el.innerHTML = loading(2);
    const [subjects, students] = await Promise.all([
      API.adminSubjects({}),
      API.adminUsers({ role: 'student', limit: 500 })
    ]);
    State.subjects = subjects;
    State.students = students.users;

    el.innerHTML = `
      <div class="mb-3">
        <h4 class="page-title mb-0">Enrollments</h4>
        <div class="page-subtitle">Enroll a whole semester (or hand-picked students) into a subject - idempotent, safe to re-run</div>
      </div>

      <div class="row g-3">
        <div class="col-lg-5">
          <div class="card-saas p-3">
            <div class="fw-bold small mb-3">BULK ENROL</div>
            <label class="form-label small fw-semibold">Subject</label>
            <select class="form-select form-select-saas mb-2" id="enrollSubject">
              ${subjects.map((s) => `<option value="${s.id}">Sem ${s.semester} • ${esc(s.code)} - ${esc(s.name)}</option>`).join('')}
            </select>
            <label class="form-label small fw-semibold">Semester</label>
            <select class="form-select form-select-saas mb-3" id="enrollSemester">
              ${[1, 2, 3, 4].map((n) => `<option value="${n}">Semester ${n}</option>`).join('')}
            </select>
            <button class="btn btn-primary-saas w-100" onclick="AdminUI.bulkEnroll()">
              <i class="fa-solid fa-user-plus me-1"></i>Enroll semester
            </button>
            <div class="small text-muted mt-2">Students already enrolled are skipped automatically.</div>
          </div>
        </div>
        <div class="col-lg-7">
          <div class="card-saas">
            <div class="card-header-saas"><div class="fw-bold small">STUDENT DIRECTORY</div><span class="small text-muted">${students.total} students</span></div>
            <div class="table-responsive" style="max-height:420px;overflow:auto;">
              <table class="table table-saas align-middle mb-0">
                <thead><tr><th>Roll</th><th>Name</th><th>Sem</th><th>Status</th></tr></thead>
                <tbody>
                  ${students.users.map((s) => `<tr>
                    <td class="small fw-semibold">${esc(s.rollNumber)}</td>
                    <td class="small">${esc(s.fullName)}</td>
                    <td class="small">${s.semester ?? '-'}</td>
                    <td>${s.isActive ? badge('active', 'green') : badge('disabled', 'red')}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>`;
  }

  // ----------------------------------------------------------------- notices
  async function renderNotices() {
    const el = $('#adminContent');
    el.innerHTML = loading(2);
    const notices = await API.adminNotices({ search: State.search || undefined });
    State.notices = notices;

    el.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 class="page-title mb-0">Notices</h4>
          <div class="page-subtitle">${notices.length} published • institution-wide, every active user is notified</div>
        </div>
        <button class="btn btn-primary-saas btn-sm" onclick="AdminUI.openNotice()"><i class="fa-solid fa-plus me-1"></i>Publish notice</button>
      </div>
      <div class="card-saas">
        ${notices.map((n) => `
          <div class="p-3 d-flex justify-content-between gap-3" style="border-bottom:1px solid var(--border);">
            <div>
              <div class="d-flex align-items-center gap-2">
                <span class="fw-bold small">${esc(n.title)}</span>
                ${badge(n.category, 'neutral')}
                ${badge(n.priority, n.priority === 'high' ? 'red' : n.priority === 'medium' ? 'amber' : 'neutral')}
              </div>
              <div class="small text-muted mt-1">${esc(n.content)}</div>
              <div class="small text-muted mt-1">${esc(n.author)} • ${fmtDate(n.date)}</div>
            </div>
            <button class="btn btn-ghost btn-sm text-danger align-self-start" onclick="AdminUI.deleteNotice(${n.id})">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>`).join('') || '<div class="p-4 text-center small text-muted">No notices published yet.</div>'}
      </div>`;
  }

  // ------------------------------------------------------------------ render
  async function render() {
    const el = $('#adminContent');
    try {
      if (State.view === 'users') return await renderUsers();
      if (State.view === 'subjects') return await renderSubjects();
      if (State.view === 'enrollments') return await renderEnrollments();
      if (State.view === 'notices') return await renderNotices();
      return await renderDashboard();
    } catch (err) {
      el.innerHTML = `<div class="card-saas p-4">
        <div class="fw-bold text-danger mb-1"><i class="fa-solid fa-triangle-exclamation me-1"></i>Could not load this view</div>
        <div class="small text-muted">${esc(err.message)}</div>
        <button class="btn btn-ghost btn-sm mt-3" onclick="AdminUI.refresh()">Retry</button>
      </div>`;
      if (err.status === 401 || err.status === 403) {
        setTimeout(() => window.location.replace('../login.html'), 1200);
      }
    }
  }

  // ----------------------------------------------------------------- actions
  const AdminUI = {
    refresh: () => render(),

    openUser: () => openModal('#createUserModal'),

    toggleUser: async (id, isActive) => {
      try {
        await API.adminSetUserStatus(id, !isActive);
        toast(!isActive ? 'Account enabled' : 'Account disabled', 'success');
        await render();
      } catch (err) { toast(err.message, 'error'); }
    },

    assignTeacher: async (subjectId, teacherId) => {
      try {
        const updated = await API.adminAssignTeacher(subjectId, teacherId || null);
        toast(`${updated.code} → ${updated.faculty}`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    },

    openSubject: () => {
      const select = $('#subjectTeacherSelect');
      if (select) {
        select.innerHTML = '<option value="">Unassigned</option>' +
          State.teachers.map((t) => `<option value="${t.id}">${esc(t.fullName)}</option>`).join('');
      }
      openModal('#subjectModal');
    },

    openNotice: () => openModal('#noticeModal'),

    deleteNotice: async (id) => {
      if (!window.confirm('Delete this notice for everyone?')) return;
      try {
        await API.adminDeleteNotice(id);
        toast('Notice deleted', 'success');
        await render();
      } catch (err) { toast(err.message, 'error'); }
    },

    bulkEnroll: async () => {
      const subjectId = Number($('#enrollSubject').value);
      const semester = Number($('#enrollSemester').value);
      if (!subjectId) return toast('Pick a subject first', 'error');
      try {
        const result = await API.adminBulkEnroll({ subjectId, semester });
        toast(`${result.enrolledNow} enrolled, ${result.alreadyEnrolled} already enrolled (total ${result.totalEnrolled})`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    },

    // ---------------------------------------------------------------- CSV UI
    openCsv: () => {
      const roleSelect = $('#csvRole');
      AdminUI.syncCsvTemplate(roleSelect ? roleSelect.value : 'student');
      const result = $('#csvResult');
      if (result) result.innerHTML = '';
      const fileInput = $('#csvFile');
      if (fileInput) fileInput.value = '';
      openModal('#csvModal');
    },

    syncCsvTemplate: (role) => {
      const link = $('#csvTemplateLink');
      const cols = $('#csvColumns');
      const isTeacher = String(role).toLowerCase() === 'teacher';
      if (cols) {
        cols.textContent = isTeacher
          ? 'email, fullName, employeeId, department, designation'
          : 'email, fullName, rollNumber, department, semester, section, batchYear';
      }
      if (link) {
        link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(API.csvTemplate(role));
        link.setAttribute('download', isTeacher ? 'teachers-template.csv' : 'students-template.csv');
      }
    }
  };

  window.AdminUI = AdminUI;

  // -------------------------------------------------------------------- boot
  function bindEvents() {
    $$('.sidebar-nav .nav-link[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setView(btn.dataset.view);
        if (window.innerWidth < 992) {
          const sidebar = $('#sidebar');
          if (sidebar && sidebar.classList.contains('show')) toggleSidebar();
        }
      });
    });

    const toggleSidebar = () => {
      const sidebar = $('#sidebar');
      const overlay = $('#sidebarOverlay');
      if (sidebar) sidebar.classList.toggle('show');
      if (overlay) overlay.classList.toggle('show');
    };
    const mobileToggle = $('#mobileToggle');
    if (mobileToggle) mobileToggle.addEventListener('click', toggleSidebar);
    const overlay = $('#sidebarOverlay');
    if (overlay) overlay.addEventListener('click', toggleSidebar);

    const themeBtn = $('#themeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const root = document.documentElement;
        const dark = root.getAttribute('data-theme') === 'dark';
        root.setAttribute('data-theme', dark ? 'light' : 'dark');
        const icon = $('#themeIcon');
        if (icon) icon.className = dark ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
      });
    }

    const logout = $('#logoutBtn');
    if (logout) {
      logout.addEventListener('click', () => {
        API.logout().catch(() => {}).finally(() => window.location.replace('../index.html'));
      });
    }

    const search = $('#adminSearch');
    if (search) {
      let timer = null;
      search.addEventListener('input', (e) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          State.search = e.target.value.trim();
          if (['users', 'subjects', 'notices'].includes(State.view)) render();
        }, 350);
      });
    }

    const roleSelect = $('#createUserRole');
    if (roleSelect) {
      roleSelect.addEventListener('change', () => {
        const isStudent = roleSelect.value === 'student';
        $$('.student-only').forEach((el) => el.classList.toggle('d-none', !isStudent));
        $$('.teacher-only').forEach((el) => el.classList.toggle('d-none', isStudent));
      });
    }

    const csvRole = $('#csvRole');
    if (csvRole) csvRole.addEventListener('change', () => AdminUI.syncCsvTemplate(csvRole.value));

    const createForm = $('#createUserForm');
    if (createForm) {
      createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(createForm);
        const payload = Object.fromEntries([...fd.entries()].filter(([, v]) => String(v).trim() !== ''));
        const btn = createForm.querySelector('button[type="submit"]');
        const original = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Creating…';
        try {
          const result = await API.adminCreateUser(payload);
          toast(`Account created for ${result.user.email}`, 'success');
          closeModal('#createUserModal');
          createForm.reset();
          await render();
        } catch (err) {
          const detail = err.details && err.details.length ? ` (${err.details.map((d) => d.message).join('; ')})` : '';
          toast(err.message + detail, 'error');
        } finally {
          btn.disabled = false;
          btn.innerHTML = original;
        }
      });
    }

    const csvForm = $('#csvForm');
    if (csvForm) {
      csvForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fileInput = $('#csvFile');
        const file = fileInput && fileInput.files[0];
        if (!file) return toast('Choose a .csv file first', 'error');

        const btn = $('#csvSubmitBtn');
        const original = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Importing…';

        try {
          const result = await API.adminImportCsv(file, $('#csvRole').value);
          const box = $('#csvResult');
          const tone = result.errorCount ? 'amber' : 'green';
          box.innerHTML = `
            <div class="p-3 rounded" style="background:var(--bg-soft);border:1px solid var(--border);">
              <div class="d-flex flex-wrap gap-2 mb-2">
                ${badge(`${result.createdCount} created`, 'green')}
                ${badge(`${result.skippedCount} skipped`, tone)}
                ${badge(`${result.errorCount} errors`, result.errorCount ? 'red' : 'neutral')}
              </div>
              <div class="small text-muted mb-2">Rows read: ${result.totalRows} • default password: <strong>${esc(result.defaultPassword)}</strong></div>
              ${result.created.length ? `<div class="small mb-1"><strong>Created:</strong> ${result.created.map((c) => esc(c.email)).join(', ')}</div>` : ''}
              ${result.skipped.length ? `<div class="small mb-1"><strong>Skipped:</strong> ${result.skipped.map((s) => `row ${s.row} (${esc(s.reason)})`).join(', ')}</div>` : ''}
              ${result.errors.length ? `<div class="small text-danger"><strong>Errors:</strong> ${result.errors.map((s) => `row ${s.row}: ${esc(s.message)}`).join(', ')}</div>` : ''}
            </div>`;
          toast(`${result.createdCount} account(s) imported`, result.errorCount ? 'warning' : 'success');
          if (result.createdCount) await render();
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          btn.disabled = false;
          btn.innerHTML = original;
        }
      });
    }

    const subjectForm = $('#subjectForm');
    if (subjectForm) {
      subjectForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(subjectForm);
        const payload = Object.fromEntries([...fd.entries()].filter(([, v]) => String(v).trim() !== ''));
        try {
          const created = await API.adminCreateSubject(payload);
          toast(`Subject ${created.code} created`, 'success');
          closeModal('#subjectModal');
          subjectForm.reset();
          await render();
        } catch (err) { toast(err.message, 'error'); }
      });
    }

    const noticeForm = $('#noticeForm');
    if (noticeForm) {
      noticeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(noticeForm);
        try {
          await API.adminCreateNotice(Object.fromEntries(fd.entries()));
          toast('Notice published', 'success');
          closeModal('#noticeModal');
          noticeForm.reset();
          await render();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  }

  async function boot() {
    bindEvents();

    const user = API.getCurrentUser();
    if (!user) {
      window.location.replace('../login.html');
      return;
    }
    if (user.role !== 'admin') {
      toast('This portal is for administrators', 'error');
      window.location.replace(user.role === 'teacher' ? '../teacher/dashboard.html' : '../student/dashboard.html');
      return;
    }

    setUser(user);
    const params = new URLSearchParams(window.location.search);
    const initial = params.get('view');
    State.view = ['dashboard', 'users', 'subjects', 'enrollments', 'notices'].includes(initial) ? initial : 'dashboard';
    $$('.sidebar-nav .nav-link').forEach((b) => {
      if (b.dataset.view) b.classList.toggle('active', b.dataset.view === State.view);
    });
    await render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
