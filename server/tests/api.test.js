/**
 * API integration tests - run against a real PostgreSQL database.
 *
 *   npm test
 *
 * The suite re-applies migrations and re-seeds the database in `before()`,
 * so it is safe to run repeatedly. Point DATABASE_URL at a throwaway database.
 */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-integration-suite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');

const app = createApp();

const STUDENT = { identifier: 'manoj.das@bitmesra.ac.in', password: '1234', role: 'student' };
const STUDENT_2 = { identifier: 'aman.verma@bitmesra.ac.in', password: '1234', role: 'student' };
const TEACHER = { identifier: 'rajesh.kumar@bitmesra.ac.in', password: '1234', role: 'teacher' };
const TEACHER_2 = { identifier: 'anjali.mehta@bitmesra.ac.in', password: '1234', role: 'teacher' };

const tokens = {};

const login = async (credentials) => {
  const res = await request(app).post('/api/v1/auth/login').send(credentials);
  assert.equal(res.status, 200, `login failed: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const auth = (token) => ({ Authorization: `Bearer ${token}` });

before(async () => {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: serverRoot,
    stdio: 'ignore',
    env: process.env,
  });
  execFileSync('node', ['prisma/seed.js'], {
    cwd: serverRoot,
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'development' },
  });

  tokens.student = await login(STUDENT);
  tokens.student2 = await login(STUDENT_2);
  tokens.teacher = await login(TEACHER);
  tokens.teacher2 = await login(TEACHER_2);
});

after(async () => {
  await prisma.$disconnect();
});

describe('Health', () => {
  test('GET /health reports the database as up', async () => {
    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.database, 'up');
  });
});

describe('Auth', () => {
  test('login returns a token and the student profile', async () => {
    const res = await request(app).post('/api/v1/auth/login').send(STUDENT);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.role, 'student');
    assert.equal(res.body.data.user.roll, 'MCA/2024/017');
  });

  test('login works with a roll number instead of an email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'MCA/2024/018', password: '1234', role: 'student' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.email, 'priya.sharma@bitmesra.ac.in');
  });

  test('wrong password returns 401 in the standard error envelope', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: STUDENT.identifier, password: 'wrong-password', role: 'student' });
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  });

  test('logging in with the wrong role tab is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: STUDENT.identifier, password: '1234', role: 'teacher' });
    assert.equal(res.status, 403);
  });

  test('GET /auth/me needs a token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    assert.equal(res.status, 401);

    const ok = await request(app).get('/api/v1/auth/me').set(auth(tokens.student));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.email, STUDENT.identifier);
  });

  test('logout revokes the token', async () => {
    const token = await login(STUDENT_2);
    const out = await request(app).post('/api/v1/auth/logout').set(auth(token));
    assert.equal(out.status, 200);

    const after = await request(app).get('/api/v1/auth/me').set(auth(token));
    assert.equal(after.status, 401);
    assert.match(after.body.error.message, /revoked/i);
  });

  test('validation errors use the 422 envelope with field details', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ identifier: 'x' });
    assert.equal(res.status, 422);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
  });
});

describe('RBAC', () => {
  test('a STUDENT token cannot reach /teacher/* (403)', async () => {
    const res = await request(app).get('/api/v1/teacher/dashboard').set(auth(tokens.student));
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });

  test('a TEACHER token cannot reach /student/* (403)', async () => {
    const res = await request(app).get('/api/v1/student/dashboard').set(auth(tokens.teacher));
    assert.equal(res.status, 403);
  });

  test('a teacher cannot mark attendance for a subject they do not own (403)', async () => {
    const res = await request(app)
      .post('/api/v1/teacher/attendance/bulk')
      .set(auth(tokens.teacher2))
      .send({
        subjectId: 1, // taught by teacher 501
        date: '2025-02-01',
        records: [{ studentId: 101, status: 'PRESENT' }],
      });
    assert.equal(res.status, 403);
  });
});

describe('Student dashboard & attendance', () => {
  test('dashboard returns KPIs and notices', async () => {
    const res = await request(app).get('/api/v1/student/dashboard').set(auth(tokens.student));
    assert.equal(res.status, 200);
    const { kpis } = res.body.data;
    assert.ok(kpis.overallAttendance > 0 && kpis.overallAttendance <= 100);
    assert.ok(typeof kpis.cgpa === 'number');
    assert.ok(Array.isArray(res.body.data.notices));
  });

  test('bulk attendance marking updates the student percentage exactly', async () => {
    const subjectId = 1;

    const beforeRes = await request(app)
      .get(`/api/v1/student/attendance?subjectId=${subjectId}`)
      .set(auth(tokens.student));
    const before = beforeRes.body.data[0];
    assert.ok(before, 'seeded attendance should exist for subject 1');

    const dates = ['2025-03-01', '2025-03-02', '2025-03-03', '2025-03-04'];
    const statuses = ['PRESENT', 'PRESENT', 'PRESENT', 'ABSENT'];

    for (let i = 0; i < dates.length; i += 1) {
      const res = await request(app)
        .post('/api/v1/teacher/attendance/bulk')
        .set(auth(tokens.teacher))
        .send({
          subjectId,
          date: dates[i],
          sessionSlot: 1,
          records: [{ studentId: 101, status: statuses[i] }],
        });
      assert.equal(res.status, 201, JSON.stringify(res.body));
    }

    const afterRes = await request(app)
      .get(`/api/v1/student/attendance?subjectId=${subjectId}`)
      .set(auth(tokens.student));
    const after = afterRes.body.data[0];

    assert.equal(after.totalClasses, before.totalClasses + 4);
    assert.equal(after.attendedClasses, before.attendedClasses + 3);
    const expected = Math.round((after.attendedClasses / after.totalClasses) * 100 * 100) / 100;
    assert.equal(after.percentage, expected);
  });

  test('re-posting the same attendance sheet does not duplicate rows', async () => {
    const payload = {
      subjectId: 1,
      date: '2025-03-10',
      sessionSlot: 1,
      records: [{ studentId: 101, status: 'PRESENT' }],
    };
    const first = await request(app).post('/api/v1/teacher/attendance/bulk').set(auth(tokens.teacher)).send(payload);
    assert.equal(first.status, 201);

    const countAfterFirst = await prisma.attendance.count({
      where: { subjectId: 1, date: new Date('2025-03-10'), sessionSlot: 1 },
    });

    const second = await request(app)
      .post('/api/v1/teacher/attendance/bulk')
      .set(auth(tokens.teacher))
      .send({ ...payload, records: [{ studentId: 101, status: 'ABSENT' }] });
    assert.equal(second.status, 201);

    const countAfterSecond = await prisma.attendance.count({
      where: { subjectId: 1, date: new Date('2025-03-10'), sessionSlot: 1 },
    });
    assert.equal(countAfterFirst, countAfterSecond);

    const student = await prisma.studentProfile.findUnique({ where: { userId: 101 } });
    const row = await prisma.attendance.findUnique({
      where: {
        studentId_subjectId_date_sessionSlot: {
          studentId: student.id,
          subjectId: 1,
          date: new Date('2025-03-10'),
          sessionSlot: 1,
        },
      },
    });
    assert.equal(row.status, 'ABSENT');
  });

  test('attendance rejects an unknown student id', async () => {
    const res = await request(app)
      .post('/api/v1/teacher/attendance/bulk')
      .set(auth(tokens.teacher))
      .send({ subjectId: 1, date: '2025-03-20', records: [{ studentId: 99999, status: 'PRESENT' }] });
    assert.equal(res.status, 400);
  });
});

describe('SGPA / CGPA', () => {
  test('matches an independent computation from raw marks', async () => {
    const [sgpaRes, marksRes, subjectsRes] = await Promise.all([
      request(app).get('/api/v1/student/sgpa-cgpa').set(auth(tokens.student)),
      request(app).get('/api/v1/student/marks').set(auth(tokens.student)),
      request(app).get('/api/v1/student/subjects').set(auth(tokens.student)),
    ]);

    assert.equal(sgpaRes.status, 200);
    const api = sgpaRes.body.data;
    const { quizzes, internals, endsems, labs } = marksRes.body.data;
    const subjects = subjectsRes.body.data;

    const GRADE_MAP = [
      { min: 90, max: 100, point: 10 },
      { min: 80, max: 89, point: 9 },
      { min: 70, max: 79, point: 8 },
      { min: 60, max: 69, point: 7 },
      { min: 50, max: 59, point: 6 },
      { min: 40, max: 49, point: 5 },
      { min: 0, max: 39, point: 0 },
    ];
    const gradePoint = (m) => GRADE_MAP.find((g) => m >= g.min && m <= g.max)?.point ?? 0;

    let totalCredits = 0;
    let totalPoints = 0;
    const perSemester = new Map();

    for (const subject of subjects) {
      let marks;
      if (subject.type === 'lab') {
        const lab = labs.find((l) => l.subjectId === subject.id);
        marks = lab ? lab.components.reduce((s, c) => s + c.marks, 0) : 0;
      } else {
        const subjectQuizzes = quizzes
          .filter((q) => q.subjectId === subject.id && q.marksObtained !== null)
          .map((q) => q.marksObtained)
          .sort((a, b) => b - a)
          .slice(0, 2);
        const best2 = subjectQuizzes.reduce((s, m) => s + m, 0);
        const internal = internals.find((i) => i.subjectId === subject.id)?.obtained ?? 0;
        const endSem = endsems.find((e) => e.subjectId === subject.id)?.marksObtained ?? 0;
        marks = best2 + internal + endSem;
      }

      const gp = gradePoint(marks);
      totalCredits += subject.credits;
      totalPoints += subject.credits * gp;

      const bucket = perSemester.get(subject.semester) ?? { credits: 0, points: 0 };
      bucket.credits += subject.credits;
      bucket.points += subject.credits * gp;
      perSemester.set(subject.semester, bucket);
    }

    const expectedSgpa = Math.round((totalPoints / totalCredits) * 100) / 100;
    assert.equal(api.cgpa, expectedSgpa, 'CGPA must equal the credit-weighted average');
    assert.equal(api.totalCredits, totalCredits);

    // Every semester SGPA the API returns must equal credits x gradePoint / credits.
    for (const sem of api.semesters) {
      const bucket = perSemester.get(sem.semester);
      assert.equal(sem.sgpa, Math.round((bucket.points / bucket.credits) * 100) / 100);
      assert.equal(sem.credits, bucket.credits);
    }

    // Theory subjects must add up to best2 + internal + end-sem out of 100.
    const theory = api.subjects.find((s) => s.type === 'theory');
    assert.ok(theory.breakdown.bestTwo <= 30);
    assert.equal(
      theory.marks,
      theory.breakdown.bestTwo + theory.breakdown.internal + theory.breakdown.endSem,
    );
  });
});

describe('Assignments, uploads and grading', () => {
  let submissionId;

  test('a student uploads a PDF submission', async () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

    const res = await request(app)
      .post('/api/v1/student/assignments/6/submit')
      .set(auth(tokens.student))
      .field('remarks', 'Submitted for grading flow test')
      .attach('file', pdf, 'graph-theory-answers.pdf');

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.fileName, 'graph-theory-answers.pdf');
    assert.match(res.body.data.fileUrl, /^\/uploads\/submissions\//);
    submissionId = res.body.data.id;
  });

  test('an unsupported file type is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/student/assignments/6/submit')
      .set(auth(tokens.student))
      .attach('file', Buffer.from('echo hi'), 'script.sh');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'UNSUPPORTED_FILE_TYPE');
  });

  test('the owning teacher sees the submission and grades it', async () => {
    const list = await request(app)
      .get('/api/v1/teacher/assignments/6/submissions')
      .set(auth(tokens.teacher2));
    assert.equal(list.status, 200);
    assert.ok(list.body.data.some((s) => s.id === submissionId));

    const graded = await request(app)
      .patch(`/api/v1/teacher/submissions/${submissionId}/grade`)
      .set(auth(tokens.teacher2))
      .send({ marksObtained: 8, feedback: 'Good work, neat proofs.' });

    assert.equal(graded.status, 200);
    assert.equal(graded.body.data.marks, 8);
    assert.equal(graded.body.data.status, 'graded');
    assert.equal(graded.body.data.feedback, 'Good work, neat proofs.');
  });

  test('marks above the assignment maximum are rejected', async () => {
    const res = await request(app)
      .patch(`/api/v1/teacher/submissions/${submissionId}/grade`)
      .set(auth(tokens.teacher2))
      .send({ marksObtained: 999 });
    assert.equal(res.status, 400);
  });

  test('a teacher from another subject cannot grade this submission (403)', async () => {
    const res = await request(app)
      .patch(`/api/v1/teacher/submissions/${submissionId}/grade`)
      .set(auth(tokens.teacher))
      .send({ marksObtained: 5 });
    assert.equal(res.status, 403);
  });

  test('the student sees the graded marks on their assignment list', async () => {
    const res = await request(app).get('/api/v1/student/assignments').set(auth(tokens.student));
    const assignment = res.body.data.find((a) => a.id === 6);
    assert.equal(assignment.mySubmission.marks, 8);
    assert.equal(assignment.status, 'graded');
  });
});

describe('Quiz auto-grading', () => {
  let quizId;

  test('a teacher creates a quiz with an answer key', async () => {
    const res = await request(app)
      .post('/api/v1/teacher/quizzes')
      .set(auth(tokens.teacher))
      .send({
        subjectId: 1,
        title: 'Auto-grading integration quiz',
        description: 'Created by the test suite',
        durationMinutes: 10,
        questions: [
          { question: 'Q1?', options: ['a', 'b', 'c'], correctOptionIndex: 0, marks: 5 },
          { question: 'Q2?', options: ['a', 'b', 'c'], correctOptionIndex: 1, marks: 5 },
          { question: 'Q3?', options: ['a', 'b', 'c'], correctOptionIndex: 2, marks: 5 },
        ],
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    quizId = res.body.data.id;
  });

  test('the answer key is never sent to the student', async () => {
    const paper = await request(app).get(`/api/v1/student/quizzes/${quizId}`).set(auth(tokens.student));
    assert.equal(paper.status, 200);
    assert.equal(paper.body.data.questions.length, 3);
    assert.ok(!JSON.stringify(paper.body).includes('correctOptionIndex'));

    const list = await request(app).get('/api/v1/student/quizzes').set(auth(tokens.student));
    assert.equal(list.status, 200);
    assert.ok(!JSON.stringify(list.body).includes('correctOptionIndex'));
    assert.ok(!JSON.stringify(list.body).includes('correctOption'));
  });

  test('attempting the quiz auto-grades server-side', async () => {
    const paper = await request(app).get(`/api/v1/student/quizzes/${quizId}`).set(auth(tokens.student));
    const [q1, q2, q3] = paper.body.data.questions;

    const res = await request(app)
      .post(`/api/v1/student/quizzes/${quizId}/attempt`)
      .set(auth(tokens.student))
      .send({
        answers: [
          { questionId: q1.id, selectedOptionIndex: 0 }, // correct
          { questionId: q2.id, selectedOptionIndex: 1 }, // correct
          { questionId: q3.id, selectedOptionIndex: 0 }, // wrong
        ],
      });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.score, 10);
    assert.equal(res.body.data.maxScore, 15);
    assert.equal(res.body.data.breakdown.filter((b) => b.correct).length, 2);
  });

  test('a second attempt is rejected', async () => {
    const res = await request(app)
      .post(`/api/v1/student/quizzes/${quizId}/attempt`)
      .set(auth(tokens.student))
      .send({ answers: [{ questionId: 1, selectedOptionIndex: 0 }] });
    assert.equal(res.status, 409);
  });

  test('the score shows up in the student quiz list', async () => {
    const res = await request(app).get('/api/v1/student/quizzes').set(auth(tokens.student));
    const quiz = res.body.data.find((q) => q.id === quizId);
    assert.equal(quiz.marksObtained, 10);
    assert.equal(quiz.attempted, true);
  });
});

describe('Internal marks rules', () => {
  test('internal components must total exactly 20', async () => {
    const bad = await request(app)
      .post('/api/v1/teacher/marks/internal')
      .set(auth(tokens.teacher))
      .send({
        studentId: 101,
        subjectId: 1,
        semester: 1,
        components: [{ name: 'Assignment', maxMarks: 5, marks: 4 }],
      });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error.message, /must equal 20/);
  });

  test('a valid 20-mark breakdown is stored', async () => {
    const res = await request(app)
      .post('/api/v1/teacher/marks/internal')
      .set(auth(tokens.teacher))
      .send({
        studentId: 101,
        subjectId: 1,
        semester: 1,
        components: [
          { name: 'Assignment', maxMarks: 5, marks: 5 },
          { name: 'Presentation', maxMarks: 5, marks: 4 },
          { name: 'Class Test', maxMarks: 10, marks: 9 },
        ],
      });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.obtained, 18);
  });
});

describe('Error envelope', () => {
  test('unknown routes return 404 in the standard envelope', async () => {
    const res = await request(app).get('/api/v1/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  test('unknown subject ids return 404', async () => {
    const res = await request(app).get('/api/v1/student/subjects/9999').set(auth(tokens.student));
    assert.equal(res.status, 404);
  });
});
