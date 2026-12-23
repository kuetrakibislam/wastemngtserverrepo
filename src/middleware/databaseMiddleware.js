import { isDbConnected } from "../config/db.js";
import ApiError from "../utils/ApiError.js";

/**
 * Ensures a live MongoDB connection exists before any business route runs.
 * The connection itself is established once in server.js / connectDB().
 */
export function databaseMiddleware(req, res, next) {
  if (!isDbConnected()) {
    return next(
      ApiError.serviceUnavailable(
        "The database is not ready yet. Please retry in a moment.",
        "DATABASE_UNAVAILABLE"
      )
    );
  }
  return next();
}

export default databaseMiddleware;
