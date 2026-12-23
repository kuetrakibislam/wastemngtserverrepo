/**
 * Consistent success envelope used by every API endpoint:
 * { success: true, message: "...", data: {...} }
 */
export function sendSuccess(res, statusCode, message, data = null) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function ok(res, message, data) {
  return sendSuccess(res, 200, message, data);
}

export function created(res, message, data) {
  return sendSuccess(res, 201, message, data);
}
