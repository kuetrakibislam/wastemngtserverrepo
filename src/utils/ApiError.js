/**
 * Operational error with an HTTP status code, a stable machine readable code
 * and optional field-level validation errors.
 */
export default class ApiError extends Error {
  constructor(statusCode, message, code = "ERROR", errors = undefined) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(message, code = "BAD_REQUEST", errors) {
    return new ApiError(400, message, code, errors);
  }

  static unauthorized(message = "Authentication required", code = "UNAUTHENTICATED") {
    return new ApiError(401, message, code);
  }

  static forbidden(message = "You do not have permission to perform this action", code = "FORBIDDEN") {
    return new ApiError(403, message, code);
  }

  static notFound(message = "Resource not found", code = "NOT_FOUND") {
    return new ApiError(404, message, code);
  }

  static conflict(message, code = "CONFLICT") {
    return new ApiError(409, message, code);
  }

  static unprocessable(message, code = "UNPROCESSABLE", errors) {
    return new ApiError(422, message, code, errors);
  }

  static tooManyRequests(message = "Too many requests. Please try again later.", code = "RATE_LIMITED") {
    return new ApiError(429, message, code);
  }

  static serviceUnavailable(message, code = "SERVICE_UNAVAILABLE") {
    return new ApiError(503, message, code);
  }
}
