import { Router } from 'express';
import * as c from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.js';
import { authenticateToken } from '../middlewares/auth.js';
import { loginSchema, changePasswordSchema } from '../validators/schemas.js';
import { authLimiter } from '../middlewares/rateLimit.js';

const router = Router();

router.post('/login', authLimiter, validate({ body: loginSchema }), c.login);
router.post('/logout', authenticateToken, c.logout);
router.get('/me', authenticateToken, c.me);
router.patch('/password', authenticateToken, validate({ body: changePasswordSchema }), c.changePassword);

export default router;
