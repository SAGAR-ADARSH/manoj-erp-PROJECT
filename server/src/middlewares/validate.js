import { ZodError } from 'zod';
import AppError from '../utils/AppError.js';

/**
 * validate({ body, query, params }) - validates with Zod, replaces the request
 * property with the parsed (coerced, stripped) value and forwards a 422 with
 * per-field details when validation fails.
 */
export const validate = (schemas = {}) => (req, _res, next) => {
  try {
    for (const key of ['params', 'query', 'body']) {
      if (schemas[key]) {
        req[key] = schemas[key].parse(req[key] ?? {});
      }
    }
    return next();
  } catch (err) {
    if (err instanceof ZodError) {
      const details = err.errors.map((e) => ({
        field: e.path.join('.') || keyOf(e),
        message: e.message,
        code: e.code,
      }));
      return next(new AppError(422, 'VALIDATION_ERROR', 'Validation failed', details));
    }
    return next(err);
  }
};

const keyOf = (e) => (Array.isArray(e.path) ? e.path.join('.') : '');

export default validate;
