/**
 * Database seed - produces the same demo world the frontend used to fake:
 * 4 students, 2 teachers, 8 subjects, three quizzes per subject, internal
 * marks, lab marks, end-sem marks, assignments + submissions, notes, notices,
 * a syllabus and enough attendance sessions for every chart to render.
 *
 * Demo credentials (all accounts): password "1234"
 *   manoj.das@bitmesra.ac.in      MCA/2024/017   (student)
 *   priya.sharma@bitmesra.ac.in   MCA/2024/018   (student)
 *   aman.verma@bitmesra.ac.in     MCA/2024/019   (student)
 *   neha.singh@bitmesra.ac.in     MCA/2024/020   (student)
 *   rajesh.kumar@bitmesra.ac.in   EMP-CA-501     (teacher)
 *   anjali.mehta@bitmesra.ac.in   EMP-CA-502     (teacher)
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  calculateBestTwoQuizzes,
  calculateLabTotal,
  calculateTheoryTotal,
  getGradeLabel,
  getGradePoint,
} from '../src/utils/calc.js';

const prisma = new PrismaClient();

const DEMO_PASSWORD = '1234';
const ACADEMIC_YEAR = '2024-2025';

const students = [
  { id: 101, name: 'Manoj Kumar Das', roll: 'MCA/2024/017', email: 'manoj.das@bitmesra.ac.in', semester: 1 },
  { id: 102, name: 'Priya Sharma', roll: 'MCA/2024/018', email: 'priya.sharma@bitmesra.ac.in', semester: 1 },
  { id: 103, name: 'Aman Verma', roll: 'MCA/2024/019', email: 'aman.verma@bitmesra.ac.in', semester: 1 },
  { id: 104, name: 'Neha Singh', roll: 'MCA/2024/020', email: 'neha.singh@bitmesra.ac.in', semester: 1 },
];

const teachers = [
  {
    id: 501,
    name: 'Prof. Rajesh Kumar',
    email: 'rajesh.kumar@bitmesra.ac.in',
    employeeId: 'EMP-CA-501',
    designation: 'Associate Professor',
  },
  {
    id: 502,
    name: 'Dr. Anjali Mehta',
    email: 'anjali.mehta@bitmesra.ac.in',
    employeeId: 'EMP-CA-502',
    designation: 'Assistant Professor',
  },
];

const admins = [
  {
    id: 1,
    name: 'System Administrator',
    email: 'admin@erp.edu',
    phone: '+91 651 227 5400',
  },
];

const subjects = [
  { id: 1, code: 'MCA-DBMS', name: 'Database Management System', credits: 4, semester: 1, type: 'THEORY', color: '#c8102e', teacherId: 501 },
  { id: 2, code: 'MCA-DSA', name: 'Data Structures & Algorithms', credits: 4, semester: 1, type: 'THEORY', color: '#9f1239', teacherId: 502 },
  { id: 3, code: 'MCA-JAVA', name: 'Java Programming', credits: 3, semester: 1, type: 'THEORY', color: '#b45309', teacherId: 501 },
  { id: 4, code: 'MCA-MATH', name: 'Discrete Mathematics', credits: 4, semester: 1, type: 'THEORY', color: '#0891b2', teacherId: 502 },
  { id: 5, code: 'MCA-DBMS-LAB', name: 'DBMS Lab', credits: 2, semester: 1, type: 'LAB', color: '#059669', teacherId: 501 },
  { id: 6, code: 'MCA-OS', name: 'Operating Systems', credits: 4, semester: 2, type: 'THEORY', color: '#ea580c', teacherId: 502 },
  { id: 7, code: 'MCA-CN', name: 'Computer Networks', credits: 4, semester: 2, type: 'THEORY', color: '#1d4ed8', teacherId: 501 },
  { id: 8, code: 'MCA-JAVA-LAB', name: 'Java Lab', credits: 2, semester: 2, type: 'LAB', color: '#0d9488', teacherId: 501 },
];

// Quiz scores per student per subject (three quizzes, out of 15).
const quizScores = {
  101: { 1: [12, 10, 14], 2: [13, 11, 9], 3: [14, 12, 13], 4: [10, 8, 12], 5: [13, 14], 8: [12, 13] },
  102: { 1: [13, 11, 15], 2: [14, 12, 10], 3: [15, 13, 14], 4: [11, 9, 13], 5: [14, 15], 8: [13, 14] },
  103: { 1: [11, 9, 13], 2: [12, 10, 8], 3: [13, 11, 12], 4: [9, 7, 11], 5: [12, 13], 8: [11, 12] },
  104: { 1: [13, 12, 15], 2: [14, 12, 10], 3: [15, 14, 14], 4: [11, 10, 13], 5: [15, 15], 8: [14, 14] },
};

const internalComponents = {
  1: [{ name: 'Assignment', maxMarks: 5 }, { name: 'Presentation', maxMarks: 5 }, { name: 'Class Test', maxMarks: 10 }],
  2: [{ name: 'Assignment', maxMarks: 10 }, { name: 'Presentation', maxMarks: 5 }, { name: 'Homework', maxMarks: 5 }],
  3: [{ name: 'Project', maxMarks: 10 }, { name: 'Viva', maxMarks: 5 }, { name: 'Assignment', maxMarks: 5 }],
  4: [{ name: 'Class Test', maxMarks: 10 }, { name: 'Assignment', maxMarks: 5 }, { name: 'Presentation', maxMarks: 5 }],
};

const internalBase = { 1: [5, 4, 8], 2: [8, 4, 5], 3: [9, 4, 5], 4: [7, 4, 3] };

const labComponents = {
  5: [
    { name: 'Lab Assignment', maxMarks: 20 },
    { name: 'EPP / Major Test', maxMarks: 30 },
    { name: 'Quiz 1', maxMarks: 15 },
    { name: 'Quiz 2', maxMarks: 15 },
    { name: 'Daily Evaluation', maxMarks: 20 },
  ],
  8: [
    { name: 'Lab Assignment', maxMarks: 20 },
    { name: 'EPP / Major Test', maxMarks: 30 },
    { name: 'Quiz 1', maxMarks: 15 },
    { name: 'Quiz 2', maxMarks: 15 },
    { name: 'Daily Evaluation', maxMarks: 20 },
  ],
};

const labBase = { 5: [18, 26, 13, 14, 17], 8: [16, 24, 12, 13, 15] };
const endSemBase = { 1: 42, 2: 38, 3: 44, 4: 35 };

// Attendance targets per student, in subject id order 1..8.
const attendanceTargets = {
  101: [85, 79, 92, 71, 92, 90, 83, 88],
  102: [88, 90, 87, 91, 86, 92, 89, 88],
  103: [72, 71, 76, 68, 77, 74, 73, 75],
  104: [92, 91, 90, 93, 92, 91, 94, 92],
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const dayOffset = (days) => {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d;
};

const wipe = async () => {
  // Child-first order; cascades would cover most of it, but explicit is safer.
  await prisma.revokedToken.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.quizAttempt.deleteMany();
  await prisma.quizQuestion.deleteMany();
  await prisma.quiz.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.internalMark.deleteMany();
  await prisma.labMark.deleteMany();
  await prisma.examResult.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.note.deleteMany();
  await prisma.notice.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.syllabusModule.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.teacherProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.user.deleteMany();
};

const resetSequences = async () => {
  const tables = [
    ['User', 'id'],
    ['Subject', 'id'],
    ['Assignment', 'id'],
    ['Quiz', 'id'],
    ['QuizQuestion', 'id'],
    ['QuizAttempt', 'id'],
    ['Submission', 'id'],
    ['Note', 'id'],
    ['Notice', 'id'],
    ['Notification', 'id'],
    ['Exam', 'id'],
    ['SyllabusModule', 'id'],
    ['Attendance', 'id'],
    ['Enrollment', 'id'],
    ['InternalMark', 'id'],
    ['LabMark', 'id'],
    ['ExamResult', 'id'],
    ['StudentProfile', 'id'],
    ['TeacherProfile', 'id'],
  ];
  for (const [table, column] of tables) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${table}"', '${column}'), COALESCE((SELECT MAX("${column}") FROM "${table}"), 1))`,
    );
  }
};

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.FORCE_SEED !== '1') {
    throw new Error('Refusing to seed a production database. Set FORCE_SEED=1 to override.');
  }

  console.log('> clearing existing data');
  await wipe();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  console.log('> users + profiles');
  for (const teacher of teachers) {
    await prisma.user.create({
      data: {
        id: teacher.id,
        email: teacher.email,
        passwordHash,
        role: 'TEACHER',
        fullName: teacher.name,
        phone: '+91 651 227 5444',
        teacherProfile: {
          create: {
            employeeId: teacher.employeeId,
            department: 'Computer Applications',
            designation: teacher.designation,
          },
        },
      },
    });
  }

  for (const admin of admins) {
    await prisma.user.create({
      data: {
        id: admin.id,
        email: admin.email,
        passwordHash,
        role: 'ADMIN',
        fullName: admin.name,
        phone: admin.phone,
      },
    });
  }

  for (const student of students) {
    await prisma.user.create({
      data: {
        id: student.id,
        email: student.email,
        passwordHash,
        role: 'STUDENT',
        fullName: student.name,
        phone: '+91 98765 4321' + String(student.id).slice(-1),
        studentProfile: {
          create: {
            rollNumber: student.roll,
            department: 'Computer Applications',
            semester: student.semester,
            section: 'A',
            batchYear: '2024-26',
            program: 'MCA',
          },
        },
      },
    });
  }

  console.log('> subjects + enrollments');
  for (const subject of subjects) {
    await prisma.subject.create({
      data: { ...subject, department: 'Computer Applications' },
    });
  }

  const profiles = await prisma.studentProfile.findMany();
  const profileByUserId = new Map(profiles.map((p) => [p.userId, p]));

  const enrollments = [];
  for (const profile of profiles) {
    for (const subject of subjects.filter((s) => s.semester === profile.semester)) {
      enrollments.push({
        studentId: profile.id,
        subjectId: subject.id,
        academicYear: ACADEMIC_YEAR,
      });
    }
  }
  await prisma.enrollment.createMany({ data: enrollments });

  console.log('> attendance sessions');
  const attendanceRows = [];
  for (const student of students) {
    const profile = profileByUserId.get(student.id);
    const targets = attendanceTargets[student.id];
    subjects.forEach((subject, index) => {
      if (subject.semester !== student.semester) return;
      const totalClasses = subject.type === 'LAB' ? 24 : 40;
      const percentage = targets[index];
      const attended = Math.round((percentage / 100) * totalClasses);
      for (let i = 0; i < totalClasses; i += 1) {
        // Sessions run backwards from ~2 weeks ago, 2 classes a week per subject.
        const status = i < attended ? 'PRESENT' : 'ABSENT';
        attendanceRows.push({
          studentId: profile.id,
          subjectId: subject.id,
          date: dayOffset(70 - i * 2 - index),
          sessionSlot: 1,
          status,
          markedById: subject.teacherId,
        });
      }
    });
  }
  // Chunked to stay well inside Postgres parameter limits.
  for (let i = 0; i < attendanceRows.length; i += 500) {
    await prisma.attendance.createMany({ data: attendanceRows.slice(i, i + 500) });
  }

  console.log('> quizzes, questions, attempts');
  const quizTitles = [
    { title: 'Quiz 1', description: 'Unit 1 - fundamentals' },
    { title: 'Quiz 2', description: 'Unit 2 - core concepts' },
    { title: 'Quiz 3', description: 'Unit 3 - advanced topics' },
  ];

  for (const subject of subjects) {
    const count = subject.type === 'LAB' ? 2 : 3;
    for (let q = 0; q < count; q += 1) {
      const meta = quizTitles[q];
      const quiz = await prisma.quiz.create({
        data: {
          subjectId: subject.id,
          title: meta.title,
          description: `${meta.description} (${subject.code})`,
          maxMarks: 15,
          durationMinutes: 15,
          scheduledFor: dayOffset(90 - q * 20),
          createdById: subject.teacherId,
          questions: {
            create: [
              {
                question: `${subject.name}: which option is correct for unit ${q + 1}?`,
                options: ['Option A', 'Option B', 'Option C', 'Option D'],
                correctOptionIndex: 0,
                marks: 5,
                order: 0,
              },
              {
                question: `${subject.name}: choose the best definition (unit ${q + 1})`,
                options: ['Definition 1', 'Definition 2', 'Definition 3'],
                correctOptionIndex: 1,
                marks: 5,
                order: 1,
              },
              {
                question: `${subject.name}: identify the incorrect statement`,
                options: ['Statement 1', 'Statement 2', 'Statement 3', 'Statement 4'],
                correctOptionIndex: 2,
                marks: 5,
                order: 2,
              },
            ],
          },
        },
      });

      for (const student of students) {
        if (subject.semester !== student.semester) continue;
        const scores = quizScores[student.id]?.[subject.id];
        if (!scores || scores[q] === undefined) continue;
        await prisma.quizAttempt.create({
          data: {
            quizId: quiz.id,
            studentId: profileByUserId.get(student.id).id,
            answers: [],
            score: scores[q],
            maxScore: 15,
            submittedAt: dayOffset(88 - q * 20),
          },
        });
      }
    }
  }

  console.log('> internal marks');
  for (const student of students) {
    const profile = profileByUserId.get(student.id);
    for (const subjectId of [1, 2, 3, 4]) {
      const components = internalComponents[subjectId].map((c, i) => {
        let marks = internalBase[subjectId][i];
        if (student.id === 102) marks = clamp(marks + 1, 0, c.maxMarks);
        if (student.id === 103) marks = clamp(marks - 1, 0, c.maxMarks);
        if (student.id === 104) marks = clamp(marks + 1, 0, c.maxMarks);
        return { ...c, marks };
      });
      const total = components.reduce((s, c) => s + c.marks, 0);
      await prisma.internalMark.create({
        data: {
          studentId: profile.id,
          subjectId,
          semester: 1,
          components,
          total,
          maxTotal: 20,
        },
      });
    }
  }

  console.log('> lab marks');
  for (const student of students) {
    const profile = profileByUserId.get(student.id);
    for (const subjectId of [5]) {
      const components = labComponents[subjectId].map((c, i) => {
        let marks = labBase[subjectId][i];
        if (student.id === 102 || student.id === 104) marks += 1;
        if (student.id === 103) marks -= 1;
        return { ...c, marks: clamp(marks, 0, c.maxMarks) };
      });
      const totals = calculateLabTotal(components);
      await prisma.labMark.create({
        data: {
          studentId: profile.id,
          subjectId,
          components,
          total: totals.total,
          maxTotal: totals.max,
        },
      });
    }
  }

  console.log('> end-semester results');
  for (const student of students) {
    const profile = profileByUserId.get(student.id);
    for (const subjectId of [1, 2, 3, 4]) {
      const adjustment = student.id === 102 ? 2 : student.id === 103 ? -2 : student.id === 104 ? 3 : 0;
      const externalMarks = clamp(endSemBase[subjectId] + adjustment, 0, 50);
      const internal = await prisma.internalMark.findFirst({ where: { studentId: profile.id, subjectId } });
      const attempts = await prisma.quizAttempt.findMany({
        where: { studentId: profile.id, quiz: { subjectId } },
        include: { quiz: true },
      });
      const best = calculateBestTwoQuizzes(attempts.map((a) => ({ marksObtained: a.score })));
      const total = calculateTheoryTotal(best.countedMarks, internal?.total ?? 0, externalMarks);

      await prisma.examResult.create({
        data: {
          studentId: profile.id,
          subjectId,
          semester: 1,
          externalMarks,
          internalMarks: internal?.total ?? 0,
          quizTotal: best.countedMarks,
          total,
          grade: getGradeLabel(total),
          gradePoint: getGradePoint(total),
          publishedAt: dayOffset(10),
        },
      });
    }
  }

  console.log('> assignments + submissions');
  const assignmentSeed = [
    { id: 1, subjectId: 1, title: 'DBMS Normalization Assignment', description: 'Solve 3NF and BCNF problems with examples. Submit as PDF.', maxMarks: 20, deadline: dayOffset(-2), createdById: 501 },
    { id: 2, subjectId: 1, title: 'ER Diagram Case Study', description: 'Design an ER diagram for a Hospital Management System.', maxMarks: 10, deadline: dayOffset(-12), createdById: 501 },
    { id: 3, subjectId: 2, title: 'Implement BST & AVL', description: 'Implement Binary Search Tree and AVL rotations in Java.', maxMarks: 15, deadline: dayOffset(-20), createdById: 502 },
    { id: 4, subjectId: 3, title: 'Java Collections Project', description: 'Build an inventory system using the Collections framework.', maxMarks: 20, deadline: dayOffset(-30), createdById: 501 },
    { id: 5, subjectId: 5, title: 'DBMS Lab - Query Assignment', description: 'Write 15 SQL queries on the Student database.', maxMarks: 20, deadline: dayOffset(-5), createdById: 501 },
    { id: 6, subjectId: 4, title: 'Graph Theory Problems', description: 'Solve 10 problems on Euler and Hamiltonian graphs.', maxMarks: 10, deadline: dayOffset(7), createdById: 502 },
  ];
  for (const assignment of assignmentSeed) {
    await prisma.assignment.create({ data: assignment });
  }

  const submissionSeed = [
    { assignmentId: 1, userId: 101, fileName: 'manoj_normalization.pdf', status: 'GRADED', marksObtained: 18, feedback: 'Excellent work! Well explained 3NF.', daysAgo: 12 },
    { assignmentId: 3, userId: 101, fileName: 'BST_AVL_Manoj.zip', status: 'SUBMITTED', marksObtained: null, feedback: null, daysAgo: 8 },
    { assignmentId: 4, userId: 101, fileName: 'inventory_system.zip', status: 'GRADED', marksObtained: 12, feedback: 'Good implementation, late by 2 days.', daysAgo: 25 },
    { assignmentId: 1, userId: 102, fileName: 'priya_normalization.pdf', status: 'GRADED', marksObtained: 19, feedback: 'Outstanding!', daysAgo: 11 },
    { assignmentId: 2, userId: 103, fileName: 'aman_er.pdf', status: 'SUBMITTED', marksObtained: null, feedback: null, daysAgo: 6 },
    { assignmentId: 1, userId: 104, fileName: 'neha_normalization.pdf', status: 'GRADED', marksObtained: 20, feedback: 'Perfect!', daysAgo: 13 },
  ];
  for (const submission of submissionSeed) {
    await prisma.submission.create({
      data: {
        assignmentId: submission.assignmentId,
        studentId: profileByUserId.get(submission.userId).id,
        fileName: submission.fileName,
        fileUrl: `/uploads/submissions/${submission.fileName}`,
        status: submission.status,
        marksObtained: submission.marksObtained,
        feedback: submission.feedback,
        submittedAt: dayOffset(submission.daysAgo),
        gradedAt: submission.status === 'GRADED' ? dayOffset(submission.daysAgo - 1) : null,
      },
    });
  }

  console.log('> notes');
  const noteSeed = [
    { subjectId: 1, title: 'Module 1 - Introduction to DBMS', module: 'Module 1', description: 'Database concepts, architecture, data models', fileType: 'pdf', sizeLabel: '2.4 MB', pages: 42 },
    { subjectId: 1, title: 'Module 2 - ER Model & Relational Model', module: 'Module 2', description: 'ER diagrams, relational algebra, mapping', fileType: 'pdf', sizeLabel: '3.1 MB', pages: 58 },
    { subjectId: 1, title: 'SQL Complete Notes', module: 'Module 3', description: 'DDL, DML, DCL, TCL with examples', fileType: 'pdf', sizeLabel: '4.2 MB', pages: 72 },
    { subjectId: 2, title: 'Trees & Graphs - DSA', module: 'Module 4', description: 'BST, AVL, graph traversals, shortest path', fileType: 'ppt', sizeLabel: '5.8 MB', pages: 64 },
    { subjectId: 3, title: 'Java OOP Concepts', module: 'Module 1', description: 'Classes, objects, inheritance, polymorphism', fileType: 'pdf', sizeLabel: '2.9 MB', pages: 48 },
    { subjectId: 5, title: 'DBMS Lab Manual', module: 'Lab Manual', description: 'Complete lab experiments with queries', fileType: 'pdf', sizeLabel: '6.5 MB', pages: 96 },
  ];
  for (const note of noteSeed) {
    await prisma.note.create({
      data: { ...note, fileUrl: '#', uploadedById: 501, createdAt: dayOffset(40) },
    });
  }

  console.log('> notices');
  const noticeSeed = [
    { title: 'Quiz 3 Marks Published', content: 'Quiz 3 marks for all Semester 1 subjects have been published. Check the Quiz & Marks section.', category: 'Marks', priority: 'HIGH', authorName: 'Prof. Rajesh Kumar', daysAgo: 1 },
    { title: 'Assignment Deadline Extended', content: 'DBMS ER Diagram assignment deadline extended to 25 Oct, 2024 due to the technical fest.', category: 'Assignment', priority: 'MEDIUM', authorName: 'Dr. Anjali Mehta', daysAgo: 3 },
    { title: 'Lab Test Scheduled', content: 'DBMS Lab EPP scheduled on 5 Nov, 2024. Syllabus: SQL, PL/SQL, Triggers.', category: 'Exam', priority: 'HIGH', authorName: 'Prof. Rajesh Kumar', daysAgo: 5 },
    { title: 'End-Sem Timetable Released', content: 'End Semester timetable for Nov 2024 released. Available in the Exams section.', category: 'Exam', priority: 'HIGH', authorName: 'Academic Office, BIT Mesra', daysAgo: 7 },
    { title: 'Diwali Holidays', content: 'College will remain closed from 30 Oct to 3 Nov for Diwali. Happy Diwali!', category: 'General', priority: 'LOW', authorName: 'Admin, BIT Mesra', daysAgo: 9 },
  ];
  for (const notice of noticeSeed) {
    await prisma.notice.create({
      data: {
        title: notice.title,
        content: notice.content,
        category: notice.category,
        priority: notice.priority,
        authorName: notice.authorName,
        authorId: 501,
        createdAt: dayOffset(notice.daysAgo),
      },
    });
  }

  console.log('> exams');
  const examSeed = [
    { subjectId: 1, title: 'End Semester Examination', date: dayOffset(-20), startTime: '10:00 AM', endTime: '1:00 PM', venue: 'Hall A', maxMarks: 50, type: 'THEORY', status: 'COMPLETED' },
    { subjectId: 2, title: 'End Semester Examination', date: dayOffset(-18), startTime: '10:00 AM', endTime: '1:00 PM', venue: 'Hall A', maxMarks: 50, type: 'THEORY', status: 'COMPLETED' },
    { subjectId: 5, title: 'Lab Practical Examination', date: dayOffset(12), startTime: '9:00 AM', endTime: '12:00 PM', venue: 'Lab 1', maxMarks: 100, type: 'LAB', status: 'UPCOMING' },
    { subjectId: 3, title: 'Internal Class Test', date: dayOffset(5), startTime: '2:00 PM', endTime: '3:30 PM', venue: 'Room 201', maxMarks: 20, type: 'INTERNAL', status: 'UPCOMING' },
  ];
  for (const exam of examSeed) {
    await prisma.exam.create({ data: exam });
  }

  console.log('> syllabus');
  const syllabusSeed = [
    { subjectId: 1, title: 'Module 1: Database Concepts', topics: ['Introduction', 'DBMS vs File System', 'Three Schema Architecture', 'Data Models'], completion: 100 },
    { subjectId: 1, title: 'Module 2: ER Model & Relational Model', topics: ['ER Diagram', 'Keys', 'Relational Algebra', 'Mapping'], completion: 100 },
    { subjectId: 1, title: 'Module 3: SQL', topics: ['DDL/DML', 'Joins', 'Subqueries', 'Views'], completion: 80 },
    { subjectId: 1, title: 'Module 4: Transactions', topics: ['ACID', 'Concurrency Control', 'Indexing'], completion: 45 },
    { subjectId: 2, title: 'Module 1: Arrays & Linked Lists', topics: ['Arrays', 'Singly/Doubly Linked List', 'Applications'], completion: 100 },
    { subjectId: 2, title: 'Module 2: Stacks & Queues', topics: ['Stack', 'Queue', 'Deque', 'Applications'], completion: 90 },
    { subjectId: 2, title: 'Module 3: Trees', topics: ['BST', 'AVL', 'Heap', 'Traversals'], completion: 60 },
    { subjectId: 2, title: 'Module 4: Graphs', topics: ['BFS', 'DFS', 'Shortest Path', 'MST'], completion: 30 },
    { subjectId: 3, title: 'Module 1: Java Basics', topics: ['JVM', 'Data Types', 'Control Flow'], completion: 100 },
    { subjectId: 3, title: 'Module 2: OOP', topics: ['Classes', 'Inheritance', 'Polymorphism', 'Interfaces'], completion: 85 },
    { subjectId: 3, title: 'Module 3: Collections', topics: ['List', 'Set', 'Map', 'Iterators'], completion: 55 },
    { subjectId: 5, title: 'Lab Module 1: SQL', topics: ['DDL', 'DML', 'Joins'], completion: 100 },
    { subjectId: 5, title: 'Lab Module 2: PL/SQL', topics: ['Procedures', 'Triggers', 'Cursors'], completion: 70 },
  ];
  let order = 0;
  for (const module of syllabusSeed) {
    await prisma.syllabusModule.create({
      data: { ...module, order: order++ },
    });
  }

  console.log('> notifications');
  const notificationSeed = [
    { userId: 101, title: 'New Assignment: ER Diagram', message: 'Prof. Rajesh Kumar posted a new assignment for DBMS.', type: 'ASSIGNMENT', isRead: false, daysAgo: 0 },
    { userId: 101, title: 'Quiz Marks Updated', message: 'Your Quiz 3 marks for DBMS have been published (14/15).', type: 'MARKS', isRead: false, daysAgo: 1 },
    { userId: 101, title: 'Attendance Alert', message: 'Mathematics attendance is below the 75% requirement.', type: 'ATTENDANCE', isRead: false, daysAgo: 2 },
    { userId: 101, title: 'Lab Submission Graded', message: 'DBMS Normalization assignment graded: 18/20.', type: 'SUBMISSION', isRead: true, daysAgo: 3 },
  ];
  for (const item of notificationSeed) {
    await prisma.notification.create({
      data: {
        userId: item.userId,
        title: item.title,
        message: item.message,
        type: item.type,
        isRead: item.isRead,
        createdAt: dayOffset(item.daysAgo),
      },
    });
  }

  await resetSequences();

  const counts = {
    users: await prisma.user.count(),
    admins: await prisma.user.count({ where: { role: 'ADMIN' } }),
    subjects: await prisma.subject.count(),
    attendance: await prisma.attendance.count(),
    quizzes: await prisma.quiz.count(),
    assignments: await prisma.assignment.count(),
    submissions: await prisma.submission.count(),
    notices: await prisma.notice.count(),
    notes: await prisma.note.count(),
  };

  console.log('Seed complete:', counts);
  console.log(
    `Demo logins (password ${DEMO_PASSWORD}): ` +
      'manoj.das@bitmesra.ac.in (student), rajesh.kumar@bitmesra.ac.in (teacher), admin@erp.edu (admin)',
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
