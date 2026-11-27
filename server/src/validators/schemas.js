import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const subjectParam = z.object({ subjectId: z.coerce.number().int().positive() });

const pagination = {
  limit: z.coerce.number().int().min(1).max(200).optional(),
  page: z.coerce.number().int().min(1).optional(),
};

const filters = {
  subjectId: z.coerce.number().int().positive().optional(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  studentId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().min(1).max(100).optional(),
  type: z.enum(['theory', 'lab', 'THEORY', 'LAB']).optional(),
  category: z.string().trim().max(50).optional(),
  status: z.string().trim().max(20).optional(),
  from: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  to: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  all: z.enum(['true', 'false']).optional(),
};

// ---------------------------------------------------------------- auth
export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email, roll number or employee id is required').max(120),
  password: z.string().min(1, 'Password is required').max(200),
  role: z.enum(['student', 'teacher', 'admin', 'STUDENT', 'TEACHER', 'ADMIN']).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(200)
      .regex(/[A-Za-z]/, 'New password must contain a letter')
      .regex(/[0-9]/, 'New password must contain a number'),
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must be different from the current one',
    path: ['newPassword'],
  });

// ---------------------------------------------------------------- student
export const studentQuerySchema = z.object(filters);
export const idParamSchema = idParam;
export const subjectParamSchema = subjectParam;

export const submitAssignmentSchema = z.object({
  remarks: z.string().trim().max(500).optional(),
});

export const quizAttemptSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.coerce.number().int().positive(),
        selectedOptionIndex: z.coerce.number().int().min(0),
      }),
    )
    .min(1, 'At least one answer is required'),
});

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(3).max(120).optional(),
    phone: z.string().trim().regex(/^[0-9+\-\s()]{6,20}$/, 'Invalid phone number').optional(),
    avatarUrl: z.string().trim().url().max(300).optional(),
    section: z.string().trim().max(10).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

// ---------------------------------------------------------------- teacher
export const subjectCreateSchema = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(3).max(120),
  credits: z.coerce.number().int().min(1).max(10),
  semester: z.coerce.number().int().min(1).max(8),
  department: z.string().trim().max(80).optional(),
  type: z.enum(['theory', 'lab', 'THEORY', 'LAB']).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  syllabusUrl: z.string().trim().max(300).optional(),
});

export const subjectUpdateSchema = subjectCreateSchema.partial();

export const bulkAttendanceSchema = z.object({
  subjectId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  sessionSlot: z.coerce.number().int().min(1).max(10).optional(),
  records: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'present', 'absent', 'late']),
      }),
    )
    .min(1),
});

export const attendanceAggregateSchema = z
  .object({
    subjectId: z.coerce.number().int().positive(),
    studentId: z.coerce.number().int().positive(),
    totalClasses: z.coerce.number().int().min(1).max(300),
    attendedClasses: z.coerce.number().int().min(0),
  })
  .refine((v) => v.attendedClasses <= v.totalClasses, {
    message: 'Attended classes cannot exceed total classes',
    path: ['attendedClasses'],
  });

export const assignmentCreateSchema = z.object({
  subjectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(3).max(2000),
  maxMarks: z.coerce.number().positive().max(100),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'deadline must be a date'),
  fileUrl: z.string().trim().max(300).optional(),
});

export const gradeSubmissionSchema = z.object({
  marksObtained: z.coerce.number().min(0),
  feedback: z.string().trim().max(1000).optional(),
});

export const quizCreateSchema = z.object({
  subjectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(300).optional(),
  maxMarks: z.coerce.number().positive().max(100).optional(),
  durationMinutes: z.coerce.number().int().min(1).max(180).optional(),
  scheduledFor: z.string().datetime({ offset: true }).optional(),
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(3).max(500),
        options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
        correctOptionIndex: z.coerce.number().int().min(0),
        marks: z.coerce.number().positive().max(20).optional(),
      }),
    )
    .min(1, 'A quiz needs at least one question'),
});

export const quizScoreSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  marksObtained: z.coerce.number().min(0),
});

const componentSchema = z.object({
  name: z.string().trim().min(1).max(60),
  maxMarks: z.coerce.number().positive().max(100),
  marks: z.coerce.number().min(0),
});

export const internalMarksSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  components: z.array(componentSchema).min(1),
});

export const examMarksSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  externalMarks: z.coerce.number().min(0).max(50),
});

export const labMarksSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  components: z.array(componentSchema).min(1),
});

export const noteCreateSchema = z.object({
  subjectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(3).max(150),
  module: z.string().trim().max(60).optional(),
  description: z.string().trim().max(1000).optional(),
  fileUrl: z.string().trim().max(300).optional(),
  fileType: z.string().trim().max(10).optional(),
  size: z.string().trim().max(20).optional(),
  pages: z.coerce.number().int().min(1).max(5000).optional(),
});

export const noticeCreateSchema = z.object({
  title: z.string().trim().min(3).max(150),
  content: z.string().trim().min(3).max(3000),
  category: z.string().trim().max(50).optional(),
  priority: z.enum(['low', 'medium', 'high', 'LOW', 'MEDIUM', 'HIGH']).optional(),
  author: z.string().trim().max(120).optional(),
});

export const examCreateSchema = z.object({
  subjectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(3).max(150),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().trim().max(20).optional(),
  endTime: z.string().trim().max(20).optional(),
  venue: z.string().trim().max(80).optional(),
  maxMarks: z.coerce.number().positive().max(200).optional(),
  type: z.enum(['theory', 'lab', 'internal', 'THEORY', 'LAB', 'INTERNAL']).optional(),
  status: z.enum(['upcoming', 'completed', 'UPCOMING', 'COMPLETED']).optional(),
});

export const syllabusSchema = z.object({
  modules: z.array(
    z.object({
      title: z.string().trim().min(3).max(150),
      topics: z.array(z.string().trim().min(1).max(150)).default([]),
      completion: z.coerce.number().int().min(0).max(100).optional(),
      order: z.coerce.number().int().min(0).optional(),
    }),
  ),
});

export default {
  loginSchema,
  changePasswordSchema,
  studentQuerySchema,
  idParamSchema,
  submitAssignmentSchema,
  quizAttemptSchema,
  updateProfileSchema,
  subjectCreateSchema,
  subjectUpdateSchema,
  bulkAttendanceSchema,
  attendanceAggregateSchema,
  assignmentCreateSchema,
  gradeSubmissionSchema,
  quizCreateSchema,
  quizScoreSchema,
  internalMarksSchema,
  examMarksSchema,
  labMarksSchema,
  noteCreateSchema,
  noticeCreateSchema,
  examCreateSchema,
  syllabusSchema,
  pagination,
};
