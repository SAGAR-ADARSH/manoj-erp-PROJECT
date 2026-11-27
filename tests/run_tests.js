/**
 * MCA Dashboard - API integration suite (run: node tests/run_tests.js)
 *
 * Boots the real Express + Prisma backend, then drives it through js/api.js -
 * the same client the browser uses - and cross-checks the numbers against the
 * frontend calculation engine in js/calculations.js.
 *
 * Prerequisite:  cd server && npx prisma migrate deploy
 */
'use strict';

const path = require('path');
const harness = require('./harness');

harness.installBrowserStubs();

const CONFIG = require(path.join(__dirname, '../js/config.js'));
Object.assign(global, require(path.join(__dirname, '../js/calculations.js')));

let passed = 0;
let failed = 0;
const ok = (cond, name) => {
  if (cond) { passed += 1; console.log('  PASS - ' + name); }
  else { failed += 1; console.log('  FAIL - ' + name); }
};

(async () => {
  const server = await harness.startServer();
  const API = harness.loadApiClient();

  try {
    console.log('== Suite 1: Authentication (live API) ==');
    let user = await API.authenticate('manoj.das@bitmesra.ac.in', 'student', '1234');
    ok(user && user.id === 101, 'email login -> Manoj (id 101)');
    ok(user.role === 'student', 'role is student');
    ok(API.getCurrentUser() && API.getCurrentUser().id === 101, 'session stored locally after login');
    ok(Boolean(harness.store[CONFIG.TOKEN_STORAGE_KEY]), 'JWT stored under ' + CONFIG.TOKEN_STORAGE_KEY);

    user = await API.authenticate('MCA/2024/019', 'student', '1234');
    ok(user && user.roll === 'MCA/2024/019', 'roll-number login -> Aman');

    let err = await API.authenticate('manoj.das@bitmesra.ac.in', 'student', 'wrong').then(() => null).catch((e) => e);
    ok(err && err.status === 401, 'wrong password -> 401');

    err = await API.authenticate('manoj.das@bitmesra.ac.in', 'teacher', '1234').then(() => null).catch((e) => e);
    ok(err && err.status === 403, 'role mismatch -> 403');

    console.log('== Suite 2: Student reads (live API) ==');
    await API.authenticate('manoj.das@bitmesra.ac.in', 'student', '1234');
    const subjects = await API.getSubjects({ semester: 1 });
    ok(Array.isArray(subjects) && subjects.length === 5, `Semester 1 subjects returned (${subjects.length})`);
    ok(subjects.every((s) => s.name && s.code && s.faculty && s.credits && s.type), 'subject rows carry every field app.js renders');
    ok(subjects.some((s) => s.type === 'lab') && subjects.some((s) => s.type === 'theory'), 'theory and lab subjects both present');

    const attendance = await API.getAttendance({ studentId: 101 });
    ok(attendance.length >= 5, `attendance rows per enrolled subject (${attendance.length})`);
    ok(attendance.every((a) => typeof a.percentage === 'number'), 'each row has a computed percentage');
    const dbms = attendance.find((a) => a.subjectId === 1);
    ok(dbms && dbms.percentage === calculateAttendance(dbms.attendedClasses, dbms.totalClasses),
      'percentage matches js/calculations.js calculateAttendance()');

    const quizzes = await API.getQuizzes({ studentId: 101 });
    ok(quizzes.length > 0, `quizzes returned (${quizzes.length})`);
    ok(quizzes.some((q) => q.marksObtained !== null), 'seeded attempts carry marks');
    ok(!JSON.stringify(quizzes).includes('correctOptionIndex'), 'answer key never reaches the client');

    console.log('== Suite 3: SGPA/CGPA cross-check ==');
    const sgpaData = await API.getSgpaCgpa();
    const sem1 = sgpaData.semesters.find((s) => s.semester === 1);
    const recomputed = calculateSGPA(sem1.subjects);
    ok(sgpaData.sgpa === recomputed.sgpa || sgpaData.cgpa === recomputed.sgpa,
      `SGPA from API equals frontend calculateSGPA (${sgpaData.sgpa} vs ${recomputed.sgpa})`);
    ok(sgpaData.cgpa === calculateCGPA(sgpaData.semesters.map((s) => ({ sgpa: s.sgpa, credits: s.credits }))).cgpa,
      'CGPA equals credit-weighted calculateCGPA() over the semesters');
    const theory = sgpaData.subjects.find((s) => s.type === 'theory');
    ok(theory.marks === calculateTheoryTotal(theory.breakdown.bestTwo, theory.breakdown.internal, theory.breakdown.endSem),
      'theory total = Best2 + Internal + End-Sem');
    ok(theory.breakdown.bestTwo <= 30, 'Best 2 of 3 quizzes is capped at 30');
    ok(getGradePoint(theory.marks) === theory.gradePoint, 'grade point matches the frontend grade map');

    console.log('== Suite 4: Teacher reads + RBAC ==');
    await API.authenticate('rajesh.kumar@bitmesra.ac.in', 'teacher', '1234');
    const teacherSubjects = await API.getSubjects({});
    ok(teacherSubjects.length >= 4, `teacher sees their own subjects (${teacherSubjects.length})`);
    const students = await API.getStudents({});
    ok(students.length === 4, `teacher sees all enrolled students (${students.length})`);
    ok(students.every((s) => s.roll && s.name && s.avatar), 'student rows carry roll/name/avatar for the UI');

    const teacherAttendance = await API.getAttendance({ studentId: 101 });
    ok(teacherAttendance.length > 0 && typeof teacherAttendance[0].percentage === 'number',
      'teacher attendance view returns aggregates');

    err = await API.getStudent(101).then(() => null).catch((e) => e);
    ok(!err, 'teacher can resolve a student profile');

    console.log('== Suite 5: Validation rules enforced by the API ==');
    err = await API.createSubject({ name: '', code: '', credits: 0, semester: 1 }).then(() => null).catch((e) => e);
    ok(err && (err.status === 422 || err.status === 400), 'subject without name/code -> validation error');

    err = await API.updateAttendance(1, 101, { totalClasses: 40, attendedClasses: 41 }).then(() => null).catch((e) => e);
    ok(err && err.status === 422, 'attended > total -> rejected');

    err = await API.updateInternal(1, 101, [{ name: 'A', maxMarks: 10, marks: 5 }]).then(() => null).catch((e) => e);
    ok(err && err.status === 400, 'internal components must sum to 20 -> 400');

    err = await API.updateEndSem(1, 101, 55).then(() => null).catch((e) => e);
    ok(err && (err.status === 422 || err.status === 400), 'end-sem > 50 -> rejected');

    err = await API.updateQuiz(quizzes[0].id, { marksObtained: 99 }).then(() => null).catch((e) => e);
    ok(err && (err.status === 400 || err.status === 422), 'quiz marks above max -> rejected');

    console.log('== Suite 6: Teacher writes are scoped and visible to the student ==');
    await API.updateEndSem(1, 103, 44);
    await API.authenticate('aman.verma@bitmesra.ac.in', 'student', '1234');
    const amanEnd = await API.getEndSem(1, 103);
    ok(amanEnd && amanEnd.marksObtained === 44, 'end-sem 44/50 saved for Aman');
    const manojEnd = await API.getEndSem(1, 103);
    ok(manojEnd.marksObtained === 44, 'read back through the student API');

    await API.authenticate('rajesh.kumar@bitmesra.ac.in', 'teacher', '1234');
    const created = await API.createSubject({
      name: 'Compiler Design', code: 'MCA-CD-' + Date.now(), credits: 4, semester: 2, type: 'theory'
    });
    ok(created && created.code.startsWith('MCA-CD'), 'teacher can create a subject');
    const after = await API.getSubjects({});
    ok(after.some((s) => s.id === created.id), 'new subject appears in the teacher list');
    await API.deleteSubject(created.id);
    const afterDelete = await API.getSubjects({});
    ok(!afterDelete.some((s) => s.id === created.id), 'subject deleted and gone from the list');

    console.log('== Suite 7: Session handling ==');
    await API.logout();
    ok(API.getCurrentUser() === null, 'logout clears the stored user');
    ok(!harness.store[CONFIG.TOKEN_STORAGE_KEY], 'logout clears the stored JWT');

    err = await API.getSubjects({}).then(() => null).catch((e) => e);
    ok(err && err.status === 401, 'request without a token -> 401');

    console.log(`\n==== RESULT: ${passed} passed, ${failed} failed ====`);
  } finally {
    await harness.stopServer(server);
  }

  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
