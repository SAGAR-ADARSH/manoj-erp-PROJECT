import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import AppError from '../utils/AppError.js';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

/** 404 for any unmatched route. */
export const notFoundHandler = (req, _res, next) => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
};

/**
 * Global error middleware. Normalises every error class the app can throw into
 * the standard error envelope - nothing leaks a stack trace to the client.
 */
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
  const silent = { warn() {}, error() {}, info() {} };
  const log = env.isTest ? silent : req.log ?? console;

  // 1. Deliberate application errors
  if (err instanceof AppError) {
    log.warn?.({ err, statusCode: err.statusCode }, err.message);
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  // 2. Zod validation errors raised outside the validate middleware
  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({ field: e.path.join('.'), message: e.message, code: e.code }));
    return sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  // 3. Multer (file upload) errors
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? `File too large. Maximum size is ${Math.round(env.maxUploadBytes / (1024 * 1024))}MB`
      : `Upload failed: ${err.message}`;
    return sendError(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR', message);
  }
  if (err?.message?.startsWith('UNSUPPORTED_FILE_TYPE')) {
    return sendError(res, 400, 'UNSUPPORTED_FILE_TYPE', err.message.replace('UNSUPPORTED_FILE_TYPE: ', ''));
  }

  // 4. JWT errors (in case they escape the auth middleware)
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
    return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired token');
  }

  // 5. Prisma known request errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002': {
        const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : String(err.meta?.target ?? 'field');
        return sendError(res, 409, 'DUPLICATE_RECORD', `A record with this ${target} already exists`, [
          { field: target, message: 'Must be unique' },
        ]);
      }
      case 'P2003':
        return sendError(res, 400, 'FOREIGN_KEY_CONSTRAINT', 'Related record does not exist', [
          { field: err.meta?.field_name ?? 'unknown', message: 'Invalid reference' },
        ]);
      case 'P2025':
        return sendError(res, 404, 'NOT_FOUND', err.meta?.cause ?? 'Record not found');
      default:
        log.error?.({ err }, 'Prisma error');
        return sendError(res, 400, `PRISMA_${err.code}`, 'Database request failed');
    }
  }

  // 6. Prisma validation / init errors (bad query shape, DB unreachable)
  if (err instanceof Prisma.PrismaClientValidationError) {
    log.error?.({ err }, 'Prisma validation error');
    return sendError(res, 400, 'DB_VALIDATION_ERROR', 'Invalid database query');
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    log.error?.({ err }, 'Database connection error');
    return sendError(res, 503, 'DATABASE_UNAVAILABLE', 'Database is unavailable');
  }

  // 7. Malformed JSON body
  if (err instanceof SyntaxError && 'body' in err) {
    return sendError(res, 400, 'INVALID_JSON', 'Malformed JSON in request body');
  }

  // 8. Anything else - log it, hide the internals
  log.error?.({ err }, 'Unhandled error');
  return sendError(
    res,
    500,
    'INTERNAL_ERROR',
    env.isProd ? 'Something went wrong' : err.message || 'Internal server error',
  );
};

export default { notFoundHandler, errorHandler };
