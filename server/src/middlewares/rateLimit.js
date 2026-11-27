import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const disabled = () => (_req, _res, next) => next();

/** Global API limiter - generous, but stops a runaway client. */
export const apiLimiter = env.isTest
  ? disabled()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 1000,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        success: false,
        error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, please try again later' },
      },
    });

/** Tighter limiter on login to slow down credential stuffing. */
export const authLimiter = env.isTest
  ? disabled()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      message: {
        success: false,
        error: { code: 'TOO_MANY_LOGIN_ATTEMPTS', message: 'Too many login attempts, try again in 15 minutes' },
      },
    });

export default { apiLimiter, authLimiter };
