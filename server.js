import "dotenv/config";
import app from "./src/app.js";
import env, { validateEnv } from "./src/config/env.js";
import { connectDB, disconnectDB } from "./src/config/db.js";

/**
 * Root bootstrap only: validate configuration, connect to MongoDB and start
 * the HTTP server. All Express configuration lives in src/app.js and every
 * piece of business logic lives inside src/module/*.
 */
async function start() {
  validateEnv();
  await connectDB();

  const server = app.listen(env.port, () => {
    console.log(`[server] EcoCollect API listening on http://localhost:${env.port}`);
    console.log(`[server] environment: ${env.nodeEnv}`);
    console.log(`[server] verifying Better Auth JWTs from ${env.authJwksUrl}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error) => {
  console.error("[server] failed to start:", error?.message ?? error);
  process.exit(1);
});

export default app;
