import { Router } from 'express';
import * as c from '../controllers/admin.controller.js';
import { validate } from '../middlewares/validate.js';
import { authenticateToken, authorizeRole } from '../middlewares/auth.js';
import { uploadCsv } from '../middlewares/upload.js';
import {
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
} from '../validators/admin.schemas.js';

const router = Router();

// Every /admin/* route requires an ADMIN token.
router.use(authenticateToken, authorizeRole('ADMIN'));

router.get('/dashboard', c.dashboard);

// Users & provisioning
router.get('/users', validate({ query: adminUserQuerySchema }), c.users);
router.post('/users', validate({ body: createUserSchema }), c.createUser);
router.patch('/users/:id/status', validate({ params: idParam, body: setUserStatusSchema }), c.setUserStatus);
router.post('/users/import-csv', uploadCsv.single('file'), validate({ body: importCsvSchema }), c.importCsv);

// Subjects & assignments
router.get('/subjects', validate({ query: adminSubjectQuerySchema }), c.subjects);
router.post('/subjects', validate({ body: adminSubjectCreateSchema }), c.createSubject);
router.patch('/subjects/:id/assign', validate({ params: idParam, body: assignTeacherSchema }), c.assignTeacher);

// Enrolments
router.post('/enrollments/bulk', validate({ body: bulkEnrollSchema }), c.bulkEnroll);

// Notices
router.get('/notices', validate({ query: adminNoticeQuerySchema }), c.notices);
router.post('/notices', validate({ body: adminNoticeSchema }), c.createNotice);
router.delete('/notices/:id', validate({ params: idParam }), c.deleteNotice);

export default router;
