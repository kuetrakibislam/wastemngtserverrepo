import mongoose from "mongoose";
import env from "./env.js";

/**
 * Single shared Mongoose connection. The connection promise is cached on
 * globalThis so hot reloads and serverless invocations reuse one pool instead
 * of opening a new client per request.
 */
const globalForMongoose = globalThis;

function state() {
  if (!globalForMongoose.__greenloopMongoose) {
    globalForMongoose.__greenloopMongoose = { promise: null };
  }
  return globalForMongoose.__greenloopMongoose;
}

export async function connectDB() {
  const cached = state();

  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (cached.promise) return cached.promise;

  mongoose.set("strictQuery", true);
  // Build indexes automatically in development; production relies on the
  // indexes already created (seeded/migrated) to avoid per-cold-start builds.
  mongoose.set("autoIndex", !env.isProduction);

  cached.promise = mongoose
    .connect(env.mongodbUri, {
      dbName: env.mongodbDatabase,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 15000,
      socketTimeoutMS: 45000,
    })
    .then((instance) => {
      console.log(`[db] connected to MongoDB database "${instance.connection.name}"`);
      return instance.connection;
    })
    .catch((error) => {
      cached.promise = null;
      throw error;
    });

  return cached.promise;
}

export async function disconnectDB() {
  const cached = state();
  cached.promise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export default connectDB;
