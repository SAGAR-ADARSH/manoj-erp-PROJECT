import { Router } from 'express';
import * as c from '../controllers/student.controller.js';
import { validate } from '../middlewares/validate.js';
import { authenticateToken, authorizeRole } from '../middlewares/auth.js';
import { uploadSubmission } from '../middlewares/upload.js';
import {
  studentQuerySchema,
  idParamSchema,
  subjectParamSchema,
  submitAssignmentSchema,
  quizAttemptSchema,
  updateProfileSchema,
} from '../validators/schemas.js';

const router = Router();

// Every /student/* route requires a STUDENT token.
router.use(authenticateToken, authorizeRole('STUDENT'));

router.get('/dashboard', c.dashboard);
router.get('/subjects', validate({ query: studentQuerySchema }), c.subjects);
router.get('/subjects/:id', validate({ params: idParamSchema }), c.subject);
router.get('/attendance', validate({ query: studentQuerySchema }), c.attendance);
router.get('/assignments', validate({ query: studentQuerySchema }), c.assignments);
router.post(
  '/assignments/:id/submit',
  uploadSubmission.single('file'),
  validate({ params: idParamSchema, body: submitAssignmentSchema }),
  c.submitAssignment,
);
router.get('/quizzes', validate({ query: studentQuerySchema }), c.quizzes);
router.get('/quizzes/:id', validate({ params: idParamSchema }), c.quizPaper);
router.post('/quizzes/:id/attempt', validate({ params: idParamSchema, body: quizAttemptSchema }), c.attemptQuiz);
router.get('/exams', validate({ query: studentQuerySchema }), c.exams);
router.get('/sgpa-cgpa', c.sgpaCgpa);
router.get('/marks', validate({ query: studentQuerySchema }), c.marks);
router.get('/notes', validate({ query: studentQuerySchema }), c.notes);
router.get('/notices', validate({ query: studentQuerySchema }), c.notices);
router.get('/syllabus/:subjectId', validate({ params: subjectParamSchema }), c.syllabus);
router.get('/progress', c.progress);
router.get('/notifications', c.notifications);
router.patch('/notifications/read', c.readNotifications);
router.patch('/profile', validate({ body: updateProfileSchema }), c.updateProfile);

export default router;
