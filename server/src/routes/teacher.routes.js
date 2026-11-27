import { Router } from 'express';
import * as c from '../controllers/teacher.controller.js';
import { validate } from '../middlewares/validate.js';
import { authenticateToken, authorizeRole } from '../middlewares/auth.js';
import { uploadAssignment, uploadNote } from '../middlewares/upload.js';
import {
  studentQuerySchema,
  idParamSchema,
  subjectParamSchema,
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
} from '../validators/schemas.js';

const router = Router();

// Every /teacher/* route requires a TEACHER token - a STUDENT token gets 403.
router.use(authenticateToken, authorizeRole('TEACHER', 'ADMIN'));

router.get('/dashboard', c.dashboard);

// Subjects
router.get('/subjects', validate({ query: studentQuerySchema }), c.subjects);
router.post('/subjects', validate({ body: subjectCreateSchema }), c.createSubject);
router.patch('/subjects/:id', validate({ params: idParamSchema, body: subjectUpdateSchema }), c.updateSubject);
router.delete('/subjects/:id', validate({ params: idParamSchema }), c.deleteSubject);

// Students & attendance
router.get('/students', validate({ query: studentQuerySchema }), c.students);
router.get('/attendance', validate({ query: studentQuerySchema }), c.attendance);
router.post('/attendance/bulk', validate({ body: bulkAttendanceSchema }), c.bulkAttendance);
router.patch('/attendance/aggregate', validate({ body: attendanceAggregateSchema }), c.reconcileAttendance);

// Assignments & grading
router.get('/assignments', validate({ query: studentQuerySchema }), c.assignments);
router.post(
  '/assignments',
  uploadAssignment.single('file'),
  validate({ body: assignmentCreateSchema }),
  c.createAssignment,
);
router.get('/assignments/:id/submissions', validate({ params: idParamSchema }), c.submissions);
router.get('/submissions', validate({ query: studentQuerySchema }), c.allSubmissions);
router.patch('/submissions/:id/grade', validate({ params: idParamSchema, body: gradeSubmissionSchema }), c.gradeSubmission);

// Quizzes & marks
router.get('/quizzes', validate({ query: studentQuerySchema }), c.quizzes);
router.post('/quizzes', validate({ body: quizCreateSchema }), c.createQuiz);
router.patch('/quizzes/:id/score', validate({ params: idParamSchema, body: quizScoreSchema }), c.setQuizScore);
router.get('/marks/internal', validate({ query: studentQuerySchema }), c.getInternals);
router.post('/marks/internal', validate({ body: internalMarksSchema }), c.internalMarks);
router.get('/marks/exams', validate({ query: studentQuerySchema }), c.getExamResults);
router.post('/marks/exams', validate({ body: examMarksSchema }), c.examMarks);
router.get('/marks/lab', validate({ query: studentQuerySchema }), c.getLabMarks);
router.post('/marks/lab', validate({ body: labMarksSchema }), c.labMarks);

// Notes, notices, exams, syllabus
router.get('/notes', validate({ query: studentQuerySchema }), c.notes);
router.post('/notes', uploadNote.single('file'), validate({ body: noteCreateSchema }), c.createNote);
router.get('/notices', validate({ query: studentQuerySchema }), c.notices);
router.post('/notices', validate({ body: noticeCreateSchema }), c.createNotice);
router.get('/exams', validate({ query: studentQuerySchema }), c.exams);
router.post('/exams', validate({ body: examCreateSchema }), c.createExam);
router.get('/syllabus/:subjectId', validate({ params: subjectParamSchema }), c.syllabus);
router.put('/syllabus/:subjectId', validate({ params: subjectParamSchema, body: syllabusSchema }), c.setSyllabus);

export default router;
