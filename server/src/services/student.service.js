import { prisma } from '../config/prisma.js';
import { saveFile } from './storage.service.js';
import AppError from '../utils/AppError.js';
import {
  ACADEMIC_RULES,
  calculateAttendance,
  calculateBestTwoQuizzes,
  calculateCGPA,
  calculateLabTotal,
  calculateSGPA,
  calculateTheoryTotal,
  getAttendanceStatus,
  getGradeLabel,
  getGradePoint,
  round2,
} from '../utils/calc.js';
import {
  assignmentDto,
  attendanceDto,
  endSemDto,
  examDto,
  internalDto,
  labMarkDto,
  noteDto,
  noticeDto,
  notificationDto,
  quizDto,
  studentDto,
  subjectDto,
  submissionDto,
  syllabusDto,
  fmtDate,
} from './dto.js';

const profileInclude = { user: true };

export const getProfile = async (userId) => {
  const profile = await prisma.studentProfile.findUnique({ where: { userId }, include: profileInclude });
  if (!profile) throw AppError.notFound('Student profile not found for this account');
  return profile;
};

/** Subjects the student is enrolled in; falls back to their semester's subjects. */
const getStudentSubjects = async (profile, filters = {}) => {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId: profile.id },
    select: { subjectId: true },
  });
  const enrolledIds = enrollments.map((e) => e.subjectId);

  const where = {
    ...(filters.semester ? { semester: Number(filters.semester) } : {}),
    ...(filters.type ? { type: String(filters.type).toUpperCase() } : {}),
    ...(enrolledIds.length ? { id: { in: enrolledIds } } : { semester: profile.semester }),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: 'insensitive' } },
            { code: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return prisma.subject.findMany({ where, include: { teacher: true }, orderBy: { id: 'asc' } });
};

/** Aggregate per-session attendance into one row per subject. */
const aggregateAttendance = async (studentId, { subjectId, from, to } = {}) => {
  const rows = await prisma.attendance.findMany({
    where: {
      studentId,
      ...(subjectId ? { subjectId: Number(subjectId) } : {}),
      ...(from || to
        ? { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
        : {}),
    },
    select: { subjectId: true, status: true },
  });

  const bySubject = new Map();
  for (const row of rows) {
    const agg = bySubject.get(row.subjectId) ?? { subjectId: row.subjectId, totalClasses: 0, attendedClasses: 0 };
    agg.totalClasses += 1;
    // LATE still counts as attended - the student was in class.
    if (row.status === 'PRESENT' || row.status === 'LATE') agg.attendedClasses += 1;
    bySubject.set(row.subjectId, agg);
  }

  return [...bySubject.values()]
    .map((agg) => attendanceDto({ ...agg, studentId }))
    .sort((a, b) => a.subjectId - b.subjectId);
};

export const getSubjects = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile, filters);
  return subjects.map(subjectDto);
};

export const getSubject = async (userId, subjectId) => {
  const profile = await getProfile(userId);
  const subject = await prisma.subject.findUnique({
    where: { id: Number(subjectId) },
    include: { teacher: true, syllabus: true },
  });
  if (!subject) throw AppError.notFound('Subject not found');

  const attendance = (await aggregateAttendance(profile.id, { subjectId }))[0] ?? null;
  return {
    ...subjectDto(subject),
    attendance,
    attendanceStatus: getAttendanceStatus(attendance?.percentage ?? 0),
    syllabus: syllabusDto(subject.id, subject.syllabus),
  };
};

export const getAttendance = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  return aggregateAttendance(profile.id, filters);
};

export const getAssignments = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile);
  const subjectIds = subjects.map((s) => s.id);

  const assignments = await prisma.assignment.findMany({
    where: {
      ...(subjectIds.length ? { subjectId: { in: subjectIds } } : {}),
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : {}),
      ...(filters.search ? { title: { contains: filters.search, mode: 'insensitive' } } : {}),
    },
    include: {
      subject: true,
      _count: { select: { submissions: true } },
      submissions: { where: { studentId: profile.id } },
    },
    orderBy: { deadline: 'asc' },
  });

  return assignments.map((a) => {
    const mine = a.submissions[0] ?? null;
    const overdue = new Date(a.deadline) < new Date() && !mine;
    return assignmentDto(a, {
      status: mine ? submissionDto({ ...mine, assignment: a }).status : overdue ? 'late' : 'pending',
      mySubmission: mine ? submissionDto({ ...mine, assignment: a }) : null,
    });
  });
};

export const submitAssignment = async (userId, assignmentId, { file, remarks }) => {
  const profile = await getProfile(userId);
  const assignment = await prisma.assignment.findUnique({ where: { id: Number(assignmentId) } });
  if (!assignment) throw AppError.notFound('Assignment not found');
  if (!file) throw AppError.badRequest('A file is required (PDF, DOC, DOCX, PNG or JPG, max 10MB)');

  const existing = await prisma.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: profile.id } },
  });
  if (existing?.status === 'GRADED') {
    throw AppError.conflict('This submission has already been graded and cannot be replaced');
  }

  const isLate = new Date() > assignment.deadline;
  const stored = await saveFile(file, 'submissions');
  const data = {
    assignmentId: assignment.id,
    studentId: profile.id,
    fileUrl: stored.url,
    fileName: file.originalname,
    remarks: remarks ?? null,
    submittedAt: new Date(),
    status: isLate ? 'LATE' : 'SUBMITTED',
  };

  const submission = await prisma.submission.upsert({
    where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: profile.id } },
    update: { ...data, marksObtained: null, feedback: null, gradedAt: null },
    create: data,
    include: { assignment: true, student: { include: { user: true } } },
  });

  await prisma.notification.create({
    data: {
      userId,
      title: 'Submission received',
      message: `Your submission for "${assignment.title}" was uploaded successfully.`,
      type: 'SUBMISSION',
    },
  });

  return submissionDto(submission);
};

export const getQuizzes = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile);
  const subjectIds = subjects.map((s) => s.id);

  const quizzes = await prisma.quiz.findMany({
    where: {
      ...(subjectIds.length ? { subjectId: { in: subjectIds } } : {}),
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : {}),
    },
    include: { attempts: { where: { studentId: profile.id } } },
    orderBy: [{ subjectId: 'asc' }, { id: 'asc' }],
  });

  // NOTE: no questions / correctOptionIndex are ever included here.
  return quizzes.map((q) => quizDto(q, q.attempts[0] ?? null, userId));
};

export const getQuizPaper = async (userId, quizId) => {
  const profile = await getProfile(userId);
  const quiz = await prisma.quiz.findUnique({
    where: { id: Number(quizId) },
    include: { questions: { orderBy: { order: 'asc' } }, attempts: { where: { studentId: profile.id } } },
  });
  if (!quiz) throw AppError.notFound('Quiz not found');

  const attempt = quiz.attempts[0] ?? null;
  if (attempt) throw AppError.conflict('You have already attempted this quiz');

  // Answer key is stripped before the paper leaves the server.
  return {
    id: quiz.id,
    subjectId: quiz.subjectId,
    title: quiz.title,
    description: quiz.description,
    maxMarks: quiz.maxMarks,
    durationMinutes: quiz.durationMinutes,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      marks: q.marks,
    })),
  };
};

export const attemptQuiz = async (userId, quizId, answers) => {
  const profile = await getProfile(userId);
  const quiz = await prisma.quiz.findUnique({
    where: { id: Number(quizId) },
    include: { questions: true, attempts: { where: { studentId: profile.id } } },
  });
  if (!quiz) throw AppError.notFound('Quiz not found');
  if (quiz.attempts.length) throw AppError.conflict('You have already attempted this quiz');
  if (!quiz.questions.length) throw AppError.badRequest('This quiz has no questions yet');

  const submitted = Array.isArray(answers) ? answers : [];
  const answerMap = new Map(submitted.map((a) => [Number(a.questionId), Number(a.selectedOptionIndex)]));

  let score = 0;
  let maxScore = 0;
  const breakdown = quiz.questions.map((q) => {
    maxScore += q.marks;
    const chosen = answerMap.get(q.id);
    const correct = chosen === q.correctOptionIndex;
    if (correct) score += q.marks;
    return { questionId: q.id, chosen: chosen ?? null, correct };
  });

  score = round2(score);
  maxScore = round2(maxScore);

  const attempt = await prisma.quizAttempt.create({
    data: {
      quizId: quiz.id,
      studentId: profile.id,
      answers: submitted,
      score,
      maxScore,
    },
  });

  await prisma.notification.create({
    data: {
      userId,
      title: 'Quiz submitted',
      message: `${quiz.title} auto-graded: ${score}/${maxScore}.`,
      type: 'MARKS',
    },
  });

  return {
    attemptId: attempt.id,
    quizId: quiz.id,
    score,
    maxScore,
    percentage: maxScore ? round2((score / maxScore) * 100) : 0,
    breakdown,
    submittedAt: attempt.submittedAt,
  };
};

export const getExams = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile);
  const subjectIds = subjects.map((s) => s.id);

  const exams = await prisma.exam.findMany({
    where: {
      ...(subjectIds.length ? { subjectId: { in: subjectIds } } : {}),
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : {}),
    },
    include: { subject: true },
    orderBy: { date: 'asc' },
  });
  return exams.map(examDto);
};

export const getNotes = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile);
  const subjectIds = subjects.map((s) => s.id);

  const notes = await prisma.note.findMany({
    where: {
      ...(subjectIds.length ? { subjectId: { in: subjectIds } } : {}),
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : {}),
      ...(filters.search ? { title: { contains: filters.search, mode: 'insensitive' } } : {}),
    },
    include: { subject: true },
    orderBy: { createdAt: 'desc' },
  });
  return notes.map(noteDto);
};

export const getNotices = async (filters = {}) => {
  const notices = await prisma.notice.findMany({
    where: {
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.search
        ? {
            OR: [
              { title: { contains: filters.search, mode: 'insensitive' } },
              { content: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: { author: true },
    orderBy: { createdAt: 'desc' },
    take: filters.limit ? Number(filters.limit) : 50,
  });
  return notices.map(noticeDto);
};

export const getSyllabus = async (userId, subjectId) => {
  const profile = await getProfile(userId);
  await getSubject(userId, subjectId); // 404s if the subject does not exist

  const modules = await prisma.syllabusModule.findMany({ where: { subjectId: Number(subjectId) } });
  const progress = await prisma.enrollment.findUnique({
    where: {
      studentId_subjectId_academicYear: {
        studentId: profile.id,
        subjectId: Number(subjectId),
        academicYear: '2024-2025',
      },
    },
  }).catch(() => null);

  return { ...syllabusDto(Number(subjectId), modules), enrolled: Boolean(progress) };
};

export const getNotifications = async (userId) => {
  const items = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
  return items.map(notificationDto);
};

export const markNotificationsRead = async (userId) => {
  await prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  return { updated: true };
};

export const updateProfile = async (userId, payload) => {
  const profile = await getProfile(userId);

  const userData = {};
  if (payload.fullName !== undefined) userData.fullName = payload.fullName;
  if (payload.phone !== undefined) userData.phone = payload.phone;
  if (payload.avatarUrl !== undefined) userData.avatarUrl = payload.avatarUrl;

  const profileData = {};
  if (payload.section !== undefined) profileData.section = payload.section;

  const updated = await prisma.$transaction(async (tx) => {
    if (Object.keys(userData).length) {
      await tx.user.update({ where: { id: userId }, data: userData });
    }
    if (Object.keys(profileData).length) {
      await tx.studentProfile.update({ where: { id: profile.id }, data: profileData });
    }
    return tx.studentProfile.findUnique({ where: { id: profile.id }, include: profileInclude });
  });

  return studentDto(updated);
};

/** Quizzes, internals, end-sem marks and lab marks for one student. */
export const getMarks = async (userId, filters = {}) => {
  const profile = await getProfile(userId);
  const subjectFilter = filters.subjectId ? { subjectId: Number(filters.subjectId) } : {};

  const [quizzes, internals, examResults, labs] = await Promise.all([
    getQuizzes(userId, filters),
    prisma.internalMark.findMany({ where: { studentId: profile.id, ...subjectFilter } }),
    prisma.examResult.findMany({ where: { studentId: profile.id, ...subjectFilter } }),
    prisma.labMark.findMany({ where: { studentId: profile.id, ...subjectFilter } }),
  ]);

  return {
    quizzes,
    internals: internals.map(internalDto),
    endsems: examResults.filter((e) => e.externalMarks !== null).map(endSemDto),
    labs: labs.map(labMarkDto),
  };
};

/** Per-subject totals + SGPA per semester + CGPA, using the frontend formulas. */
export const getSgpaCgpa = async (userId) => {
  const profile = await getProfile(userId);
  const subjects = await prisma.subject.findMany({
    where: { enrollments: { some: { studentId: profile.id } } },
    orderBy: [{ semester: 'asc' }, { id: 'asc' }],
  });
  const list = subjects.length ? subjects : await prisma.subject.findMany({ where: { semester: profile.semester } });

  const [quizzes, internals, results, labs] = await Promise.all([
    prisma.quizAttempt.findMany({ where: { studentId: profile.id }, include: { quiz: true } }),
    prisma.internalMark.findMany({ where: { studentId: profile.id } }),
    prisma.examResult.findMany({ where: { studentId: profile.id } }),
    prisma.labMark.findMany({ where: { studentId: profile.id } }),
  ]);

  const bySemester = new Map();

  const subjectRows = list.map((subject) => {
    const isLab = subject.type === 'LAB';
    const subjectQuizzes = quizzes
      .filter((a) => a.quiz.subjectId === subject.id)
      .map((a) => ({ title: a.quiz.title, marksObtained: a.score, maxMarks: a.quiz.maxMarks }));

    const internal = internals.find((i) => i.subjectId === subject.id);
    const lab = labs.find((l) => l.subjectId === subject.id);
    const result = results.find((r) => r.subjectId === subject.id);

    let marks;
    let breakdown;
    if (isLab) {
      const labTotal = lab ? calculateLabTotal(lab.components) : { total: 0, max: 0, percentage: 0 };
      marks = labTotal.total;
      breakdown = { kind: 'lab', ...labTotal };
    } else {
      const best = calculateBestTwoQuizzes(subjectQuizzes);
      const internalTotal = internal?.total ?? 0;
      const external = result?.externalMarks ?? 0;
      marks = calculateTheoryTotal(best.countedMarks, internalTotal, external);
      breakdown = {
        kind: 'theory',
        bestTwo: best.countedMarks,
        bestTwoMax: best.maxMarks,
        internal: internalTotal,
        internalMax: ACADEMIC_RULES.INTERNAL_MAX,
        endSem: external,
        endSemMax: ACADEMIC_RULES.ENDSEM_MAX,
        quizzes: subjectQuizzes,
      };
    }

    const gradePoint = getGradePoint(marks);
    const row = {
      subjectId: subject.id,
      code: subject.code,
      name: subject.name,
      credits: subject.credits,
      semester: subject.semester,
      type: isLab ? 'lab' : 'theory',
      marks: round2(marks),
      grade: getGradeLabel(marks),
      gradePoint,
      breakdown,
    };

    const bucket = bySemester.get(subject.semester) ?? [];
    bucket.push(row);
    bySemester.set(subject.semester, bucket);
    return row;
  });

  const semesters = [...bySemester.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([semester, rows]) => {
      const { sgpa, totalCredits, totalPoints } = calculateSGPA(rows);
      return { semester, sgpa, credits: totalCredits, totalPoints, subjects: rows };
    });

  const { cgpa, totalCredits, totalPoints } = calculateCGPA(
    semesters.map((s) => ({ sgpa: s.sgpa, credits: s.credits, subjects: s.subjects })),
  );

  return {
    student: studentDto(profile),
    subjects: subjectRows,
    semesters,
    sgpa: semesters[0]?.sgpa ?? 0,
    cgpa,
    totalCredits,
    totalPoints,
    currentSemesterSgpa: semesters.find((s) => s.semester === profile.semester)?.sgpa ?? semesters[0]?.sgpa ?? 0,
  };
};

export const getProgress = async (userId) => {
  const profile = await getProfile(userId);
  const subjects = await getStudentSubjects(profile);
  const modules = await prisma.syllabusModule.findMany({
    where: { subjectId: { in: subjects.map((s) => s.id) } },
  });

  const perSubject = subjects.map((s) => {
    const own = modules.filter((m) => m.subjectId === s.id);
    const completion = own.length
      ? Math.round(own.reduce((sum, m) => sum + m.completion, 0) / own.length)
      : 0;
    return { subjectId: s.id, name: s.name, completion };
  });

  const overall = perSubject.length
    ? Math.round(perSubject.reduce((sum, s) => sum + s.completion, 0) / perSubject.length)
    : 0;

  return { overall, subjects: perSubject };
};

export const getDashboard = async (userId) => {
  const profile = await getProfile(userId);
  const [attendance, assignments, quizzes, notices, sgpaData] = await Promise.all([
    aggregateAttendance(profile.id),
    getAssignments(userId),
    getQuizzes(userId),
    getNotices({ limit: 5 }),
    getSgpaCgpa(userId),
  ]);

  const totalAttended = attendance.reduce((s, a) => s + a.attendedClasses, 0);
  const totalClasses = attendance.reduce((s, a) => s + a.totalClasses, 0);
  const overallAttendance = calculateAttendance(totalAttended, totalClasses);
  const pendingAssignments = assignments.filter((a) => !a.mySubmission).length;
  const upcomingQuizzes = quizzes.filter((q) => !q.attempted).length;
  const lowAttendanceSubjects = attendance
    .map((a) => ({ ...a, subjectName: null }))
    .filter((a) => a.percentage < ACADEMIC_RULES.REQUIRED_ATTENDANCE);

  return {
    student: studentDto(profile),
    kpis: {
      overallAttendance,
      attendanceStatus: getAttendanceStatus(overallAttendance),
      cgpa: sgpaData.cgpa,
      sgpa: sgpaData.currentSemesterSgpa,
      pendingAssignments,
      upcomingQuizzes,
      subjectsCount: attendance.length,
      lowAttendanceCount: lowAttendanceSubjects.length,
    },
    attendance,
    assignments: assignments.slice(0, 5),
    quizzes: quizzes.slice(0, 5),
    notices,
  };
};

export default {
  getProfile,
  getDashboard,
  getSubjects,
  getSubject,
  getAttendance,
  getAssignments,
  submitAssignment,
  getQuizzes,
  getQuizPaper,
  attemptQuiz,
  getExams,
  getNotes,
  getNotices,
  getSyllabus,
  getNotifications,
  markNotificationsRead,
  updateProfile,
  getMarks,
  getSgpaCgpa,
  getProgress,
  fmtDate,
};
