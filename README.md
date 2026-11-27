# MCA Academic Management Dashboard

Full-stack academic ERP for **BIT Mesra — Department of Computer Applications (MCA)**:
a vanilla-JS frontend (HTML5, CSS3, Bootstrap 5, Chart.js) with **three portals — Student, Teacher
and Admin** — on top of a **Node.js + Express + Prisma + PostgreSQL** REST API.

```
Browser (HTML/CSS/ES6, Chart.js)
   ↓  fetch()  +  Authorization: Bearer <JWT>
REST API  /api/v1  (Express: routes → Zod validation → controllers → services)
   ↓  Prisma ORM
PostgreSQL 15  (users, subjects, attendance, quizzes, marks, assignments, notices…)
```

---

## ✨ What's implemented

**Evaluation rules (identical in the backend and the frontend `js/calculations.js`)**

- **Theory:** Best 2 of 3 quizzes (15 each → 30) + Internal (20) + End-Sem (50) = 100
- **Lab:** Lab Assignment 20 + EPP 30 + Quiz 1 15 + Quiz 2 15 + Daily Evaluation 20 = 100
- **Attendance:** 75% requirement, monitored only, no marks
- **SGPA:** `Σ(credit × gradePoint) / Σ(credits)` · **CGPA:** credit-weighted across semesters

**Admin portal**

- Institution-wide KPIs (students, faculty, subjects, active enrollments), students-by-semester chart
- User provisioning: create a single student/teacher (transactional user + profile), or **bulk import a CSV**
- Enable/disable accounts (soft delete), with a guard that refuses to disable the last administrator
- Create subjects, assign/reassign faculty inline, enrol a whole semester into a subject (idempotent)
- Publish and delete institution-wide notices (every active user gets a notification)

**Backend**

- Modular layering: `routes/` → `middlewares/validate.js` (Zod) → `controllers/` → `services/` → Prisma
- Standard response envelope on every route:
  - success `{ "success": true, "data": …, "message": "…" }`
  - error `{ "success": false, "error": { "code", "message", "details" } }`
- JWT auth (`jsonwebtoken` + `bcryptjs`), role guards (`STUDENT` / `TEACHER`), token revocation on logout
- Centralised error handling: `AppError`, Zod errors, Prisma `P2002`/`P2003`/`P2025`, Multer errors, JWT errors
- `helmet`, `cors`, `express-rate-limit` (global + tighter on login), `pino` structured logs
- Multer uploads (PDF/DOC/DOCX/PNG/JPG, max 10 MB) served from `/uploads` with `X-Content-Type-Options: nosniff`
- Server-side quiz auto-grading with the answer key **never** leaving the server
- Pluggable storage: `STORAGE_DRIVER=local` (disk) or `s3` (AWS S3 / Cloudflare R2) behind one
  `saveFile` / `deleteFile` interface
- Integration tests (59) against a real PostgreSQL database

---

## 🚀 Quick start

### 1. Start PostgreSQL

```bash
cd server
docker compose up -d db          # PostgreSQL 15 on localhost:5432 (db: mca_erp)
```

No Docker? Point `DATABASE_URL` at any PostgreSQL 13+ instance instead.

### 2. Configure the API

```bash
cd server
cp .env.example .env             # then edit JWT_SECRET
npm install
```

`.env` defaults:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/mca_erp?schema=public"
JWT_SECRET="replace-with-a-long-random-string"
PORT=5000
```

### 3. Create the schema and seed demo data

```bash
npx prisma migrate deploy        # apply migrations (or `npx prisma migrate dev`)
npm run db:seed                  # 4 students, 2 teachers, 8 subjects, 1152 attendance rows…
```

### 4. Run the API

```bash
npm run dev                      # http://localhost:5000/api/v1  (node --watch)
# or
npm start
```

Check it: `curl http://localhost:5000/api/v1/health`

### 5. Open the frontend

The API also serves the frontend, so the simplest option is:

```
http://localhost:5000/login.html          # Student / Teacher tabs + "System Administrator" chip
http://localhost:5000/admin/dashboard.html # Admin portal (after logging in as admin@erp.edu)
```

Or serve the repo root with any static server (`npx serve .` → http://localhost:3000)
— `js/config.js` already points at `http://localhost:5000/api/v1` and CORS is open in dev.

### Demo accounts (password `1234` for all)

| Role | Email | Roll / Employee id |
|------|-------|--------------------|
| Student | manoj.das@bitmesra.ac.in | MCA/2024/017 |
| Student | priya.sharma@bitmesra.ac.in | MCA/2024/018 |
| Student | aman.verma@bitmesra.ac.in | MCA/2024/019 |
| Student | neha.singh@bitmesra.ac.in | MCA/2024/020 |
| Teacher | rajesh.kumar@bitmesra.ac.in | EMP-CA-501 |
| Teacher | anjali.mehta@bitmesra.ac.in | EMP-CA-502 |
| **Admin** | **admin@erp.edu** | — (full provisioning rights) |

Login accepts an email **or** a roll number / employee id. Change the password with
`PATCH /api/v1/auth/password`.

---

## 🧪 Tests

```bash
# backend: 59 integration tests against a real PostgreSQL database
cd server && npm test

# frontend: both suites boot the real API and drive js/api.js
cd ..
node tests/run_tests.js          # 39 checks: auth, reads, SGPA cross-check, validation, writes
node tests/view_smoke.test.js    # 19 checks: app.js renders live data in a DOM stub
```

That is **117 checks** in total: `api.test.js` (student/teacher flows), `admin_and_storage.test.js`
(admin RBAC, CSV import, provisioning, both storage drivers).

All suites need a reachable database (`DATABASE_URL`) that has been migrated;
the harness re-seeds it before each run.

---

## 📡 API overview (`/api/v1`)

| Area | Endpoints |
|------|-----------|
| Health | `GET /health` |
| Auth | `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `PATCH /auth/password` |
| Student | `GET /student/dashboard` · `/subjects` · `/subjects/:id` · `/attendance` · `/assignments` · `POST /assignments/:id/submit` · `/quizzes` · `GET /quizzes/:id` · `POST /quizzes/:id/attempt` · `/exams` · `/sgpa-cgpa` · `/marks` · `/notes` · `/notices` · `/syllabus/:subjectId` · `/progress` · `/notifications` · `PATCH /profile` |
| Teacher | `GET /teacher/dashboard` · `/subjects` (+ `POST`/`PATCH`/`DELETE`) · `/students` · `/attendance` · `POST /attendance/bulk` · `PATCH /attendance/aggregate` · `/assignments` (+ `POST`) · `/assignments/:id/submissions` · `PATCH /submissions/:id/grade` · `/quizzes` (+ `POST`, `PATCH /:id/score`) · `GET`/`POST /marks/internal` · `/marks/exams` · `/marks/lab` · `/notes` (+ `POST`) · `/notices` (+ `POST`) · `/exams` (+ `POST`) · `/syllabus/:subjectId` |
| Admin | `GET /admin/dashboard` · `GET`/`POST `/admin/users` · `PATCH /admin/users/:id/status` · `POST /admin/users/import-csv` · `GET`/`POST /admin/subjects` · `PATCH /admin/subjects/:id/assign` · `POST /admin/enrollments/bulk` · `GET`/`POST /admin/notices` · `DELETE /admin/notices/:id` |

Every `/student/*` route requires a `STUDENT` token, `/teacher/*` a `TEACHER` token and `/admin/*` an
`ADMIN` token — the wrong role gets `403` before any handler runs. Inside the teacher routes there is a
second check: a teacher can only touch subjects where `subject.teacherId` is their own id, so one
faculty member cannot grade or mark attendance for another's class.

### Example

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"manoj.das@bitmesra.ac.in","password":"1234","role":"student"}' \
  | jq -r .data.token)

curl -s http://localhost:5000/api/v1/student/sgpa-cgpa -H "Authorization: Bearer $TOKEN" | jq .data.cgpa
```

---

## 📁 Project structure

```
.
├── index.html, login.html, privacy.html, terms.html
├── student/            # student portal (dashboard.html = SPA shell, rest are redirect wrappers)
├── teacher/            # teacher portal (same pattern)
├── admin/              # admin portal: dashboard.html + users/subjects/enrollments/notices wrappers
├── css/                # design system + dashboard/student/teacher styles
├── js/
│   ├── config.js       # API base URL, token keys, academic constants
│   ├── api.js          # fetch client: JWT, envelope unwrapping, 401 handling
│   ├── calculations.js # frontend calculation engine (mirrored by the server)
│   ├── app.js          # student + teacher controller / rendering
│   ├── admin.js        # admin controller (KPIs, provisioning, CSV import, enrolment, notices)
│   └── charts.js, student.js, teacher.js …
├── tests/              # live-API frontend suites + harness
├── docs/               # project guide, roadmap, viva Q&A
└── server/
    ├── prisma/
    │   ├── schema.prisma   # 20 models: User, StudentProfile, Subject, Attendance…
    │   ├── migrations/
    │   └── seed.js
    ├── src/
    │   ├── app.js, server.js
    │   ├── config/         # env + Prisma client
    │   ├── middlewares/    # auth, validate (Zod), error, upload (Multer), rateLimit
    │   ├── validators/     # Zod schemas
    │   ├── routes/         # auth, student, teacher, health
    │   ├── controllers/    # HTTP layer only
    │   ├── services/       # business logic, DTO mappers, storage.service.js (local | s3)
    │   └── utils/          # AppError, response envelope, JWT, calc engine
    ├── tests/           # api.test.js + admin_and_storage.test.js
    ├── docker-compose.yml
    └── Dockerfile
```

### Data model (highlights)

`User` (role, bcrypt hash) → `StudentProfile` / `TeacherProfile` · `Subject` (teacher FK) ·
`Enrollment` (`@@unique(studentId, subjectId, academicYear)`) · `Attendance`
(`@@unique(studentId, subjectId, date, sessionSlot)`) · `Assignment` → `Submission`
(`@@unique(assignmentId, studentId)`) · `Quiz` → `QuizQuestion` (answer key) → `QuizAttempt`
(`@@unique(quizId, studentId)`) · `InternalMark` / `LabMark` / `ExamResult` ·
`Note`, `Notice`, `Notification`, `Exam`, `SyllabusModule`, `RevokedToken`

---

## 📥 CSV bulk import

Admin portal → **Users → Bulk import CSV**, or:

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"admin@erp.edu","password":"1234","role":"admin"}' | jq -r .data.token)

curl -s -X POST http://localhost:5000/api/v1/admin/users/import-csv \
  -H "Authorization: Bearer $TOKEN" \
  -F "role=student" \
  -F "file=@students.csv"
```

**Students** — required: `email`, `fullName`, `rollNumber`; optional: `department`, `semester`,
`section`, `batchYear`, `phone`, `password`.

```csv
email,fullName,rollNumber,department,semester,section,batchYear
rahul.verma@bitmesra.ac.in,Rahul Verma,MCA/2024/021,Computer Applications,1,A,2024-26
sneha.iyer@bitmesra.ac.in,Sneha Iyer,MCA/2024/022,Computer Applications,1,A,2024-26
```

**Teachers** — required: `email`, `fullName`, `employeeId`; optional: `department`, `designation`.
If `role` is omitted the server detects it from the header (`employeeId` → teachers).

```csv
email,fullName,employeeId,department,designation
anjali.rao@bitmesra.ac.in,Dr. Anjali Rao,EMP-CA-503,Computer Applications,Assistant Professor
```

Header names are matched case-insensitively and accept common aliases (`roll no`, `emp id`, `name`…).
Every imported account gets the default password **1234** unless the row carries a `password` column.
The response reports `createdCount`, `skippedCount` (duplicates, in-file or already in the DB) and
`errors` (row number + reason), so a partially bad file still imports the good rows — in one transaction.
The portal also offers a **Download CSV template** link (`data:text/csv`).

---

## ☁️ Deploying with cloud storage

Set these on Render / Railway / Fly / Vercel-backend (see `server/.env.example` for the annotated list):

| Variable | Purpose |
|---|---|
| `NODE_ENV=production` | disables dev logging, requires a strong secret |
| `DATABASE_URL` | managed PostgreSQL, add `?sslmode=require` |
| `JWT_SECRET` | long random string; rotating it logs everyone out |
| `JWT_EXPIRES_IN` | token lifetime, default `12h` |
| `CORS_ORIGIN` | comma-separated frontend origins (never `*` in production) |
| `STORAGE_DRIVER` | `local` (default) or `s3` |
| `S3_ENDPOINT` | R2: `https://<account-id>.r2.cloudflarestorage.com`; omit for AWS |
| `S3_REGION` | `ap-south-1` for AWS, `auto` for R2 |
| `S3_BUCKET` | bucket name |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | bucket credentials |
| `S3_PUBLIC_BASE_URL` | public bucket URL (r2.dev subdomain or custom domain) |
| `S3_FORCE_PATH_STYLE` | `true` for R2/MinIO |
| `MAX_UPLOAD_BYTES` | upload cap, default 10 MB |

Release command: `npx prisma migrate deploy && node src/server.js` (never `migrate dev` in production).

---

## 🔐 Security notes

- Passwords are bcrypt-hashed; the API never returns a hash.
- JWTs are signed with `JWT_SECRET` and revoked on logout (hashed in `RevokedToken`).
- Zod validates every body/query/param; unknown fields are stripped.
- Uploads are limited to 10 MB and to PDF/DOC/DOCX/PNG/JPG, stored outside the app bundle and served with `nosniff`.
- Students can only read their own records; teachers can only write to subjects they own; admins are the
  only role that can provision accounts, and the last active admin cannot be disabled.
- Uploaded files are sanitised (UUID-prefixed keys, no path traversal) and served with `nosniff`.
- Demo passwords (`1234`) exist for the seeded accounts only — change them before any real deployment.

---

## 🗺️ Notes / limitations

- The student and teacher pages are the original vanilla-JS app: `js/config.js` and `js/api.js` were
  rewritten for the live API, `js/app.js` got three surgical fixes (real file upload, real logout,
  admins redirected to their portal), and `js/admin.js` + `admin/` are new. No student/teacher HTML or
  any CSS was changed — the admin portal reuses `css/style.css` and `css/dashboard.css` as-is.
- Quizzes are auto-graded; the seeded demo quizzes already have attempts so the UI shows marks.
  Create a new quiz from the teacher portal to try the attempt flow.
- The admin portal and the other portals load Bootstrap/Chart.js from CDNs, so an offline machine shows
  the layout without the framework grid. Self-hosting those assets is listed in the roadmap.
- `docs/ROADMAP_PRODUCTION.md` lists the remaining production work (email delivery, audit log, refresh
  tokens, CI, observability).
