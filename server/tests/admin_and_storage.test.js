/**
 * Admin portal + storage abstraction tests.
 *
 *   npm test
 *
 * Covers: admin RBAC, provisioning (single + CSV bulk), subject assignment,
 * idempotent enrolment, notices, and both storage drivers (local disk and a
 * mocked S3 client).
 */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-admin-suite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');
const { env } = await import('../src/config/env.js');
const storage = await import('../src/services/storage.service.js');

const app = createApp();

const ADMIN = { identifier: 'admin@erp.edu', password: '1234', role: 'admin' };
const STUDENT = { identifier: 'manoj.das@bitmesra.ac.in', password: '1234', role: 'student' };
const TEACHER = { identifier: 'rajesh.kumar@bitmesra.ac.in', password: '1234', role: 'teacher' };

const tokens = {};
const auth = (token) => ({ Authorization: `Bearer ${token}` });

const login = async (credentials) => {
  const res = await request(app).post('/api/v1/auth/login').send(credentials);
  assert.equal(res.status, 200, `login failed: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

before(async () => {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { cwd: serverRoot, stdio: 'ignore', env: process.env });
  execFileSync('node', ['prisma/seed.js'], {
    cwd: serverRoot,
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'development' },
  });

  tokens.admin = await login(ADMIN);
  tokens.student = await login(STUDENT);
  tokens.teacher = await login(TEACHER);
});

after(async () => {
  await prisma.$disconnect();
});

describe('Admin auth & RBAC', () => {
  test('admin logs in and is identified as an admin', async () => {
    const res = await request(app).post('/api/v1/auth/login').send(ADMIN);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, 'admin');
    assert.equal(res.body.data.user.name, 'System Administrator');
  });

  test('a STUDENT token gets 403 on every /admin/* route', async () => {
    const routes = [
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/subjects'],
      ['get', '/api/v1/admin/notices'],
    ];
    for (const [method, url] of routes) {
      const res = await request(app)[method](url).set(auth(tokens.student));
      assert.equal(res.status, 403, `${url} should reject a student`);
      assert.equal(res.body.error.code, 'FORBIDDEN');
    }

    const post = await request(app)
      .post('/api/v1/admin/users')
      .set(auth(tokens.student))
      .send({ role: 'teacher', email: 'x@y.com', fullName: 'X Y', employeeId: 'EMP-X' });
    assert.equal(post.status, 403);
  });

  test('a TEACHER token gets 403 on /admin/*', async () => {
    const res = await request(app).get('/api/v1/admin/users').set(auth(tokens.teacher));
    assert.equal(res.status, 403);
  });

  test('no token at all gets 401', async () => {
    const res = await request(app).get('/api/v1/admin/dashboard');
    assert.equal(res.status, 401);
  });
});

describe('Admin dashboard', () => {
  test('returns institution-wide KPIs', async () => {
    const res = await request(app).get('/api/v1/admin/dashboard').set(auth(tokens.admin));
    assert.equal(res.status, 200);
    const { kpis } = res.body.data;
    assert.ok(kpis.totalStudents >= 4, 'students counted');
    assert.ok(kpis.totalFaculty >= 2, 'faculty counted');
    assert.ok(kpis.totalSubjects >= 8, 'subjects counted');
    assert.ok(kpis.activeEnrollments >= 20, 'enrolments counted');
    assert.equal(kpis.totalAdmins, 1);
    assert.ok(Array.isArray(res.body.data.recentNotices));
  });

  test('users are filterable by role and search', async () => {
    const students = await request(app).get('/api/v1/admin/users?role=student').set(auth(tokens.admin));
    assert.equal(students.status, 200);
    assert.ok(students.body.data.users.every((u) => u.role === 'student'));

    const search = await request(app).get('/api/v1/admin/users?search=manoj').set(auth(tokens.admin));
    assert.equal(search.status, 200);
    assert.ok(search.body.data.users.some((u) => u.email === 'manoj.das@bitmesra.ac.in'));
  });
});

describe('Provisioning: create user, subject, assign teacher', () => {
  let teacherId;
  let subjectId;
  const stamp = Date.now();

  test('admin creates a teacher account with a profile', async () => {
    const res = await request(app)
      .post('/api/v1/admin/users')
      .set(auth(tokens.admin))
      .send({
        role: 'teacher',
        email: `prof.rao.${stamp}@bitmesra.ac.in`,
        fullName: 'Dr. Anjali Rao',
        employeeId: `EMP-CA-${stamp}`,
        department: 'Computer Applications',
        designation: 'Assistant Professor',
      });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.user.role, 'teacher');
    assert.equal(res.body.data.user.employeeId, `EMP-CA-${stamp}`);
    teacherId = res.body.data.user.id;

    const profile = await prisma.teacherProfile.findUnique({ where: { userId: teacherId } });
    assert.ok(profile, 'TeacherProfile row created in the same transaction');
  });

  test('the new teacher can log in with the default password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: `prof.rao.${stamp}@bitmesra.ac.in`, password: '1234', role: 'teacher' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.employeeId, `EMP-CA-${stamp}`);
  });

  test('duplicate email is rejected with 409', async () => {
    const res = await request(app)
      .post('/api/v1/admin/users')
      .set(auth(tokens.admin))
      .send({
        role: 'teacher',
        email: `prof.rao.${stamp}@bitmesra.ac.in`,
        fullName: 'Dr. Duplicate',
        employeeId: `EMP-DUP-${stamp}`,
      });
    assert.equal(res.status, 409);
  });

  test('student creation requires a roll number', async () => {
    const res = await request(app)
      .post('/api/v1/admin/users')
      .set(auth(tokens.admin))
      .send({ role: 'student', email: `noll.${stamp}@bitmesra.ac.in`, fullName: 'No Roll' });
    assert.equal(res.status, 422);
  });

  test('admin creates a subject', async () => {
    const res = await request(app)
      .post('/api/v1/admin/subjects')
      .set(auth(tokens.admin))
      .send({ code: `MCA-ADM-${stamp}`, name: 'Admin Provisioned Subject', credits: 4, semester: 1 });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.code, `MCA-ADM-${stamp}`);
    assert.equal(res.body.data.faculty, 'Not assigned');
    subjectId = res.body.data.id;
  });

  test('admin assigns the new teacher to that subject', async () => {
    const res = await request(app)
      .patch(`/api/v1/admin/subjects/${subjectId}/assign`)
      .set(auth(tokens.admin))
      .send({ teacherId });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.teacherId, teacherId);
    assert.equal(res.body.data.faculty, 'Dr. Anjali Rao');
  });

  test('assigning a student id as teacher is rejected', async () => {
    const res = await request(app)
      .patch(`/api/v1/admin/subjects/${subjectId}/assign`)
      .set(auth(tokens.admin))
      .send({ teacherId: 101 });
    assert.equal(res.status, 400);
  });

  test('bulk enrolment is idempotent', async () => {
    const first = await request(app)
      .post('/api/v1/admin/enrollments/bulk')
      .set(auth(tokens.admin))
      .send({ subjectId, semester: 1 });

    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.ok(first.body.data.enrolledNow > 0);
    const totalAfterFirst = first.body.data.totalEnrolled;

    const second = await request(app)
      .post('/api/v1/admin/enrollments/bulk')
      .set(auth(tokens.admin))
      .send({ subjectId, semester: 1 });

    assert.equal(second.status, 201);
    assert.equal(second.body.data.enrolledNow, 0, 'nothing new on the second run');
    assert.equal(second.body.data.totalEnrolled, totalAfterFirst);
    assert.equal(second.body.data.alreadyEnrolled, second.body.data.matchedStudents);
  });
});

describe('CSV bulk import', () => {
  const stamp = Date.now();

  test('imports valid student rows, skips duplicates and reports bad rows', async () => {
    const csv = [
      'email,fullName,rollNumber,department,semester,section,batchYear',
      `csv.one.${stamp}@bitmesra.ac.in,CSV One,MCA/2024/${stamp}1,Computer Applications,1,A,2024-26`,
      `csv.two.${stamp}@bitmesra.ac.in,CSV Two,MCA/2024/${stamp}2,Computer Applications,1,B,2024-26`,
      `csv.one.${stamp}@bitmesra.ac.in,CSV Duplicate,MCA/2024/${stamp}3,Computer Applications,1,A,2024-26`,
      'not-an-email,Bad Email,MCA/2024/9999,Computer Applications,1,A,2024-26',
      'manoj.das@bitmesra.ac.in,Existing Student,MCA/2024/017,Computer Applications,1,A,2024-26',
    ].join('\n');

    const res = await request(app)
      .post('/api/v1/admin/users/import-csv')
      .set(auth(tokens.admin))
      .field('role', 'student')
      .attach('file', Buffer.from(csv), 'students.csv');

    assert.equal(res.status, 201, JSON.stringify(res.body));
    const data = res.body.data;
    assert.equal(data.totalRows, 5);
    assert.equal(data.createdCount, 2, 'two fresh rows imported');
    assert.equal(data.skippedCount, 2, 'in-file duplicate + already-existing email skipped');
    assert.equal(data.errorCount, 1, 'invalid email reported');
    assert.equal(data.errors[0].row, 5);
    assert.ok(data.skipped.some((s) => s.reason === 'already exists'));
  });

  test('an imported student can log in with the default password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: `csv.one.${stamp}@bitmesra.ac.in`, password: '1234', role: 'student' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.roll, `MCA/2024/${stamp}1`);
  });

  test('teacher CSV import uses the employeeId column', async () => {
    const csv = [
      'email,fullName,employeeId,department,designation',
      `csv.teacher.${stamp}@bitmesra.ac.in,Prof. CSV Teacher,EMP-CSV-${stamp},Computer Applications,Visiting Faculty`,
    ].join('\n');

    const res = await request(app)
      .post('/api/v1/admin/users/import-csv')
      .set(auth(tokens.admin))
      .attach('file', Buffer.from(csv), 'teachers.csv');

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.role, 'TEACHER', 'role auto-detected from the employeeId header');
    assert.equal(res.body.data.createdCount, 1);

    const user = await prisma.user.findUnique({
      where: { email: `csv.teacher.${stamp}@bitmesra.ac.in` },
      include: { teacherProfile: true },
    });
    assert.equal(user.role, 'TEACHER');
    assert.equal(user.teacherProfile.employeeId, `EMP-CSV-${stamp}`);
    assert.equal(user.teacherProfile.designation, 'Visiting Faculty');
  });

  test('a missing file is rejected', async () => {
    const res = await request(app).post('/api/v1/admin/users/import-csv').set(auth(tokens.admin)).field('role', 'student');
    assert.equal(res.status, 400);
  });

  test('a non-CSV file is rejected by the upload filter', async () => {
    const res = await request(app)
      .post('/api/v1/admin/users/import-csv')
      .set(auth(tokens.admin))
      .attach('file', Buffer.from('{"not":"csv"}'), 'data.json');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'UNSUPPORTED_FILE_TYPE');
  });
});

describe('Account status toggling', () => {
  test('admin can disable and re-enable an account', async () => {
    const disable = await request(app)
      .patch('/api/v1/admin/users/103/status')
      .set(auth(tokens.admin))
      .send({ isActive: false });
    assert.equal(disable.status, 200);
    assert.equal(disable.body.data.isActive, false);

    const blocked = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'aman.verma@bitmesra.ac.in', password: '1234', role: 'student' });
    assert.equal(blocked.status, 403, 'a disabled account cannot log in');

    const enable = await request(app)
      .patch('/api/v1/admin/users/103/status')
      .set(auth(tokens.admin))
      .send({ isActive: true });
    assert.equal(enable.status, 200);
    assert.equal(enable.body.data.isActive, true);
  });

  test('the last administrator cannot be disabled', async () => {
    const res = await request(app)
      .patch('/api/v1/admin/users/1/status')
      .set(auth(tokens.admin))
      .send({ isActive: false });
    assert.equal(res.status, 400);
  });
});

describe('Notices', () => {
  test('admin publishes an institution-wide notice and deletes it', async () => {
    const created = await request(app)
      .post('/api/v1/admin/notices')
      .set(auth(tokens.admin))
      .send({
        title: 'Admin suite notice',
        content: 'Published by the admin integration test.',
        category: 'Exam',
        priority: 'high',
      });

    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.author, 'System Administrator');

    const studentSees = await request(app).get('/api/v1/student/notices').set(auth(tokens.student));
    assert.equal(studentSees.status, 200);
    assert.ok(studentSees.body.data.some((n) => n.id === created.body.data.id), 'students see the notice');

    const notifications = await request(app).get('/api/v1/student/notifications').set(auth(tokens.student));
    assert.ok(notifications.body.data.some((n) => n.title === 'Admin suite notice'), 'notification fanned out');

    const removed = await request(app)
      .delete(`/api/v1/admin/notices/${created.body.data.id}`)
      .set(auth(tokens.admin));
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.deleted, true);
  });
});

describe('Storage abstraction', () => {
  const originalDriver = env.storageDriver;
  const uploadsRoot = path.resolve(serverRoot, env.uploadDir);

  after(() => {
    env.storageDriver = originalDriver;
    storage.__setS3Client(null);
  });

  test('local driver writes the file and returns a /uploads URL', async () => {
    env.storageDriver = 'local';
    const file = {
      originalname: 'Unit 1 Notes.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 local storage test'),
    };

    const saved = await storage.saveFile(file, 'notes');
    assert.equal(saved.provider, 'local');
    assert.match(saved.url, /^\/uploads\/notes\//);
    assert.match(saved.key, /^notes\//);
    assert.ok(saved.key.endsWith('.pdf'));

    const onDisk = await fs.readFile(path.join(uploadsRoot, saved.key));
    assert.equal(onDisk.toString(), '%PDF-1.4 local storage test');

    const deleted = await storage.deleteFile(saved.url);
    assert.equal(deleted.deleted, true);
    await assert.rejects(() => fs.readFile(path.join(uploadsRoot, saved.key)));
  });

  test('local driver sanitises dangerous file names', async () => {
    env.storageDriver = 'local';
    const saved = await storage.saveFile(
      { originalname: '../../etc/passwd.png', mimetype: 'image/png', buffer: Buffer.from('x') },
      'avatars',
    );
    assert.ok(saved.key.startsWith('avatars/'), 'no path traversal in the key');
    assert.ok(!saved.key.includes('..'));
    await storage.deleteFile(saved.url);
  });

  test('deleting a missing local file is safe', async () => {
    const result = await storage.deleteFile('/uploads/notes/does-not-exist.pdf');
    assert.equal(result.deleted, false);
    assert.equal(result.reason, 'not-found');
  });

  test('s3 driver uploads through the client and returns the public URL', async () => {
    env.storageDriver = 's3';
    env.s3.bucket = 'test-bucket';
    env.s3.region = 'ap-south-1';
    env.s3.accessKeyId = 'test-key';
    env.s3.secretAccessKey = 'test-secret';
    env.s3.publicBaseUrl = 'https://cdn.example.com';
    env.s3.endpoint = '';

    const calls = [];
    storage.__setS3Client({ send: async (command) => { calls.push(command); return {}; } });

    const saved = await storage.saveFile(
      { originalname: 'assignment brief.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('docx-bytes') },
      'assignments',
    );

    assert.equal(saved.provider, 's3');
    assert.equal(saved.url, `https://cdn.example.com/${saved.key}`);
    assert.match(saved.key, /^assignments\//);
    assert.ok(saved.key.endsWith('.docx'));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].constructor.name, 'PutObjectCommand');
    assert.equal(calls[0].input.Bucket, 'test-bucket');
    assert.equal(calls[0].input.Key, saved.key);
    assert.equal(calls[0].input.Body.toString(), 'docx-bytes');
    assert.equal(calls[0].input.ContentType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    const removed = await storage.deleteFile(saved.url);
    assert.equal(removed.deleted, true);
    assert.equal(removed.provider, 's3');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].constructor.name, 'DeleteObjectCommand');
    assert.equal(calls[1].input.Key, saved.key);
  });

  test('s3 driver without credentials fails loudly', async () => {
    env.storageDriver = 's3';
    env.s3.bucket = '';
    env.s3.accessKeyId = '';
    storage.__setS3Client(null);

    await assert.rejects(
      () => storage.saveFile({ originalname: 'x.pdf', mimetype: 'application/pdf', buffer: Buffer.from('x') }, 'notes'),
      (err) => err.code === 'STORAGE_NOT_CONFIGURED',
    );

    env.storageDriver = 'local';
  });

  test('an uploaded assignment submission is stored through the abstraction', async () => {
    env.storageDriver = 'local';
    const pdf = Buffer.from('%PDF-1.4 abstraction check');

    const res = await request(app)
      .post('/api/v1/student/assignments/2/submit')
      .set(auth(tokens.student))
      .attach('file', pdf, 'abstraction-check.pdf');

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.data.fileUrl, /^\/uploads\/submissions\/[0-9a-f-]+-abstraction-check\.pdf$/);

    const relative = res.body.data.fileUrl.replace('/uploads/', '');
    const onDisk = await fs.readFile(path.join(uploadsRoot, relative));
    assert.equal(onDisk.toString(), pdf.toString());
  });
});
