# MCA Academic Management Dashboard — Complete Project Guide
### (BIT Mesra • Every technology, command & concept used — for Viva & Presentation)

> **Project at a glance (real counts, scanned from code — 21 Sept 2025):**
> | Item | Value |
> |---|---|
> | Total code | **4,512 lines** across 46 files |
> | HTML pages | **24** (1 landing + 1 login + 13 student + 10 teacher… incl. redirect stubs) |
> | JS modules | **17** (biggest: `app.js` 1,540 lines, `api.js` 504) |
> | CSS files | **5** (`style.css` 432 lines = design system) |
> | Chart types | **4** — bar, line, radar, doughnut (5 chart renderers) |
> | Font Awesome icons | **57 distinct icons** used |
> | Distinct CSS properties used | **117** |
> | Roles | Student · Teacher · **Admin** |
> | Backend / Database | **Node.js + Express 4 + Prisma + PostgreSQL 15** (see §2, §3.1) |

---

## 1. What the project is (1-para definition for viva)

A **full-stack, role-based academic ERP** for the MCA department at BIT Mesra. Three portals
(**Student**, **Teacher**, **Admin**) run on a **vanilla-JS SPA frontend**, which talks over HTTPS to a
**Node.js + Express REST API** (`/api/v1`) that persists everything in **PostgreSQL through Prisma ORM**.
It implements real university evaluation rules (**Best 2 of 3 quizzes → 30, Internal → 20, End-Sem → 50,
Theory total 100**; Lab = configurable 100; attendance tracked for the 75% requirement but **adds no marks**;
credit-weighted **SGPA/CGPA**), enforced identically in the browser and on the server.

**Why it looks like a real product:** JWT login with revocation, three portals, server-side quiz auto-grading,
CSV bulk provisioning, S3/R2-or-disk file storage, dark mode, responsive down to 360px, toasts, skeleton
loaders, empty/error states, and 117 automated tests across the stack.

---

## 2. Complete technology stack (exactly what is used)

**Frontend**

| # | Technology | Where / How |
|---|---|---|
| 1 | **HTML5** | 29 pages: semantic tags, forms, data-attributes, `<meta http-equiv="refresh">` redirect wrappers |
| 2 | **CSS3** | 5 files: custom properties (`--primary`, `[data-theme=dark]`), flexbox, grid, media queries, animations |
| 3 | **JavaScript (ES6+)** | 19 modules: async/await, fetch, modules-as-IIFE, template literals, optional chaining, FormData |
| 4 | **Bootstrap 5.3.3** | via CDN — grid, modals, dropdowns, badges, form controls |
| 5 | **Chart.js 4.4.3** | `js/charts.js` — bar, line, radar, doughnut |
| 6 | **Font Awesome 6.5.2 / Google Fonts** | icons + Inter / Plus Jakarta Sans |
| 7 | **localStorage** | only 2 keys: `mca_current_user` (session user) + `mca_auth_token` (JWT) |

**Backend (`/server`)**

| # | Technology | Where / How |
|---|---|---|
| 8 | **Node.js 20 (ESM)** | `"type": "module"`, `node --watch` in dev |
| 9 | **Express 4** | routes → middlewares → controllers → services |
| 10 | **PostgreSQL 15** | the only source of truth; `docker-compose.yml` for local dev |
| 11 | **Prisma ORM 5** | 20 models, migrations, `$transaction`, typed client |
| 12 | **Zod** | every body / query / param validated before it reaches a service |
| 13 | **jsonwebtoken + bcryptjs** | stateless JWT (12 h) + bcrypt password hashes (10 rounds) |
| 14 | **Multer** | memory storage → storage abstraction; 10 MB cap; PDF/DOC/DOCX/PNG/JPG |
| 15 | **AWS SDK v3 (`@aws-sdk/client-s3`)** | S3 / Cloudflare R2 driver for uploads |
| 16 | **csv-parse** | bulk user provisioning from CSV |
| 17 | **helmet, cors, express-rate-limit, pino** | headers, CORS policy, throttling, structured logs |
| 18 | **node:test + supertest** | 59 integration tests against a real PostgreSQL |

---

## 3. Folder structure (as built)

```
/
├── index.html · login.html · privacy.html · terms.html
├── student/          # student portal (dashboard.html is the SPA shell + 12 redirect wrappers)
├── teacher/          # teacher portal (same pattern)
├── admin/            # admin portal: dashboard.html + users/subjects/enrollments/notices wrappers
├── css/              # style.css (design system) · dashboard.css · student.css · teacher.css · responsive.css
├── js/
│   ├── config.js     # API_BASE_URL, token storage keys, academic constants
│   ├── api.js        # fetch client: JWT header, envelope unwrap, FormData, 401 redirect
│   ├── calculations.js  # pure calculation engine (mirrored on the server)
│   ├── app.js        # student + teacher controller/rendering
│   ├── admin.js      # admin controller (KPIs, provisioning, CSV import, enrolment, notices)
│   └── charts.js · student.js · teacher.js · …  # small helpers
├── tests/            # live-API frontend suites + harness (boots the real server)
├── docs/             # this guide, viva Q&A, roadmap, brand rules
└── server/
    ├── prisma/       # schema.prisma · migrations/ · seed.js
    ├── src/
    │   ├── app.js · server.js
    │   ├── config/       # env.js (typed env) · prisma.js (single client)
    │   ├── middlewares/  # auth · validate (Zod) · error · upload (Multer) · rateLimit
    │   ├── validators/   # Zod schemas (schemas.js, admin.schemas.js)
    │   ├── routes/       # auth · student · teacher · admin · health
    │   ├── controllers/  # HTTP layer only (no business logic)
    │   ├── services/     # business logic + dto.js + storage.service.js
    │   └── utils/        # AppError · response envelope · jwt · calc (server copy of the rules)
    ├── tests/        # api.test.js · admin_and_storage.test.js
    ├── docker-compose.yml · Dockerfile · .env.example
```

### 3.1 Architecture (3 tiers)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  TIER 1 · PRESENTATION  (browser, static files)                              │
│                                                                              │
│  student/dashboard.html   teacher/dashboard.html   admin/dashboard.html      │
│          │                        │                        │                 │
│      js/app.js                js/app.js                js/admin.js           │
│          └────────────┬───────────┴────────────┬───────────┘                 │
│                  js/calculations.js        js/charts.js                      │
│                       │                                                      │
│                  js/api.js  ── fetch() + "Authorization: Bearer <JWT>"       │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │  HTTPS · JSON / multipart
┌───────────────────────────────────▼──────────────────────────────────────────┐
│  TIER 2 · APPLICATION  (Node.js 20 · Express 4 · ESM)                        │
│                                                                              │
│  helmet → cors → json/urlencoded → pino-http → rate-limit                    │
│      │                                                                       │
│      ├── /api/v1/auth      login · logout(revoke) · me · password            │
│      ├── /api/v1/student   dashboard · subjects · attendance · assignments   │
│      │                     quizzes · exams · sgpa-cgpa · notes · notices     │
│      ├── /api/v1/teacher   subjects · students · attendance/bulk · grading   │
│      │                     marks · quizzes · notes · notices · syllabus      │
│      ├── /api/v1/admin     dashboard · users · import-csv · subjects         │
│      │                     enrollments/bulk · notices                        │
│      └── /api/v1/health    SELECT 1 round-trip                               │
│                                                                              │
│  route → validate(Zod) → authenticateToken → authorizeRole → controller      │
│        → service (business rules, Prisma) → dto.js → {success,data,message}  │
│                                                                              │
│  storage.service.js  ──► STORAGE_DRIVER=local → /uploads                     │
│                      └─► STORAGE_DRIVER=s3    → AWS S3 / Cloudflare R2       │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │  Prisma Client (connection pool)
┌───────────────────────────────────▼──────────────────────────────────────────┐
│  TIER 3 · DATA  (PostgreSQL 15)                                              │
│                                                                              │
│  User ─┬─ StudentProfile ─┬─ Enrollment ── Subject ── TeacherProfile(User)   │
│        │                  ├─ Attendance (unique student+subject+date+slot)   │
│        │                  ├─ Submission ── Assignment                        │
│        │                  ├─ QuizAttempt ── Quiz ── QuizQuestion (answer key)│
│        │                  ├─ InternalMark · LabMark · ExamResult             │
│        │                  └─ Note · Notice · Notification · Exam             │
│        └─ TeacherProfile                                                     │
│  RevokedToken (logout blacklist)                                             │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. HTML — every command/element actually used in this project

### 4.1 Document skeleton (all pages)
| Code | Meaning |
|---|---|
| `<!DOCTYPE html>` | Declares HTML5 document type (standards mode) |
| `<html lang="en">` | Root element + language attribute (accessibility/SEO) |
| `<head>` … `</head>` | Metadata container |
| `<meta charset="UTF-8">` | Unicode encoding so `•`, `₹` etc render |
| `<meta name="viewport" content="width=device-width, initial-scale=1.0">` | **THE responsive key** — tells mobile browsers to use device width (without it, no responsive design works) |
| `<title>` | Tab title |
| `<link rel="stylesheet" href="…">` | Attach Bootstrap CDN CSS + own CSS files |
| `<script src="…" [defer]>` | Load JS libraries/controllers |

### 4.2 Semantic HTML5 layout tags used
`<header>` (topbar) • `<nav>` (sidebar navigation, landing nav) • `<aside>` (sidebar panel) • `<main>` role via `.main-wrap` div • `<section>` (landing hero/features) • `<footer>` (page footers)
> Viva line: *"Semantic tags improve accessibility and SEO and describe meaning to browsers, unlike generic `<div>`."*

### 4.3 Content & text tags
- `<h1>`–`<h6>` (heading hierarchy: h1 landing hero, h4 page titles, h6 modal titles)
- `<p>`, `<span>` (inline styling targets), `<strong>` (semantic bold = important), `<em>` (italic emphasis), `<b>`, `<code>` (API paths shown in banners)

### 4.4 Form controls & attributes (Add Subject, Create Assignment, Submit, Grade, Attendance, Login)
| Element / attribute | Used for |
|---|---|
| `<form id="addSubjectForm">` | Groups inputs; fires `submit` event (we `preventDefault()`) |
| `<label>` | Accessible name for input (click label → focuses input) |
| `<input type="text">` | Name, code, title fields |
| `<input type="number" min="1" max="10">` | Credits, marks — **native browser validation** |
| `<input type="password">` | Login password field |
| `<input type="date">` | Assignment deadline (native date picker) |
| `<input type="file" accept=".pdf,.doc,.docx,.zip">` | Submission upload (name/size read client-side) |
| `<input type="hidden">` | Carries IDs (e.g. `#attSubjectId`) into modal forms |
| `<select>` / `<option value>` | Semester, subject type, student switcher, login picker |
| `<textarea rows="2">` | Description, feedback |
| `required` | HTML5 mandatory-field validation |
| `value`, `placeholder`, `autocomplete="off"`, `title`, `accept`, `min/max/step` | UX + constraints |
| `<button type="submit">` vs `type="button"` | Submit vs action buttons |
| **`FormData` API (JS)** | Reads all named fields of a form in one object — `new FormData(e.target)` |

### 4.5 Data attributes & ARIA
- `data-view="teacher-attendance"` — **our SPA router** reads `event.target.dataset.view`
- `data-bs-toggle="modal|collapse|dropdown"`, `data-bs-target="#id"` — Bootstrap declarative components
- `data-theme="dark"` on `<html>` — CSS dark-mode switch
- `data-cat="Exam"` — notice filter chips
- `aria-expanded="false"` on dropdown toggle — accessibility state

### 4.6 Table tags — generated dynamically by JS templates
`<table>` `<thead>` `<tbody>` `<tr>` `<th>` `<td>` — attendance grids, subjects list, submissions queue, SGPA breakdown (wrapped in `.table-responsive` for mobile horizontal scroll).

### 4.7 Other
- `<canvas id="…">` — Chart.js drawing surface (6 canvases)
- `<ul>/<li>` — syllabus topic lists, tab lists
- `<a href>` + `<a href="#" onclick>` — navigation & pseudo-buttons
- `<i class="fa-solid fa-x">` — Font Awesome icon element
- `<br>`, `<div class="container">` etc.

---

## 5. CSS — every concept/command actually used

### 5.1 Core architecture of our CSS (style.css = design system)
```css
:root {                       /* Custom properties (CSS VARIABLES) — theme in one place */
  --primary: #c8102e;         /* crimson (final theme) */
  --bg: #faf9f9; --card:#fff; --border:#e2e8f0; --radius:18px;
  --shadow: 0 1px 3px …;      /* 3-level shadow system: sm / regular / lg */
}
[data-theme="dark"] { --bg:#020617; --card:#0f172a; … }  /* attribute-selector theme swap */
```
- **188 usages of `var(--…)`** → change one line, whole app re-themes (we actually did: blue→crimson in minutes)
- **Specificity & `!important`** used only 10× to override Bootstrap defaults (`.btn-primary`, `.text-primary`)
- `@import url(…)` — Google Fonts import inside CSS

### 5.2 Box model & sizing
`box-sizing: border-box` (universal `*` rule), `max-width`, `min-height:100vh`, `height:100%`, units: **`rem`** (typography — respects user font size), `px` (borders), `%`, `vw/vh`, `fr`.

### 5.3 Layout systems
| Concept | Where |
|---|---|
| **Flexbox** — `display:flex`, `justify-content`, `align-items`, `gap`, `flex:1`, `flex-wrap`, `flex-direction` | topbar, cards, toolbars, button rows (16 rules) |
| **CSS Grid** — `display:grid`, `place-items:center`, `grid-template-columns: repeat(auto-fit,minmax(140px,1fr))` | logo/avatar centering, internal-marks grid, notices stack (`d-grid`) |
| **Positioning** — `relative/absolute/fixed/sticky` | sticky sidebar-brand & topbar (`position:sticky;top:0`), fixed sidebar + overlay, absolute search button, relative popper parents |
| `z-index` layering | sidebar 1040 > overlay 1035 > toasts 1080 |

### 5.4 Visual polish (all present in our CSS)
- `linear-gradient` (×12), `radial-gradient` (stat-card glow), **`conic-gradient`** (attendance % ring & CGPA gauge — no SVG needed!)
- `box-shadow` (×23) multi-layer elevation; `--shadow-primary` tinted glow for primary buttons
- `border-radius: 999px` pill shapes; `overflow:hidden` cards
- `backdrop-filter: blur(12px) saturate(1.2)` — **frosted-glass topbar**
- `transition: all .15s` + **`cubic-bezier(.32,.72,0,1)`** easing for premium feel
- `@keyframes shimmer` (skeleton loaders) + `fadeIn` animation, `animation: … infinite linear`
- `transform: translateY(-2px)` hover-lift; `translateX(-100%)` off-canvas sidebar
- `::before` / `::after` **pseudo-elements** — hero decorative circle, stat-card glow, sidebar active marker, page-title accent bar
- `:hover` (×15), `:focus` rings with `color-mix()` tint, **`:focus-visible`** keyboard-only outlines, `::selection` red highlight
- `color-mix(in srgb, …)` — modern color blending (mixing card+bg)
- `calc(100vw - 16px)`, fluid type `clamp(1.6rem,3vw,2rem)`, text truncation `-webkit-line-clamp:2` (card descriptions)
- Scrollbar styling: `::-webkit-scrollbar` + `scrollbar-width:thin`; `scroll-behavior:smooth`
- `text-transform:uppercase; letter-spacing:.1em` micro-labels; `line-height` rhythm
- `overflow-x:hidden` on body + `@media (hover:none)` touch rules (no hover-lift on phones, 40px tap targets)

### 5.5 Responsive design (this is a **responsive website** — mobile-first-friendly, verify with F12 device toolbar)
Our custom breakpoints + Bootstrap's grid:
```css
@media (max-width: 1199.98px) { /* charts shrink, search compact, arrow button hidden */ }
@media (max-width: 991.98px)  { /* sidebar off-canvas + burger, content padding, tabs scrollable */ }
@media (max-width: 767.98px)  { /* topbar 58px, stat cards compact, tables small, full-width buttons */ }
@media (max-width: 479.98px)  { /* toast full-width, micro-typography, spacing reduction */ }
```
Bootstrap grid used: `col-6 col-md-6 col-lg-5 col-xl-3/4`, `row g-2/g-3` (gutters) — meaning cards render **2-per-row on mobile, 3-4 on desktop** automatically.
Other responsive tools: `max-width: 86vw` sidebar, `.table-responsive` horizontal scroll, media queries for print-safety, viewport meta.

### 5.6 Theme system (dark mode)
Toggle swaps `data-theme` attribute on `<html>` → variable overrides apply. Kept **in-memory only (not persisted)** — deliberate spec-compliance (no storage for UI prefs) and a viva talking-point.

---

## 6. JavaScript ES6+ — every feature actually used (with real counts)

### 6.1 Language features
| Feature | Count | Example from our code |
|---|---|---|
| `const` / `let` declarations | 400 / 34 | block-scoped, `const` for immutable refs |
| **Arrow functions** | **335** | `const $ = s => document.querySelector(s)` |
| **Template literals** | 334 | whole UI built: `` el.innerHTML = `<div>${esc(s.name)}</div>` `` |
| `async` / `await` | 33 / 62 | every loader: `const subjects = await API.getSubjects(…)` |
| `Promise` / `Promise.all` | 37 / **17** | parallel data fetch per view: `Promise.all([getSubjects, getAttendance, getQuizzes…])` |
| Object/array **destructuring** | many | `const [subjects, students] = await Promise.all([...])` |
| **Spread `...`** | heavy | `{ ...submission, assignmentId: a.id }`, `[...rows].sort(...)`, DTO merging in `services/dto.js` |
| **Optional chaining `?.`** | 16 | `internal?.components || []` |
| Nullish-default via `||` | everywhere | `e.message \|\| 'Network error'` |
| Ternaries | everywhere | status pill colors: `status==='checked' ? '#dcfce7' : …` |
| `try / catch / finally` | 48+ | all loaders have error UI + **Retry button** |
| **IIFE + closures (module pattern)** | 1 | entire `app.js` wrapped: `(function(){ … const State = {…} })()` — nothing leaks to global scope except explicit `window.setView` etc |
| Array methods | map **79**, filter **60**, find **54**, reduce 9, forEach 30, join 54, push 22, slice, sort | `semSubjects.map(s => …)`, `attendance.filter(a=>a.studentId===id)` |
| String methods | toLowerCase 21, includes 10, split 8, trim 10 | search matching |
| `JSON.parse/stringify` | 4+ | reading the stored session, cloning API payloads |
| `Math` | 44 | percentages, rounding, random demo-variation |
| `Date`, `toLocaleDateString('en-IN')` | 8 / 2 | `15 Sept 2024` Indian format |
| `new Set` | 1 | `submittedIds` — O(1) lookup for pending-assignment calc |
| `Object.assign` | 2 | DB record updates |
| `FormData` | 7 | reading modal forms **and** multipart uploads (`file` field) |
| `localStorage API` | 6 | 2 keys only: `mca_auth_token` (JWT) + `mca_current_user` |
| `setTimeout` | 11 | simulated latency, chart-after-paint, toast auto-hide |

### 6.2 DOM & events
- Selection: `querySelector/querySelectorAll` (14+), by `#id`, `.class`, `[data-cat]`
- Manipulation: `innerHTML` templating, `createElement`, `appendChild/prepend`, `classList.toggle/add/remove`
- **Event listeners:** `click` (sidebar router, burger, theme), `submit` (5 forms), `keydown` (Enter=search), `change` (student switchers, inputs), `DOMContentLoaded` boot
- `e.preventDefault()` everywhere (forms don't navigate)
- View **router**: `setView(name)` toggles `.d-none` on `data-view` sections + active nav state — a **client-side SPA pattern without a framework**

### 6.3 API layer pattern (the heart — explain this confidently)

```
UI (app.js / admin.js)  →  API object (api.js)  →  request()  →  fetch()  →  Express  →  Prisma  →  PostgreSQL
```

One helper does all the plumbing:

```js
async function request(path, { method = 'GET', body, query, form } = {}) {
  const headers = { Accept: 'application/json' };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;   // JWT
  const config = { method, headers };
  if (form) config.body = form;                                     // browser sets the boundary
  else if (body) { headers['Content-Type'] = 'application/json'; config.body = JSON.stringify(body); }

  const res = await fetch(`${BASE_URL}${path}${buildQuery(query)}`, config);
  const payload = await res.json().catch(() => null);

  if (res.status === 401) { clearSession(); redirectToLogin(); throw apiError(401, payload); }
  if (!res.ok || payload?.success === false) throw apiError(res.status, payload);

  return payload.data;        // unwrap { success, data, message }
}
```

Why it matters (say this): **one place** adds the token, **one place** unwraps the envelope, **one place**
turns `{success:false,error:{code,message,details}}` into a JS `Error` with `.status`, and **one place**
handles an expired session. Every screen keeps calling the same method names it always did
(`API.getSubjects()`, `API.getAttendance()`), so the backend could be swapped without touching the UI.

### 6.4 Endpoints exposed by `js/api.js`

**Student:** `getDashboard, getSubjects, getSubject, getAttendance, getAssignments, createSubmission, getQuizzes, getExams, getSgpaCgpa, getMarks, getNotes, getNotices, getSyllabus, getProgress, getNotifications, updateProfile`
**Teacher:** `getStudents, createSubject, updateSubject, deleteSubject, getAttendance, updateAttendance, markAttendance, getQuizzes, updateQuiz, getInternals, updateInternal, getEndSems, updateEndSem, getLabMarks, updateLabMarks, getAssignments, createAssignment, getSubmissions, gradeSubmission`
**Admin:** `adminDashboard, adminUsers, adminCreateUser, adminSetUserStatus, adminImportCsv, adminSubjects, adminCreateSubject, adminAssignTeacher, adminBulkEnroll, adminNotices, adminCreateNotice, adminDeleteNotice, csvTemplate`
**Auth:** `authenticate(identifier, role, password)` → `POST /auth/login`, `logout()` → `POST /auth/logout` (revokes the JWT), `getCurrentUser()` (local session), `me()`, `changePassword()`

### 6.5 Validation rules (client + "server" both — examiner loves this)
| Rule | Where enforced |
|---|---|
| Subject name+code required, `credits > 0` | UI (`handleAddSubject`) **and** API (`createSubject` throws 400) |
| Quiz marks 0–15 | input `max=15` + `updateQuiz` reject |
| Internal components **sum must = 20** | live total badge + `updateInternal` reject + Save disabled |
| End-sem 0–50 | `updateEndSem` reject |
| `attended ≤ totalClasses` | UI + `updateAttendance` reject |
| Attended > 0 total classes guard, `isFinite` guards | NaN-safety in attendance math |

### 6.6 Security conscious practice (say this in viva!)
Every piece of data rendered into HTML passes through **`esc()` — an HTML-escaping function** (`& < > " '` → entities) plus `escAttr()` for attributes → **XSS protection**, now that data really does come from a server and from other users' input (names, notices, remarks). The client also never decides authorisation: it hides UI it should not show, but the server re-checks the JWT and the role on every request.

---

## 7. Business rules implemented (`calculations.js` — pure functions, 100% testable)

| Rule | Function | Formula |
|---|---|---|
| Best 2 of 3 quizzes | `calculateBestTwoQuizzes(q)` | sort marks desc → top 2 counted, 3rd **excluded** (not averaged); out of 30 |
| Theory total | `calculateTheoryTotal(b,i,e)` | `min(100, best2 + internal + endsem)` |
| Internal | `calculateInternalTotal / Max` + `validateInternalTotal` | Σ marks, Σ max, must equal 20 |
| Lab | `calculateLabTotal(comps)` | default 20+30+15+15+20=100, configurable |
| Attendance % | `calculateAttendance(a,t)` | `a/t×100` rounded 2dp |
| Overall attendance | `calculateOverallAttendance(recs)` | Σattended/Σtotal (weighted, not mean of %) |
| Eligibility | `getAttendanceStatus(p)` | ≥75 → "Eligible" else "Shortage" |
| Grade point | `getGradePoint(m)` | 90-100:10 … <40:0 from `CONFIG.GRADE_POINT_MAP` |
| **SGPA** | `calculateSGPA(perfs)` | `Σ(credit×GP) / Σcredits` ÷ to 2dp |
| **CGPA** | `calculateCGPA(sems)` | Σ(all credits×GP)/Σ(all credits) — **credit-weighted, NOT average of SGPAs** |

**Worked example to tell the class:** DBMS quiz 12, 10, 15? → Best2 = 12+14=26/30 (say Quiz1 12, Quiz3 14 counted, Quiz2 10 excluded) + Internal 17 + End-sem 42 → **85/100** → grade band 80–89 → **9 points** → contributes `4×9` to SGPA.

**Quiz is OFFLINE by requirement**: tests are conducted in classroom; the site only **displays** marks entered by the teacher (banner everywhere + teacher-only 0–15 entry). No "take quiz online" flow — that was an explicit correction from client (me).

---

## 8. Login, sessions & persistence (how it really works)

- `login.html`: role tabs (student / teacher) + an **Administrator** demo chip; identifier = email **or**
  roll number **or** employee id; password checked against the bcrypt hash in PostgreSQL.
- **Login** → `POST /api/v1/auth/login` → server returns `{ token, user }`. The browser stores the JWT in
  `localStorage['mca_auth_token']` and the user object in `localStorage['mca_current_user']`.
- **Every request** carries `Authorization: Bearer <token>`; `authenticateToken` verifies the signature,
  checks expiry, and looks the token hash up in `RevokedToken` so a logged-out token cannot be replayed.
- **Portal guard**: each page sets `window.ROLE`; if the stored user's role does not match the portal the
  page shows a banner with a link to the correct one, and an `ADMIN` session is redirected to
  `/admin/dashboard.html`.
- **Persistence**: everything lives in PostgreSQL — teacher edits, submissions, attendance, marks. Two
  different laptops hitting the same API see the same data (the old localStorage mock is gone).
- **Data model**: 4 students, 2 teachers, 1 admin, 8 subjects, 736 attendance sessions, 22 quizzes with
  answer keys, internal/lab/end-sem marks, 6 assignments + submissions, notes, notices and notifications.

---

## 9. UX features list (things to SHOW during presentation)

1. Skeleton loaders (shimmer) while `await`ing the REST API → loading states
2. Empty state + Error state + **Retry** button on every view
3. Toast notifications (success/error, auto-dismiss 3.8s, manual close)
4. Bootstrap modals: Add Subject, Create Assignment, Submit file, Grade, Attendance
5. Live search (Enter) across subjects/assignments/notes/notices with result counts
6. Notification dropdown with unread badge count from API
7. Dark mode toggle (moon icon)
8. Semester tabs (Sem 1–4) re-load all views
9. Teacher: student switcher (topbar + per-view) — attendance/quiz/internal editing for **any** student
10. Below-75% red flags, progress bars, conic-gradient gauges
11. Best-2 visualized: "Counted / Excluded" badges on each quiz
12. Fully responsive + burger sidebar + swipe tables on mobile
13. One-click demo login chips (judges/teacher can try instantly)

---

## 10. Performance & engineering practices (bonus points)

- **CDN hosting** of libraries (jsDelivr/cdnjs) → cached, minified (`bootstrap.min.css`)
- Only 5 JS files loaded per page; app logic in **one IIFE** (no global pollution)
- **Parallel fetches** via `Promise.all` (dashboard loads 11 endpoints at once, not sequentially)
- Deep-clone responses so UI can't mutate DB (data-integrity, like a real API boundary)
- Pure calculation functions separated from UI ⇒ unit-testable (27-assertion suite in `tests/run_tests.js` passes, incl. simulated page-reload persistence test)
- `color-mix`/CSS vars re-theme in seconds (proven: re-colored whole app blue→crimson in one pass)
- Graceful degradation: if CDN offline, custom CSS still holds layout; error states catch API failures
- `defer`-style boot via `DOMContentLoaded` check in app.js

---

## 11. Honest limitations & future scope (say it before examiner does)

| Limitation | Future work |
|---|---|
| Single section / single department (MCA, CA dept) | multi-department tenancy (`departmentId` on every scoped table) |
| No refresh-token rotation (12 h JWT + logout blacklist) | short-lived access token + refresh token in an httpOnly cookie |
| Uploads default to local disk in dev | set `STORAGE_DRIVER=s3` for R2/S3 (already implemented, tested with a mocked client) |
| No email/SMS delivery — notifications are in-app rows | transactional email (SES/SendGrid) + cron digests |
| Demo passwords (`1234`) on seeded accounts | force password change on first login |
| No audit log of admin actions | append-only `AuditLog` table + admin activity screen |
| Frontend still needs the Bootstrap/Chart.js CDNs | self-host the assets for an air-gapped viva |

---
