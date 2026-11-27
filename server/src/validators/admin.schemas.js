import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });

export const adminUserQuerySchema = z.object({
  role: z.enum(['student', 'teacher', 'admin', 'STUDENT', 'TEACHER', 'ADMIN']).optional(),
  search: z.string().trim().max(100).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

const studentFields = {
  // Required only when role === STUDENT (enforced in superRefine below).
  rollNumber: z.string().trim().min(3).max(40).optional(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  section: z.string().trim().max(10).optional(),
  batchYear: z.string().trim().max(20).optional(),
  program: z.string().trim().max(40).optional(),
};

const teacherFields = {
  employeeId: z.string().trim().min(2).max(40),
  designation: z.string().trim().max(80).optional(),
};

export const createUserSchema = z
  .object({
    role: z.enum(['student', 'teacher', 'STUDENT', 'TEACHER']),
    email: z.string().trim().email().max(120),
    fullName: z.string().trim().min(3).max(120),
    password: z.string().min(6).max(100).optional(),
    phone: z.string().trim().max(20).optional(),
    department: z.string().trim().max(80).optional(),
    avatarUrl: z.string().trim().url().max(300).optional(),
    ...studentFields,
    ...teacherFields,
  })
  .superRefine((value, ctx) => {
    const role = value.role.toUpperCase();
    if (role === 'STUDENT' && !value.rollNumber) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rollNumber'], message: 'rollNumber is required for students' });
    }
    if (role === 'STUDENT' && value.semester === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['semester'], message: 'semester is required for students' });
    }
    if (role === 'TEACHER' && !value.employeeId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['employeeId'], message: 'employeeId is required for teachers' });
    }
  });

export const setUserStatusSchema = z.object({
  isActive: z.coerce.boolean(),
});

export const importCsvSchema = z.object({
  role: z.enum(['student', 'teacher', 'STUDENT', 'TEACHER']).optional(),
});

export const adminSubjectQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  teacherId: z.coerce.number().int().positive().optional(),
});

export const adminSubjectCreateSchema = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(3).max(120),
  credits: z.coerce.number().int().min(1).max(10),
  semester: z.coerce.number().int().min(1).max(8),
  department: z.string().trim().max(80).optional(),
  type: z.enum(['theory', 'lab', 'THEORY', 'LAB']).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  syllabusUrl: z.string().trim().max(300).optional(),
  teacherId: z.coerce.number().int().positive().nullable().optional(),
});

export const assignTeacherSchema = z.object({
  teacherId: z.coerce.number().int().positive().nullable(),
});

export const bulkEnrollSchema = z
  .object({
    subjectId: z.coerce.number().int().positive(),
    studentIds: z.array(z.coerce.number().int().positive()).max(500).optional(),
    semester: z.coerce.number().int().min(1).max(8).optional(),
    academicYear: z.string().trim().regex(/^\d{4}-\d{4}$/).optional(),
  })
  .refine((v) => Boolean(v.studentIds?.length || v.semester), {
    message: 'Provide studentIds or a semester',
    path: ['studentIds'],
  });

export const adminNoticeSchema = z.object({
  title: z.string().trim().min(3).max(150),
  content: z.string().trim().min(3).max(3000),
  category: z.string().trim().max(50).optional(),
  priority: z.enum(['low', 'medium', 'high', 'LOW', 'MEDIUM', 'HIGH']).optional(),
  author: z.string().trim().max(120).optional(),
});

export const adminNoticeQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(50).optional(),
});

export { idParam };

export default {
  adminUserQuerySchema,
  createUserSchema,
  setUserStatusSchema,
  importCsvSchema,
  adminSubjectQuerySchema,
  adminSubjectCreateSchema,
  assignTeacherSchema,
  bulkEnrollSchema,
  adminNoticeSchema,
  adminNoticeQuerySchema,
  idParam,
};
