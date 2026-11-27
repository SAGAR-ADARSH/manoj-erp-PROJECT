/**
 * AppError - the single error type the whole app throws.
 * Controllers/services never build HTTP responses themselves; the global
 * error middleware turns these into the standard error envelope.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(message = 'Invalid request', details = null) {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }

  static unauthorized(message = 'Authentication required') {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have access to this resource') {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message = 'Resource already exists', details = null) {
    return new AppError(409, 'CONFLICT', message, details);
  }

  static unprocessable(message = 'Unprocessable entity', details = null) {
    return new AppError(422, 'UNPROCESSABLE_ENTITY', message, details);
  }

  static tooMany(message = 'Too many requests') {
    return new AppError(429, 'TOO_MANY_REQUESTS', message);
  }

  static internal(message = 'Internal server error') {
    return new AppError(500, 'INTERNAL_ERROR', message);
  }
}

export default AppError;
