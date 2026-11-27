import { prisma } from '../config/prisma.js';
import { saveFile } from './storage.service.js';
import AppError from '../utils/AppError.js';
import {
  ACADEMIC_RULES,
  calculateAttendance,
  calculateBestTwoQuizzes,
  calculateLabTotal,
  getGradeLabel,
  getGradePoint,
  round2,
  validateInternalTotal,
} from '../utils/calc.js';
import {
  assignmentDto,
  attendanceDto,
  examDto,
  internalDto,
  labMarkDto,
  noteDto,
  noticeDto,
  quizDto,
  studentDto,
  subjectDto,
  submissionDto,
  syllabusDto,
  teacherDto,
} from './dto.js';

/** Resolve the logged-in teacher and guarantee they own the subject. */
const assertSubjectOwnership = async (userId, subjectId) => {
  const subject = await prisma.subject.findUnique({ where: { id: Number(subjectId) } });
  if (!subject) throw AppError.notFound('Subject not found');
  if (subject.teacherId !== userId) {
    throw AppError.forbidden('You are not assigned to this subject');
  }
  return subject;
};

const resolveStudentProfile = async (studentUserId) => {
  const profile = await prisma.studentProfile.findUnique({
    where: { userId: Number(studentUserId) },
    include: { user: true },
  });
  if (!profile) throw AppError.notFound(`Student ${studentUserId} not found`);
  return profile;
};

export const getTeacher = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { teacherProfile: true },
  });
  if (!user) throw AppError.notFound('Teacher not found');
  return teacherDto(user);
};

export const getDashboard = async (userId) => {
  const teacher = await getTeacher(userId);

  const subjects = await prisma.subject.findMany({
    where: { teacherId: userId },
    include: {
      teacher: true,
      enrollments: true,
      _count: { select: { assignments: true, quizzes: true } },
    },
    orderBy: { id: 'asc' },
  });

  const subjectIds = subjects.map((s) => s.id);
  const studentIds = [...new Set(subjects.flatMap((s) => s.enrollments.map((e) => e.studentId)))];

  const [pendingSubmissions, notices, upcomingExams] = await Promise.all([
    prisma.submission.count({
      where: { status: 'SUBMITTED', assignment: { subjectId: { in: subjectIds } } },
    }),
    prisma.notice.findMany({ orderBy: { createdAt: 'desc' }, take: 5, include: { author: true } }),
    prisma.exam.findMany({
      where: { subjectId: { in: subjectIds }, status: 'UPCOMING' },
      include: { subject: true },
      orderBy: { date: 'asc' },
      take: 5,
    }),
  ]);

  return {
    teacher,
    kpis: {
      subjectsCount: subjects.length,
      studentsCount: studentIds.length,
      pendingSubmissions,
      assignmentsCount: subjects.reduce((s, x) => s + x._count.assignments, 0),
      quizzesCount: subjects.reduce((s, x) => s + x._count.quizzes, 0),
    },
    subjects: subjects.map((s) => ({
      ...subjectDto(s),
      studentsCount: s.enrollments.length,
      assignmentsCount: s._count.assignments,
      quizzesCount: s._count.quizzes,
    })),
    notices: notices.map(noticeDto),
    upcomingExams: upcomingExams.map(examDto),
  };
};

export const getSubjects = async (userId, filters = {}) => {
  const subjects = await prisma.subject.findMany({
    where: {
      ...(filters.all === 'true' || filters.all === true ? {} : { teacherId: userId }),
      ...(filters.semester ? { semester: Number(filters.semester) } : {}),
      ...(filters.type ? { type: String(filters.type).toUpperCase() } : {}),
      ...(filters.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: 'insensitive' } },
              { code: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: { teacher: true, _count: { select: { enrollments: true } } },
    orderBy: { id: 'asc' },
  });

  return subjects.map((s) => ({ ...subjectDto(s), studentsCount: s._count.enrollments }));
};

export const createSubject = async (userId, payload) => {
  const subject = await prisma.subject.create({
    data: {
      code: payload.code,
      name: payload.name,
      credits: payload.credits,
      semester: payload.semester,
      department: payload.department ?? 'Computer Applications',
      type: String(payload.type ?? 'theory').toUpperCase(),
      color: payload.color ?? '#c8102e',
      syllabusUrl: payload.syllabusUrl ?? null,
      teacherId: payload.teacherId ?? userId,
    },
    include: { teacher: true },
  });
  return subjectDto(subject);
};

export const updateSubject = async (userId, subjectId, payload) => {
  await assertSubjectOwnership(userId, subjectId);
  const subject = await prisma.subject.update({
    where: { id: Number(subjectId) },
    data: {
      ...(payload.code !== undefined ? { code: payload.code } : {}),
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.credits !== undefined ? { credits: payload.credits } : {}),
      ...(payload.semester !== undefined ? { semester: payload.semester } : {}),
      ...(payload.type !== undefined ? { type: String(payload.type).toUpperCase() } : {}),
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.syllabusUrl !== undefined ? { syllabusUrl: payload.syllabusUrl } : {}),
    },
    include: { teacher: true },
  });
  return subjectDto(subject);
};

export const deleteSubject = async (userId, subjectId) => {
  await assertSubjectOwnership(userId, subjectId);
  await prisma.subject.delete({ where: { id: Number(subjectId) } });
  return { deleted: true, id: Number(subjectId) };
};

export const getStudents = async (userId, filters = {}) => {
  const where = {
    ...(filters.subjectId
      ? { enrollments: { some: { subjectId: Number(filters.subjectId) } } }
      : { enrollments: { some: { subject: { teacherId: userId } } } }),
    ...(filters.semester ? { semester: Number(filters.semester) } : {}),
    ...(filters.search
      ? {
          OR: [
            { rollNumber: { contains: filters.search, mode: 'insensitive' } },
            { user: { fullName: { contains: filters.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const students = await prisma.studentProfile.findMany({
    where,
    include: { user: true },
    orderBy: { rollNumber: 'asc' },
  });
  return students.map(studentDto);
};

/** Attendance aggregates as the teacher's tables need them. */
export const getAttendance = async (userId, filters = {}) => {
  const where = {
    ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
    ...(filters.studentId ? { student: { userId: Number(filters.studentId) } } : {}),
    ...(filters.from || filters.to
      ? { date: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
      : {}),
  };

  const rows = await prisma.attendance.findMany({
    where,
    select: { subjectId: true, status: true, student: { select: { userId: true } } },
  });

  const map = new Map();
  for (const row of rows) {
    const key = `${row.student.userId}:${row.subjectId}`;
    const agg = map.get(key) ?? {
      studentId: row.student.userId,
      subjectId: row.subjectId,
      totalClasses: 0,
      attendedClasses: 0,
    };
    agg.totalClasses += 1;
    if (row.status === 'PRESENT' || row.status === 'LATE') agg.attendedClasses += 1;
    map.set(key, agg);
  }

  return [...map.values()].map(attendanceDto).sort((a, b) => a.studentId - b.studentId || a.subjectId - b.subjectId);
};

/**
 * Bulk attendance: one transactional upsert per student for a subject/date/slot.
 * Re-submitting the same sheet updates the existing rows instead of duplicating.
 */
export const bulkAttendance = async (userId, payload) => {
  const subject = await assertSubjectOwnership(userId, payload.subjectId);
  const date = new Date(payload.date);
  if (Number.isNaN(date.getTime())) throw AppError.badRequest('Invalid date');
  if (!payload.records?.length) throw AppError.badRequest('At least one attendance record is required');

  const profiles = await prisma.studentProfile.findMany({
    where: { userId: { in: payload.records.map((r) => Number(r.studentId)) } },
    select: { id: true, userId: true },
  });
  const profileByUserId = new Map(profiles.map((p) => [p.userId, p.id]));

  const missing = payload.records.filter((r) => !profileByUserId.has(Number(r.studentId)));
  if (missing.length) {
    throw AppError.badRequest(`Unknown student id(s): ${missing.map((m) => m.studentId).join(', ')}`);
  }

  const sessionSlot = Number(payload.sessionSlot ?? 1);
  const validStatuses = new Set(['PRESENT', 'ABSENT', 'LATE']);
  for (const record of payload.records) {
    if (!validStatuses.has(String(record.status).toUpperCase())) {
      throw AppError.badRequest(`Invalid status "${record.status}" for student ${record.studentId}`);
    }
  }

  const results = await prisma.$transaction(
    payload.records.map((record) =>
      prisma.attendance.upsert({
        where: {
          studentId_subjectId_date_sessionSlot: {
            studentId: profileByUserId.get(Number(record.studentId)),
            subjectId: subject.id,
            date,
            sessionSlot,
          },
        },
        update: { status: String(record.status).toUpperCase(), markedById: userId },
        create: {
          studentId: profileByUserId.get(Number(record.studentId)),
          subjectId: subject.id,
          date,
          sessionSlot,
          status: String(record.status).toUpperCase(),
          markedById: userId,
        },
      }),
    ),
  );

  return {
    subjectId: subject.id,
    date: date.toISOString().slice(0, 10),
    sessionSlot,
    saved: results.length,
    records: results.map((r) => ({ studentId: r.studentId, status: r.status })),
  };
};

/**
 * Legacy aggregate editor used by the teacher attendance modal
 * ("Total / Attended"). Reconciles the underlying per-session rows so the
 * stored history and the totals the teacher typed always agree.
 */
export const reconcileAttendance = async (userId, payload) => {
  const subject = await assertSubjectOwnership(userId, payload.subjectId);

  const totalClasses = Number(payload.totalClasses);
  const attendedClasses = Number(payload.attendedClasses);
  if (!Number.isInteger(totalClasses) || totalClasses < 1 || totalClasses > 300) {
    throw AppError.badRequest('Total classes must be a whole number between 1 and 300');
  }
  if (!Number.isInteger(attendedClasses) || attendedClasses < 0 || attendedClasses > totalClasses) {
    throw AppError.badRequest('Attended classes must be between 0 and total classes');
  }

  const profile = await resolveStudentProfile(payload.studentId);

  const result = await prisma.$transaction(async (tx) => {
    let rows = await tx.attendance.findMany({
      where: { studentId: profile.id, subjectId: subject.id },
      orderBy: [{ date: 'asc' }, { sessionSlot: 'asc' }],
    });

    // 1. Trim extra sessions (newest first).
    if (rows.length > totalClasses) {
      const remove = rows.slice(totalClasses);
      await tx.attendance.deleteMany({ where: { id: { in: remove.map((r) => r.id) } } });
      rows = rows.slice(0, totalClasses);
    }

    // 2. Append missing sessions after the last recorded one.
    if (rows.length < totalClasses) {
      const missing = totalClasses - rows.length;
      const base = rows.length ? new Date(rows[rows.length - 1].date) : new Date();
      const data = [];
      for (let i = 1; i <= missing; i += 1) {
        const date = new Date(base);
        date.setDate(date.getDate() + i);
        date.setHours(0, 0, 0, 0);
        data.push({
          studentId: profile.id,
          subjectId: subject.id,
          date,
          sessionSlot: 1,
          status: 'ABSENT',
          markedById: userId,
        });
      }
      await tx.attendance.createMany({ data });
      rows = await tx.attendance.findMany({
        where: { studentId: profile.id, subjectId: subject.id },
        orderBy: [{ date: 'asc' }, { sessionSlot: 'asc' }],
      });
    }

    // 3. Flip statuses until the counts match exactly.
    const isAttended = (r) => r.status === 'PRESENT' || r.status === 'LATE';
    let present = rows.filter(isAttended).length;

    if (present > attendedClasses) {
      const toAbsent = rows.filter(isAttended).slice(0, present - attendedClasses);
      await tx.attendance.updateMany({
        where: { id: { in: toAbsent.map((r) => r.id) } },
        data: { status: 'ABSENT' },
      });
    } else if (present < attendedClasses) {
      const toPresent = rows.filter((r) => !isAttended(r)).slice(0, attendedClasses - present);
      await tx.attendance.updateMany({
        where: { id: { in: toPresent.map((r) => r.id) } },
        data: { status: 'PRESENT' },
      });
    }

    const finalRows = await tx.attendance.findMany({
      where: { studentId: profile.id, subjectId: subject.id },
    });
    return {
      total: finalRows.length,
      attended: finalRows.filter(isAttended).length,
    };
  });

  return attendanceDto({
    subjectId: subject.id,
    studentId: profile.userId,
    totalClasses: result.total,
    attendedClasses: result.attended,
  });
};

export const createAssignment = async (userId, payload, file) => {
  await assertSubjectOwnership(userId, payload.subjectId);
  const stored = file ? await saveFile(file, 'assignments') : null;

  const assignment = await prisma.assignment.create({
    data: {
      subjectId: Number(payload.subjectId),
      title: payload.title,
      description: payload.description,
      maxMarks: Number(payload.maxMarks),
      deadline: new Date(payload.deadline),
      fileUrl: stored ? stored.url : payload.fileUrl ?? null,
      createdById: userId,
    },
    include: { subject: true, _count: { select: { submissions: true } } },
  });

  return assignmentDto(assignment);
};

export const getAssignments = async (userId, filters = {}) => {
  const assignments = await prisma.assignment.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
      ...(filters.search ? { title: { contains: filters.search, mode: 'insensitive' } } : {}),
    },
    include: { subject: true, _count: { select: { submissions: true } } },
    orderBy: { deadline: 'asc' },
  });
  return assignments.map((a) => assignmentDto(a, { status: 'published' }));
};

export const getSubmissions = async (userId, filters = {}) => {
  const submissions = await prisma.submission.findMany({
    where: {
      ...(filters.assignmentId ? { assignmentId: Number(filters.assignmentId) } : {}),
      ...(filters.studentId ? { student: { userId: Number(filters.studentId) } } : {}),
      ...(filters.status ? { status: String(filters.status).toUpperCase() } : {}),
      ...(filters.assignmentId ? {} : { assignment: { subject: { teacherId: userId } } }),
    },
    include: {
      assignment: { include: { subject: true } },
      student: { include: { user: true } },
    },
    orderBy: { submittedAt: 'desc' },
  });
  return submissions.map(submissionDto);
};

export const gradeSubmission = async (userId, submissionId, { marksObtained, feedback }) => {
  const submission = await prisma.submission.findUnique({
    where: { id: Number(submissionId) },
    include: { assignment: true, student: { include: { user: true } } },
  });
  if (!submission) throw AppError.notFound('Submission not found');
  if (submission.assignment.subjectId) {
    await assertSubjectOwnership(userId, submission.assignment.subjectId);
  }

  const marks = Number(marksObtained);
  if (Number.isNaN(marks) || marks < 0) throw AppError.badRequest('Marks must be a positive number');
  if (marks > submission.assignment.maxMarks) {
    throw AppError.badRequest(`Marks cannot exceed ${submission.assignment.maxMarks}`);
  }

  const updated = await prisma.submission.update({
    where: { id: submission.id },
    data: {
      marksObtained: marks,
      feedback: feedback ?? null,
      status: 'GRADED',
      gradedAt: new Date(),
    },
    include: { assignment: true, student: { include: { user: true } } },
  });

  await prisma.notification.create({
    data: {
      userId: updated.student.userId,
      title: 'Submission graded',
      message: `${updated.assignment.title}: ${marks}/${updated.assignment.maxMarks}.`,
      type: 'MARKS',
    },
  });

  return submissionDto(updated);
};

export const createQuiz = async (userId, payload) => {
  await assertSubjectOwnership(userId, payload.subjectId);

  const questions = payload.questions ?? [];
  for (const q of questions) {
    if (!Array.isArray(q.options) || q.options.length < 2) {
      throw AppError.badRequest('Every question needs at least 2 options');
    }
    if (q.correctOptionIndex < 0 || q.correctOptionIndex >= q.options.length) {
      throw AppError.badRequest(`correctOptionIndex out of range for question "${q.question}"`);
    }
  }

  const quiz = await prisma.quiz.create({
    data: {
      subjectId: Number(payload.subjectId),
      title: payload.title,
      description: payload.description ?? null,
      maxMarks: Number(payload.maxMarks ?? questions.reduce((s, q) => s + (q.marks ?? 1), 0) ?? ACADEMIC_RULES.QUIZ_MAX),
      durationMinutes: Number(payload.durationMinutes ?? 15),
      scheduledFor: payload.scheduledFor ? new Date(payload.scheduledFor) : null,
      createdById: userId,
      questions: {
        create: questions.map((q, i) => ({
          question: q.question,
          options: q.options,
          correctOptionIndex: Number(q.correctOptionIndex),
          marks: Number(q.marks ?? 1),
          order: i,
        })),
      },
    },
    include: { subject: true, _count: { select: { questions: true } } },
  });

  return { ...quizDto(quiz), questionsCount: quiz._count.questions };
};

/** Manual override of a quiz score (teacher correction after auto-grading). */
export const setQuizScore = async (userId, quizId, { studentId, marksObtained }) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: Number(quizId) } });
  if (!quiz) throw AppError.notFound('Quiz not found');
  await assertSubjectOwnership(userId, quiz.subjectId);

  const marks = Number(marksObtained);
  if (Number.isNaN(marks) || marks < 0) throw AppError.badRequest('Marks cannot be negative');
  if (marks > quiz.maxMarks) throw AppError.badRequest(`Marks cannot exceed ${quiz.maxMarks}`);

  const profile = await resolveStudentProfile(studentId);
  const attempt = await prisma.quizAttempt.upsert({
    where: { quizId_studentId: { quizId: quiz.id, studentId: profile.id } },
    update: { score: marks },
    create: { quizId: quiz.id, studentId: profile.id, answers: [], score: marks, maxScore: quiz.maxMarks },
  });

  return { ...quizDto(quiz, attempt, profile.userId), marksObtained: marks };
};

/** Internal marks - components must total exactly 20, per the academic spec. */
export const setInternalMarks = async (userId, payload) => {
  await assertSubjectOwnership(userId, payload.subjectId);

  const components = payload.components ?? [];
  const check = validateInternalTotal(components);
  if (!check.valid) throw AppError.badRequest(check.message, [{ field: 'components', message: check.message }]);

  for (const c of components) {
    if (c.marks < 0 || c.marks > c.maxMarks) {
      throw AppError.badRequest(`Component "${c.name}" has marks outside 0-${c.maxMarks}`);
    }
  }

  const profile = await resolveStudentProfile(payload.studentId);
  const total = components.reduce((s, c) => s + (c.marks || 0), 0);

  const row = await prisma.internalMark.upsert({
    where: {
      studentId_subjectId_semester: {
        studentId: profile.id,
        subjectId: Number(payload.subjectId),
        semester: Number(payload.semester ?? profile.semester),
      },
    },
    update: { components, total, maxTotal: ACADEMIC_RULES.INTERNAL_MAX },
    create: {
      studentId: profile.id,
      subjectId: Number(payload.subjectId),
      semester: Number(payload.semester ?? profile.semester),
      components,
      total,
      maxTotal: ACADEMIC_RULES.INTERNAL_MAX,
    },
  });

  return { ...internalDto(row), studentId: profile.userId };
};

export const setExamMarks = async (userId, payload) => {
  await assertSubjectOwnership(userId, payload.subjectId);

  const external = Number(payload.externalMarks);
  if (Number.isNaN(external) || external < 0 || external > ACADEMIC_RULES.ENDSEM_MAX) {
    throw AppError.badRequest(`End-semester marks must be between 0 and ${ACADEMIC_RULES.ENDSEM_MAX}`);
  }

  const profile = await resolveStudentProfile(payload.studentId);
  const subject = await prisma.subject.findUnique({ where: { id: Number(payload.subjectId) } });

  const internal = await prisma.internalMark.findFirst({
    where: { studentId: profile.id, subjectId: subject.id },
  });
  const attempts = await prisma.quizAttempt.findMany({
    where: { studentId: profile.id, quiz: { subjectId: subject.id } },
    include: { quiz: true },
  });
  const best = calculateBestTwoQuizzes(attempts.map((a) => ({ marksObtained: a.score, maxMarks: a.quiz.maxMarks })));

  const total = round2(best.countedMarks + (internal?.total ?? 0) + external);
  const gradePoint = getGradePoint(total);

  const row = await prisma.examResult.upsert({
    where: {
      studentId_subjectId_semester: {
        studentId: profile.id,
        subjectId: subject.id,
        semester: Number(payload.semester ?? profile.semester),
      },
    },
    update: {
      externalMarks: external,
      internalMarks: internal?.total ?? 0,
      quizTotal: best.countedMarks,
      total,
      grade: getGradeLabel(total),
      gradePoint,
      publishedAt: new Date(),
    },
    create: {
      studentId: profile.id,
      subjectId: subject.id,
      semester: Number(payload.semester ?? profile.semester),
      externalMarks: external,
      internalMarks: internal?.total ?? 0,
      quizTotal: best.countedMarks,
      total,
      grade: getGradeLabel(total),
      gradePoint,
      publishedAt: new Date(),
    },
  });

  return {
    subjectId: subject.id,
    studentId: profile.userId,
    maxMarks: ACADEMIC_RULES.ENDSEM_MAX,
    marksObtained: row.externalMarks,
    total,
    grade: row.grade,
    gradePoint: row.gradePoint,
  };
};

export const setLabMarks = async (userId, payload) => {
  await assertSubjectOwnership(userId, payload.subjectId);

  const components = payload.components ?? [];
  for (const c of components) {
    if (c.marks < 0 || c.marks > c.maxMarks) {
      throw AppError.badRequest(`Component "${c.name}" has marks outside 0-${c.maxMarks}`);
    }
  }

  const profile = await resolveStudentProfile(payload.studentId);
  const totals = calculateLabTotal(components);

  const row = await prisma.labMark.upsert({
    where: { studentId_subjectId: { studentId: profile.id, subjectId: Number(payload.subjectId) } },
    update: { components, total: totals.total, maxTotal: totals.max },
    create: {
      studentId: profile.id,
      subjectId: Number(payload.subjectId),
      components,
      total: totals.total,
      maxTotal: totals.max,
    },
  });

  return { ...labMarkDto(row), studentId: profile.userId, percentage: totals.percentage };
};

export const createNote = async (userId, payload, file) => {
  await assertSubjectOwnership(userId, payload.subjectId);
  const stored = file ? await saveFile(file, 'notes') : null;

  const note = await prisma.note.create({
    data: {
      subjectId: Number(payload.subjectId),
      title: payload.title,
      module: payload.module ?? null,
      description: payload.description ?? null,
      fileUrl: stored ? stored.url : payload.fileUrl ?? null,
      fileType: file ? (file.originalname.split('.').pop() ?? '').toLowerCase() : payload.fileType ?? 'pdf',
      sizeLabel: file ? `${(file.size / (1024 * 1024)).toFixed(1)} MB` : payload.size ?? null,
      pages: payload.pages ? Number(payload.pages) : null,
      uploadedById: userId,
    },
    include: { subject: true },
  });

  return noteDto(note);
};

export const createNotice = async (userId, payload) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });

  const notice = await prisma.notice.create({
    data: {
      title: payload.title,
      content: payload.content,
      category: payload.category ?? 'General',
      priority: String(payload.priority ?? 'MEDIUM').toUpperCase(),
      authorId: userId,
      authorName: payload.author ?? user?.fullName ?? 'Faculty',
    },
    include: { author: true },
  });

  // Fan out an in-app notification to every student of this teacher's subjects.
  const students = await prisma.studentProfile.findMany({
    where: { enrollments: { some: { subject: { teacherId: userId } } } },
    select: { userId: true },
  });
  if (students.length) {
    await prisma.notification.createMany({
      data: students.map((s) => ({
        userId: s.userId,
        title: payload.title,
        message: payload.content.slice(0, 140),
        type: 'NOTICE',
      })),
    });
  }

  return noticeDto(notice);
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
    take: 50,
  });
  return notices.map(noticeDto);
};

export const getNotes = async (userId, filters = {}) => {
  const notes = await prisma.note.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
      ...(filters.search ? { title: { contains: filters.search, mode: 'insensitive' } } : {}),
    },
    include: { subject: true },
    orderBy: { createdAt: 'desc' },
  });
  return notes.map(noteDto);
};

export const getSyllabus = async (userId, subjectId) => {
  await assertSubjectOwnership(userId, subjectId);
  const modules = await prisma.syllabusModule.findMany({ where: { subjectId: Number(subjectId) } });
  return syllabusDto(Number(subjectId), modules);
};

export const setSyllabus = async (userId, subjectId, modules) => {
  await assertSubjectOwnership(userId, subjectId);
  await prisma.$transaction(async (tx) => {
    await tx.syllabusModule.deleteMany({ where: { subjectId: Number(subjectId) } });
    if (modules.length) {
      await tx.syllabusModule.createMany({
        data: modules.map((m, i) => ({
          subjectId: Number(subjectId),
          title: m.title,
          topics: m.topics ?? [],
          completion: Number(m.completion ?? 0),
          order: Number(m.order ?? i),
        })),
      });
    }
  });
  const rows = await prisma.syllabusModule.findMany({ where: { subjectId: Number(subjectId) } });
  return syllabusDto(Number(subjectId), rows);
};

export const getExams = async (userId, filters = {}) => {
  const exams = await prisma.exam.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
    },
    include: { subject: true },
    orderBy: { date: 'asc' },
  });
  return exams.map(examDto);
};

export const createExam = async (userId, payload) => {
  await assertSubjectOwnership(userId, payload.subjectId);
  const exam = await prisma.exam.create({
    data: {
      subjectId: Number(payload.subjectId),
      title: payload.title,
      date: new Date(payload.date),
      startTime: payload.startTime ?? null,
      endTime: payload.endTime ?? null,
      venue: payload.venue ?? null,
      maxMarks: Number(payload.maxMarks ?? 50),
      type: String(payload.type ?? 'THEORY').toUpperCase(),
      status: String(payload.status ?? 'UPCOMING').toUpperCase(),
    },
    include: { subject: true },
  });
  return examDto(exam);
};

export const getQuizzes = async (userId, filters = {}) => {
  const quizzes = await prisma.quiz.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
    },
    include: {
      subject: true,
      _count: { select: { questions: true, attempts: true } },
      attempts: filters.studentId
        ? { where: { student: { userId: Number(filters.studentId) } } }
        : false,
    },
    orderBy: { id: 'asc' },
  });

  return quizzes.map((q) => ({
    ...quizDto(q, Array.isArray(q.attempts) ? q.attempts[0] ?? null : null, filters.studentId ?? null),
    questionsCount: q._count.questions,
    attemptsCount: q._count.attempts,
  }));
};

export const getInternals = async (userId, filters = {}) => {
  const rows = await prisma.internalMark.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
      ...(filters.studentId ? { student: { userId: Number(filters.studentId) } } : {}),
    },
    include: { student: true },
  });
  return rows.map(internalDto);
};

export const getLabMarks = async (userId, filters = {}) => {
  const rows = await prisma.labMark.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
      ...(filters.studentId ? { student: { userId: Number(filters.studentId) } } : {}),
    },
    include: { student: true },
  });
  return rows.map(labMarkDto);
};

export const getExamResults = async (userId, filters = {}) => {
  const rows = await prisma.examResult.findMany({
    where: {
      ...(filters.subjectId ? { subjectId: Number(filters.subjectId) } : { subject: { teacherId: userId } }),
      ...(filters.studentId ? { student: { userId: Number(filters.studentId) } } : {}),
    },
    include: { student: true },
  });
  return rows.map((r) => ({
    subjectId: r.subjectId,
    studentId: r.student.userId,
    maxMarks: 50,
    marksObtained: r.externalMarks,
    total: r.total,
    grade: r.grade,
    gradePoint: r.gradePoint,
  }));
};

export default {
  getTeacher,
  getDashboard,
  getSubjects,
  createSubject,
  updateSubject,
  deleteSubject,
  getStudents,
  getAttendance,
  bulkAttendance,
  reconcileAttendance,
  createAssignment,
  getAssignments,
  getSubmissions,
  gradeSubmission,
  createQuiz,
  setQuizScore,
  setInternalMarks,
  setExamMarks,
  setLabMarks,
  createNote,
  createNotice,
  getNotices,
  getNotes,
  getSyllabus,
  setSyllabus,
  getExams,
  createExam,
  getQuizzes,
  getInternals,
  getLabMarks,
  getExamResults,
  calculateAttendance,
};
