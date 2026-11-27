/**
 * Standard response envelope helpers.
 *   success -> { success: true,  data, message }
 *   error   -> { success: false, error: { code, message, details } }
 */
export const sendSuccess = (res, data = null, message = 'OK', statusCode = 200) =>
  res.status(statusCode).json({ success: true, data, message });

export const sendCreated = (res, data, message = 'Created') => sendSuccess(res, data, message, 201);

export const sendError = (res, statusCode, code, message, details = null) => {
  const error = { code, message };
  if (details) error.details = details;
  return res.status(statusCode).json({ success: false, error });
};

export default { sendSuccess, sendCreated, sendError };
