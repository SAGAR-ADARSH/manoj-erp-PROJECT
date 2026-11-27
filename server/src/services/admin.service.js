import bcrypt from 'bcryptjs';
import { parse } from 'csv-parse/sync';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import AppError from '../utils/AppError.js';
import { initials, noticeDto, studentDto, subjectDto, teacherDto } from './dto.js';

export const DEFAULT_IMPORT_PASSWORD = '1234';
const ACADEMIC_YEAR = '2024-2025';

// ------------------------------------------------------------------ dashboard
export const getDashboard = async () => {
  const [students, teachers, admins, subjects, enrollments, activeUsers, notices, submissions] =
    await Promise.all([
      prisma.user.count({ where: { role: 'STUDENT' } }),
      prisma.user.count({ where: { role: 'TEACHER' } }),
      prisma.user.count({ where: { role: 'ADMIN' } }),
      prisma.subject.count(),
      prisma.enrollment.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.notice.findMany({ orderBy: { createdAt: 'desc' }, take: 5, include: { author: true } }),
      prisma.submission.count(),
    ]);

  const bySemester = await prisma.studentProfile.groupBy({
    by: ['semester'],
    _count: { _all: true },
    orderBy: { semester: 'asc' },
  });

  return {
    kpis: {
      totalStudents: students,
      totalFaculty: teachers,
      totalAdmins: admins,
      totalSubjects: subjects,
      activeEnrollments: enrollments,
      activeUsers,
      totalSubmissions: submissions,
    },
    studentsBySemester: bySemester.map((row) => ({ semester: row.semester, count: row._count._all })),
    recentNotices: notices.map(noticeDto),
  };
};

// ---------------------------------------------------------------------- users
const userRow = (user) => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  role: user.role.toLowerCase(),
  isActive: user.isActive,
  phone: user.phone,
  createdAt: user.createdAt,
  rollNumber: user.studentProfile?.rollNumber ?? null,
  semester: user.studentProfile?.semester ?? null,
  section: user.studentProfile?.section ?? null,
  department: user.studentProfile?.department ?? user.teacherProfile?.department ?? null,
  batchYear: user.studentProfile?.batchYear ?? null,
  employeeId: user.teacherProfile?.employeeId ?? null,
  designation: user.teacherProfile?.designation ?? null,
  avatar: initials(user.fullName),
});

export const listUsers = async ({ role, search, isActive, page = 1, limit = 100 } = {}) => {
  const where = {
    ...(role ? { role: String(role).toUpperCase() } : {}),
    ...(isActive === 'true' || isActive === true ? { isActive: true } : {}),
    ...(isActive === 'false' || isActive === false ? { isActive: false } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { fullName: { contains: search, mode: 'insensitive' } },
            { studentProfile: { rollNumber: { contains: search, mode: 'insensitive' } } },
            { teacherProfile: { employeeId: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const take = Math.min(Number(limit) || 100, 500);
  const skip = Math.max((Number(page) || 1) - 1, 0) * take;

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: { studentProfile: true, teacherProfile: true },
      orderBy: [{ role: 'asc' }, { id: 'asc' }],
      take,
      skip,
    }),
  ]);

  return { total, page: Number(page) || 1, limit: take, users: users.map(userRow) };
};

/**
 * Create one STUDENT or TEACHER account. The user row and its profile row are
 * written in a single transaction, so a failure never leaves a half account.
 */
export const createUser = async (payload) => {
  const role = String(payload.role).toUpperCase();
  if (!['STUDENT', 'TEACHER'].includes(role)) {
    throw AppError.badRequest('role must be STUDENT or TEACHER');
  }

  const email = String(payload.email).trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw AppError.conflict(`An account with ${email} already exists`);

  const passwordHash = await bcrypt.hash(payload.password || DEFAULT_IMPORT_PASSWORD, env.bcryptRounds);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          role,
          fullName: payload.fullName,
          phone: payload.phone ?? null,
          avatarUrl: payload.avatarUrl ?? null,
        },
      });

      if (role === 'STUDENT') {
        await tx.studentProfile.create({
          data: {
            userId: created.id,
            rollNumber: payload.rollNumber,
            department: payload.department ?? 'Computer Applications',
            semester: Number(payload.semester ?? 1),
            section: payload.section ?? null,
            batchYear: payload.batchYear ?? '2024-26',
            program: payload.program ?? 'MCA',
          },
        });
      } else {
        await tx.teacherProfile.create({
          data: {
            userId: created.id,
            employeeId: payload.employeeId,
            department: payload.department ?? 'Computer Applications',
            designation: payload.designation ?? 'Assistant Professor',
          },
        });
      }

      return tx.user.findUnique({
        where: { id: created.id },
        include: { studentProfile: true, teacherProfile: true },
      });
    });

    return {
      user: userRow(user),
      publicUser: role === 'STUDENT' ? studentDto({ ...user.studentProfile, user }) : teacherDto(user),
      passwordWasDefaulted: !payload.password,
    };
  } catch (err) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'unique field';
      throw AppError.conflict(`Duplicate value for ${target}`);
    }
    throw err;
  }
};

export const setUserStatus = async (userId, isActive) => {
  const id = Number(userId);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw AppError.notFound('User not found');

  if (user.role === 'ADMIN' && isActive === false) {
    const admins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
    if (admins <= 1) throw AppError.badRequest('Cannot disable the last active administrator');
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { isActive: Boolean(isActive) },
    include: { studentProfile: true, teacherProfile: true },
  });

  return userRow(updated);
};

// --------------------------------------------------------------- CSV import
const CSV_ALIASES = {
  email: ['email', 'emailaddress', 'mail'],
  fullName: ['fullname', 'name', 'studentname', 'teachername'],
  rollNumber: ['rollnumber', 'rollno', 'roll', 'enrollmentno'],
  employeeId: ['employeeid', 'empid', 'facultyid', 'staffid'],
  department: ['department', 'dept'],
  semester: ['semester', 'sem'],
  section: ['section', 'sec'],
  batchYear: ['batchyear', 'batch', 'year'],
  designation: ['designation', 'title'],
  phone: ['phone', 'mobile', 'contact'],
  password: ['password', 'pwd'],
};

const normaliseRow = (row) => {
  const lower = {};
  for (const [key, value] of Object.entries(row)) {
    lower[String(key).trim().toLowerCase().replace(/[\s_-]+/g, '')] = typeof value === 'string' ? value.trim() : value;
  }
  const pick = (field) => {
    for (const alias of CSV_ALIASES[field]) {
      if (lower[alias] !== undefined && lower[alias] !== '') return lower[alias];
    }
    return undefined;
  };
  return {
    email: pick('email'),
    fullName: pick('fullName'),
    rollNumber: pick('rollNumber'),
    employeeId: pick('employeeId'),
    department: pick('department'),
    semester: pick('semester'),
    section: pick('section'),
    batchYear: pick('batchYear'),
    designation: pick('designation'),
    phone: pick('phone'),
    password: pick('password'),
  };
};

/**
 * Bulk provisioning from a CSV buffer.
 * Valid rows are inserted inside one transaction; invalid rows and duplicates
 * are reported back instead of aborting the whole import.
 */
export const importUsersCsv = async (buffer, requestedRole) => {
  if (!buffer || !buffer.length) throw AppError.badRequest('An empty CSV file was uploaded');

  let rows;
  try {
    rows = parse(buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: true,
    });
  } catch (err) {
    throw AppError.badRequest(`Could not parse the CSV: ${err.message}`);
  }

  if (!rows.length) throw AppError.badRequest('The CSV has no data rows');

  const headerKeys = Object.keys(rows[0]).map((k) => k.trim().toLowerCase().replace(/[\s_-]+/g, ''));
  const detectedRole = headerKeys.some((h) => CSV_ALIASES.employeeId.includes(h)) ? 'TEACHER' : 'STUDENT';
  const role = String(requestedRole || detectedRole).toUpperCase();

  if (!['STUDENT', 'TEACHER'].includes(role)) {
    throw AppError.badRequest('role must be STUDENT or TEACHER');
  }

  const errors = [];
  const skipped = [];
  const candidates = [];

  const seenEmails = new Set();
  const seenIds = new Set();

  rows.forEach((raw, index) => {
    const rowNumber = index + 2; // header is row 1
    const row = normaliseRow(raw);

    if (!row.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) {
      errors.push({ row: rowNumber, email: row.email ?? null, message: 'Valid email is required' });
      return;
    }
    if (!row.fullName || row.fullName.length < 3) {
      errors.push({ row: rowNumber, email: row.email, message: 'fullName is required (min 3 characters)' });
      return;
    }
    if (role === 'STUDENT' && !row.rollNumber) {
      errors.push({ row: rowNumber, email: row.email, message: 'rollNumber is required for students' });
      return;
    }
    if (role === 'TEACHER' && !row.employeeId) {
      errors.push({ row: rowNumber, email: row.email, message: 'employeeId is required for teachers' });
      return;
    }
    if (role === 'STUDENT' && row.semester !== undefined && !/^[1-8]$/.test(String(row.semester))) {
      errors.push({ row: rowNumber, email: row.email, message: 'semester must be 1-8' });
      return;
    }

    const email = row.email.toLowerCase();
    const uniqueId = role === 'STUDENT' ? row.rollNumber : row.employeeId;
    if (seenEmails.has(email)) {
      skipped.push({ row: rowNumber, email, reason: 'duplicate email in file' });
      return;
    }
    if (seenIds.has(uniqueId)) {
      skipped.push({ row: rowNumber, email, reason: 'duplicate id in file' });
      return;
    }
    seenEmails.add(email);
    seenIds.add(uniqueId);

    candidates.push({ rowNumber, role, ...row, email, uniqueId });
  });

  // Drop rows that already exist in the database.
  if (candidates.length) {
    const existingUsers = await prisma.user.findMany({
      where: { email: { in: candidates.map((c) => c.email) } },
      select: { email: true },
    });
    const existingRolls = await prisma.studentProfile.findMany({
      where: { rollNumber: { in: candidates.filter((c) => c.role === 'STUDENT').map((c) => c.uniqueId) } },
      select: { rollNumber: true },
    });
    const existingEmployees = await prisma.teacherProfile.findMany({
      where: { employeeId: { in: candidates.filter((c) => c.role === 'TEACHER').map((c) => c.uniqueId) } },
      select: { employeeId: true },
    });

    const takenEmails = new Set(existingUsers.map((u) => u.email));
    const takenIds = new Set([
      ...existingRolls.map((r) => r.rollNumber),
      ...existingEmployees.map((e) => e.employeeId),
    ]);

    for (let i = candidates.length - 1; i >= 0; i -= 1) {
      const candidate = candidates[i];
      if (takenEmails.has(candidate.email) || takenIds.has(candidate.uniqueId)) {
        skipped.push({ row: candidate.rowNumber, email: candidate.email, reason: 'already exists' });
        candidates.splice(i, 1);
      }
    }
  }

  const passwordHash = await bcrypt.hash(DEFAULT_IMPORT_PASSWORD, env.bcryptRounds);

  let created = [];
  if (candidates.length) {
    created = await prisma.$transaction(
      candidates.map((candidate) =>
        prisma.user.create({
          data: {
            email: candidate.email,
            passwordHash: candidate.password
              ? bcrypt.hashSync(candidate.password, env.bcryptRounds)
              : passwordHash,
            role: candidate.role,
            fullName: candidate.fullName,
            phone: candidate.phone ?? null,
            ...(candidate.role === 'STUDENT'
              ? {
                  studentProfile: {
                    create: {
                      rollNumber: candidate.uniqueId,
                      department: candidate.department ?? 'Computer Applications',
                      semester: Number(candidate.semester ?? 1),
                      section: candidate.section ?? null,
                      batchYear: candidate.batchYear ?? '2024-26',
                      program: 'MCA',
                    },
                  },
                }
              : {
                  teacherProfile: {
                    create: {
                      employeeId: candidate.uniqueId,
                      department: candidate.department ?? 'Computer Applications',
                      designation: candidate.designation ?? 'Assistant Professor',
                    },
                  },
                }),
          },
        }),
      ),
    );
  }

  return {
    role,
    totalRows: rows.length,
    createdCount: created.length,
    skippedCount: skipped.length,
    errorCount: errors.length,
    defaultPassword: DEFAULT_IMPORT_PASSWORD,
    created: created.map((u) => ({ id: u.id, email: u.email, fullName: u.fullName })),
    skipped,
    errors,
  };
};

// ------------------------------------------------------------------- subjects
export const listSubjects = async ({ search, semester, teacherId } = {}) => {
  const subjects = await prisma.subject.findMany({
    where: {
      ...(semester ? { semester: Number(semester) } : {}),
      ...(teacherId ? { teacherId: Number(teacherId) } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: { teacher: true, _count: { select: { enrollments: true, assignments: true } } },
    orderBy: [{ semester: 'asc' }, { id: 'asc' }],
  });

  return subjects.map((s) => ({
    ...subjectDto(s),
    studentsCount: s._count.enrollments,
    assignmentsCount: s._count.assignments,
  }));
};

export const createSubject = async (payload) => {
  const teacherId = payload.teacherId ? Number(payload.teacherId) : null;
  if (teacherId) {
    const teacher = await prisma.user.findUnique({ where: { id: teacherId } });
    if (!teacher || teacher.role !== 'TEACHER') {
      throw AppError.badRequest(`User ${teacherId} is not a teacher`);
    }
  }

  const subject = await prisma.subject.create({
    data: {
      code: payload.code,
      name: payload.name,
      credits: Number(payload.credits),
      semester: Number(payload.semester),
      department: payload.department ?? 'Computer Applications',
      type: String(payload.type ?? 'theory').toUpperCase(),
      color: payload.color ?? '#c8102e',
      syllabusUrl: payload.syllabusUrl ?? null,
      teacherId,
    },
    include: { teacher: true },
  });

  return subjectDto(subject);
};

export const assignTeacher = async (subjectId, teacherId) => {
  const subject = await prisma.subject.findUnique({ where: { id: Number(subjectId) } });
  if (!subject) throw AppError.notFound('Subject not found');

  if (teacherId === null || teacherId === undefined) {
    const cleared = await prisma.subject.update({
      where: { id: subject.id },
      data: { teacherId: null },
      include: { teacher: true },
    });
    return subjectDto(cleared);
  }

  const teacher = await prisma.user.findUnique({ where: { id: Number(teacherId) } });
  if (!teacher) throw AppError.notFound(`Teacher ${teacherId} not found`);
  if (teacher.role !== 'TEACHER') throw AppError.badRequest(`User ${teacherId} is not a teacher`);
  if (!teacher.isActive) throw AppError.badRequest('Cannot assign a disabled teacher');

  const updated = await prisma.subject.update({
    where: { id: subject.id },
    data: { teacherId: teacher.id },
    include: { teacher: true },
  });
  return subjectDto(updated);
};

// ---------------------------------------------------------------- enrollments
/**
 * Idempotent enrolment: either an explicit list of students, or everyone in a
 * semester. `skipDuplicates` makes re-running the same batch a no-op.
 */
export const bulkEnroll = async ({ subjectId, studentIds, semester, academicYear }) => {
  const subject = await prisma.subject.findUnique({ where: { id: Number(subjectId) } });
  if (!subject) throw AppError.notFound('Subject not found');

  const year = academicYear || ACADEMIC_YEAR;

  const students = await prisma.studentProfile.findMany({
    where: {
      ...(studentIds?.length ? { userId: { in: studentIds.map(Number) } } : {}),
      ...(semester ? { semester: Number(semester) } : {}),
      ...(!studentIds?.length && !semester ? { semester: subject.semester } : {}),
    },
    select: { id: true, userId: true, rollNumber: true },
  });

  if (!students.length) {
    throw AppError.badRequest('No students matched that selection');
  }

  const result = await prisma.enrollment.createMany({
    data: students.map((s) => ({ studentId: s.id, subjectId: subject.id, academicYear: year })),
    skipDuplicates: true,
  });

  const totalEnrolled = await prisma.enrollment.count({
    where: { subjectId: subject.id, academicYear: year },
  });

  return {
    subjectId: subject.id,
    subjectCode: subject.code,
    academicYear: year,
    matchedStudents: students.length,
    enrolledNow: result.count,
    alreadyEnrolled: students.length - result.count,
    totalEnrolled,
  };
};

// -------------------------------------------------------------------- notices
export const createNotice = async (adminId, payload) => {
  const admin = await prisma.user.findUnique({ where: { id: adminId } });

  const notice = await prisma.notice.create({
    data: {
      title: payload.title,
      content: payload.content,
      category: payload.category ?? 'General',
      priority: String(payload.priority ?? 'MEDIUM').toUpperCase(),
      authorId: adminId,
      authorName: payload.author ?? admin?.fullName ?? 'Administration',
    },
    include: { author: true },
  });

  // Institution-wide: every active user gets an in-app notification.
  const users = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
  if (users.length) {
    await prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        title: payload.title,
        message: payload.content.slice(0, 140),
        type: 'NOTICE',
      })),
    });
  }

  return noticeDto(notice);
};

export const deleteNotice = async (noticeId) => {
  const notice = await prisma.notice.findUnique({ where: { id: Number(noticeId) } });
  if (!notice) throw AppError.notFound('Notice not found');
  await prisma.notice.delete({ where: { id: notice.id } });
  return { deleted: true, id: notice.id };
};

export const listNotices = async ({ search, category } = {}) => {
  const notices = await prisma.notice.findMany({
    where: {
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { content: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: { author: true },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return notices.map(noticeDto);
};

export default {
  getDashboard,
  listUsers,
  createUser,
  setUserStatus,
  importUsersCsv,
  listSubjects,
  createSubject,
  assignTeacher,
  bulkEnroll,
  createNotice,
  deleteNotice,
  listNotices,
};
