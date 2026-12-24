import { connectDB, isDbConnected } from "../config/db.js";
import ApiError from "../utils/ApiError.js";

/**
 * Ensures a live MongoDB connection exists before any business route runs.
 * Locally the connection is opened once by server.js at boot, so this is a
 * fast no-op. In serverless deployments (e.g. Vercel, where only src/app.js
 * is mounted and server.js never runs) it lazily opens the connection on the
 * first request and reuses the cached promise afterwards.
 */
export async function databaseMiddleware(req, res, next) {
  if (isDbConnected()) return next();

  try {
    await connectDB();
    return next();
  } catch (error) {
    console.error("[db] connection failed:", error?.message ?? error);
    return next(
      ApiError.serviceUnavailable(
        "The database is not ready yet. Please retry in a moment.",
        "DATABASE_UNAVAILABLE"
      )
    );
  }
}

export default databaseMiddleware;
