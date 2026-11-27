/**
 * DTO mappers.
 *
 * The API's internal model (Prisma) and the browser's expectations differ:
 * the vanilla-JS frontend renders `subject.faculty`, `student.roll`,
 * `submission.fileName`, snake-free camelCase and `YYYY-MM-DD` dates. Every
 * response goes through a mapper here so the frontend keeps working untouched.
 */

export const fmtDate = (value) => {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
};

export const initials = (name = '') =>
  name
    .replace(/^(prof|dr|mr|ms|mrs)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'NA';

export const studentDto = (profile) => {
  if (!profile) return null;
  const user = profile.user ?? {};
  return {
    id: profile.userId,
    profileId: profile.id,
    name: user.fullName,
    roll: profile.rollNumber,
    email: user.email,
    role: 'student',
    semester: profile.semester,
    section: profile.section,
    department: profile.department,
    avatar: initials(user.fullName),
    program: profile.program,
    batch: profile.batchYear,
    phone: user.phone ?? null,
    avatarUrl: user.avatarUrl ?? null,
    cgpa: profile.cgpa ?? null,
  };
};

export const teacherDto = (user) => {
  if (!user) return null;
  return {
    id: user.id,
    name: user.fullName,
    email: user.email,
    role: 'teacher',
    dept: user.teacherProfile?.department ?? user.department ?? 'Computer Applications',
    designation: user.teacherProfile?.designation ?? null,
    employeeId: user.teacherProfile?.employeeId ?? null,
    avatar: initials(user.fullName),
    phone: user.phone ?? null,
  };
};

export const adminDto = (user) => {
  if (!user) return null;
  return {
    id: user.id,
    name: user.fullName,
    fullName: user.fullName,
    email: user.email,
    role: 'admin',
    dept: 'Administration',
    avatar: initials(user.fullName),
    phone: user.phone ?? null,
  };
};

export const subjectDto = (subject) => {
  if (!subject) return null;
  return {
    id: subject.id,
    code: subject.code,
    name: subject.name,
    faculty: subject.teacher?.fullName ?? 'Not assigned',
    teacherId: subject.teacherId ?? null,
    semester: subject.semester,
    credits: subject.credits,
    type: (subject.type ?? 'THEORY').toLowerCase(),
    color: subject.color,
    department: subject.department,
    syllabusUrl: subject.syllabusUrl ?? null,
  };
};

/** One row per subject, aggregated from per-session attendance records. */
export const attendanceDto = ({ subjectId, studentId, totalClasses, attendedClasses }) => ({
  subjectId,
  studentId,
  totalClasses,
  attendedClasses,
  percentage: totalClasses ? Math.round((attendedClasses / totalClasses) * 100 * 100) / 100 : 0,
});

export const quizDto = (quiz, attempt = null, studentId = null) => ({
  id: quiz.id,
  studentId: studentId ?? attempt?.studentId ?? null,
  subjectId: quiz.subjectId,
  title: quiz.title,
  maxMarks: quiz.maxMarks,
  marksObtained: attempt?.score ?? null,
  date: fmtDate(attempt?.submittedAt ?? quiz.scheduledFor ?? quiz.createdAt),
  description: quiz.description ?? null,
  attempted: Boolean(attempt),
});

export const internalDto = (row) => ({
  subjectId: row.subjectId,
  studentId: row.student?.userId ?? row.studentId,
  total: row.maxTotal,
  components: row.components,
  assignmentTotal: row.assignmentTotal,
  quizTotal: row.quizTotal,
  obtained: row.total,
});

export const labMarkDto = (row) => ({
  subjectId: row.subjectId,
  studentId: row.student?.userId ?? row.studentId,
  components: row.components,
  total: row.total,
  maxTotal: row.maxTotal,
});

export const endSemDto = (row) => ({
  subjectId: row.subjectId,
  studentId: row.student?.userId ?? row.studentId,
  maxMarks: 50,
  marksObtained: row.externalMarks ?? null,
});

export const assignmentDto = (assignment, extra = {}) => ({
  id: assignment.id,
  subjectId: assignment.subjectId,
  subjectName: assignment.subject?.name ?? null,
  subjectCode: assignment.subject?.code ?? null,
  title: assignment.title,
  description: assignment.description,
  maxMarks: assignment.maxMarks,
  deadline: fmtDate(assignment.deadline),
  createdAt: fmtDate(assignment.createdAt),
  fileUrl: assignment.fileUrl ?? null,
  status: extra.status ?? 'pending',
  submissionsCount: assignment._count?.submissions ?? extra.submissionsCount ?? 0,
  mySubmission: extra.mySubmission ?? null,
});

export const submissionDto = (submission) => ({
  id: submission.id,
  assignmentId: submission.assignmentId,
  studentId: submission.student?.userId ?? submission.studentId,
  studentName: submission.student?.user?.fullName ?? null,
  studentRoll: submission.student?.rollNumber ?? null,
  fileName: submission.fileName ?? null,
  fileUrl: submission.fileUrl ?? null,
  remarks: submission.remarks ?? null,
  submittedAt: fmtDate(submission.submittedAt),
  status: (submission.status ?? 'SUBMITTED').toLowerCase(),
  marks: submission.marksObtained ?? null,
  feedback: submission.feedback ?? null,
  gradedAt: fmtDate(submission.gradedAt),
  maxMarks: submission.assignment?.maxMarks ?? null,
  assignmentTitle: submission.assignment?.title ?? null,
});

export const examDto = (exam) => ({
  id: exam.id,
  subjectId: exam.subjectId,
  subjectName: exam.subject?.name ?? null,
  title: exam.title,
  date: fmtDate(exam.date),
  time: exam.startTime && exam.endTime ? `${exam.startTime} - ${exam.endTime}` : exam.startTime ?? null,
  venue: exam.venue ?? null,
  maxMarks: exam.maxMarks,
  type: (exam.type ?? 'THEORY').toLowerCase(),
  status: (exam.status ?? 'UPCOMING').toLowerCase(),
});

export const noticeDto = (notice) => ({
  id: notice.id,
  title: notice.title,
  content: notice.content,
  date: fmtDate(notice.createdAt),
  category: notice.category,
  priority: (notice.priority ?? 'MEDIUM').toLowerCase(),
  author: notice.authorName ?? notice.author?.fullName ?? 'Academic Office',
});

export const noteDto = (note) => ({
  id: note.id,
  subjectId: note.subjectId,
  subjectName: note.subject?.name ?? null,
  title: note.title,
  module: note.module ?? null,
  description: note.description ?? null,
  fileUrl: note.fileUrl ?? null,
  fileType: note.fileType ?? null,
  size: note.sizeLabel ?? null,
  date: fmtDate(note.createdAt),
  pages: note.pages ?? null,
});

export const notificationDto = (n) => ({
  id: n.id,
  title: n.title,
  message: n.message,
  type: (n.type ?? 'NOTICE').toLowerCase(),
  read: n.isRead,
  time: relativeTime(n.createdAt),
});

export const syllabusDto = (subjectId, modules = []) => ({
  subjectId,
  modules: modules
    .sort((a, b) => a.order - b.order)
    .map((m) => ({ id: m.id, title: m.title, topics: m.topics, completion: m.completion })),
});

/** "2 hours ago" style label used by the notification dropdown. */
export const relativeTime = (date) => {
  if (!date) return '';
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return fmtDate(date);
};

export default {
  fmtDate,
  initials,
  studentDto,
  teacherDto,
  adminDto,
  subjectDto,
  attendanceDto,
  quizDto,
  internalDto,
  labMarkDto,
  endSemDto,
  assignmentDto,
  submissionDto,
  examDto,
  noticeDto,
  noteDto,
  notificationDto,
  syllabusDto,
  relativeTime,
};
