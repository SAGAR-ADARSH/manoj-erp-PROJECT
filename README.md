# MCA Academic Management Dashboard

Full-stack academic ERP for **BIT Mesra — Department of Computer Applications (MCA)**:
a vanilla-JS frontend (HTML5, CSS3, Bootstrap 5, Chart.js) on top of a
**Node.js + Express + Prisma + PostgreSQL** REST API.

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
- Integration tests (31) against a real PostgreSQL database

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
http://localhost:5000/login.html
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

Login accepts an email **or** a roll number / employee id. Change the password with
`PATCH /api/v1/auth/password`.

---

## 🧪 Tests

```bash
# backend: 31 integration tests against a real PostgreSQL database
cd server && npm test

# frontend: both suites boot the real API and drive js/api.js
cd ..
node tests/run_tests.js          # 39 checks: auth, reads, SGPA cross-check, validation, writes
node tests/view_smoke.test.js    # 19 checks: app.js renders live data in a DOM stub
```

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

Every `/student/*` route requires a `STUDENT` token, every `/teacher/*` route a
`TEACHER` token — a student token on a teacher route returns `403`.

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
├── student/            # student portal pages (dashboard is the SPA shell)
├── teacher/            # teacher portal pages
├── css/                # design system + dashboard/student/teacher styles
├── js/
│   ├── config.js       # API base URL, token keys, academic constants
│   ├── api.js          # fetch client: JWT, envelope unwrapping, 401 handling
│   ├── calculations.js # frontend calculation engine (mirrored by the server)
│   ├── app.js          # portal controller / rendering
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
    │   ├── services/       # business logic + DTO mappers
    │   └── utils/          # AppError, response envelope, JWT, calc engine
    ├── tests/api.test.js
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

## 🔐 Security notes

- Passwords are bcrypt-hashed; the API never returns a hash.
- JWTs are signed with `JWT_SECRET` and revoked on logout (hashed in `RevokedToken`).
- Zod validates every body/query/param; unknown fields are stripped.
- Uploads are limited to 10 MB and to PDF/DOC/DOCX/PNG/JPG, stored outside the app bundle and served with `nosniff`.
- Students can only read their own records; teachers can only write to subjects they own.
- Demo passwords (`1234`) exist for the seeded accounts only — change them before any real deployment.

---

## 🗺️ Notes / limitations

- The frontend is still the original vanilla-JS app; only `js/config.js`, `js/api.js` were rewritten and two small fixes applied in `js/app.js` (real file upload, real logout). No HTML or CSS was changed.
- Quizzes are auto-graded; the seeded demo quizzes already have attempts so the UI shows marks. Create a new quiz from the teacher portal to try the attempt flow.
- `docs/ROADMAP_PRODUCTION.md` lists the remaining production work (email, S3 storage, CI, observability).
