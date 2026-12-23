import mongoose from "mongoose";
import multer from "multer";
import ApiError from "../utils/ApiError.js";
import env from "../config/env.js";

/** 404 handler for unknown API routes. */
export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    code: "NOT_FOUND",
  });
}

function normalizeError(error) {
  if (error instanceof ApiError) return error;

  // Invalid JSON body from express.json()
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return ApiError.badRequest("Malformed JSON request body", "INVALID_JSON");
  }

  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return ApiError.badRequest(
        "Image is too large. The maximum allowed size is 5 MB.",
        "FILE_TOO_LARGE"
      );
    }
    return ApiError.badRequest(`Upload failed: ${error.message}`, "UPLOAD_ERROR");
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(error.errors).map((entry) => ({
      field: entry.path,
      message: entry.message,
    }));
    return ApiError.badRequest("Validation failed", "VALIDATION_ERROR", errors);
  }

  if (error instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${error.path}`, "INVALID_ID");
  }

  if (error?.code === 11000) {
    const fields = Object.keys(error.keyPattern ?? error.keyValue ?? {}).join(", ");
    return ApiError.conflict(
      fields ? `A record with this ${fields} already exists` : "Duplicate record",
      "DUPLICATE_KEY"
    );
  }

  // Stripe SDK errors carry a `type` such as StripeInvalidRequestError.
  if (typeof error?.type === "string" && error.type.startsWith("Stripe")) {
    return new ApiError(502, "The payment gateway rejected the request. Please try again.", "PAYMENT_GATEWAY_ERROR");
  }

  return new ApiError(
    Number.isInteger(error?.statusCode) ? error.statusCode : 500,
    "Something went wrong on the server. Please try again.",
    "INTERNAL_ERROR"
  );
}

/**
 * Centralized error handler. Always returns the consistent error envelope and
 * never leaks stack traces or internal details in production.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
  const normalized = normalizeError(error);

  if (normalized.statusCode >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}:`, error);
  }

  if (res.headersSent) return;

  const body = {
    success: false,
    message: normalized.message,
    code: normalized.code,
  };

  if (normalized.errors?.length) {
    body.errors = normalized.errors;
  }

  if (!env.isProduction && normalized.statusCode >= 500 && error?.stack) {
    body.stack = error.stack;
  }

  res.status(normalized.statusCode).json(body);
}

export default errorHandler;
