import "dotenv/config";

/**
 * Reads and validates environment configuration once at startup. Missing
 * critical variables fail fast with a clear message instead of producing
 * confusing runtime errors later.
 */
function required(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

function optional(name, fallback = "") {
  const value = process.env[name];
  return value && String(value).trim() ? String(value).trim() : fallback;
}

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

const frontendUrl = trimTrailingSlash(required("FRONTEND_URL"));
const parsedPort = Number.parseInt(optional("PORT", "5000"), 10);
const port = Number.isFinite(parsedPort) ? parsedPort : 5000;
const nodeEnv = optional("NODE_ENV", "development");

const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  port,
  // Public base URL of this API, used to build absolute links for locally stored uploads.
  publicApiUrl: trimTrailingSlash(optional("PUBLIC_API_URL", `http://localhost:${port}`)),

  mongodbUri: required("MONGODB_URI"),
  mongodbDatabase: optional("MONGODB_DATABASE", "smartwaste"),

  frontendUrl,
  corsOrigins: optional("FRONTEND_URL", frontendUrl)
    .split(",")
    .map((origin) => trimTrailingSlash(origin.trim()))
    .filter(Boolean),

  // Better Auth runs in Next.js. Express only needs the public JWKS endpoint
  // and the expected issuer/audience to verify tokens. It never holds the
  // Better Auth signing secret.
  authJwksUrl: optional("AUTH_JWKS_URL", `${frontendUrl}/api/auth/jwks`),
  authIssuer: optional("AUTH_ISSUER", frontendUrl),
  authAudience: optional("AUTH_AUDIENCE", frontendUrl),

  cloudinary: {
    cloudName: optional("CLOUDINARY_CLOUD_NAME"),
    apiKey: optional("CLOUDINARY_API_KEY"),
    apiSecret: optional("CLOUDINARY_API_SECRET"),
  },
  imgbbApiKey: optional("IMGBB_API_KEY"),
  uploadLocalFallback:
    optional("UPLOAD_LOCAL_FALLBACK", nodeEnv === "production" ? "false" : "true").toLowerCase() === "true",

  gemini: {
    apiKey: optional("GEMINI_API_KEY"),
    model: optional("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    baseUrl: optional(
      "GEMINI_API_BASE_URL",
      "https://generativelanguage.googleapis.com/v1beta"
    ),
  },

  stripe: {
    secretKey: optional("STRIPE_SECRET_KEY"),
    webhookSecret: optional("STRIPE_WEBHOOK_SECRET"),
    currency: optional("STRIPE_CURRENCY", "usd").toLowerCase(),
  },
});

export function validateEnv() {
  const problems = [];

  if (!/^https?:\/\//i.test(env.frontendUrl)) {
    problems.push("FRONTEND_URL must be a valid http(s) URL");
  }
  try {
    new URL(env.authJwksUrl);
  } catch {
    problems.push("AUTH_JWKS_URL must be a valid URL");
  }
  try {
    new URL(env.publicApiUrl);
  } catch {
    problems.push("PUBLIC_API_URL must be a valid URL");
  }
  if (!env.mongodbUri.startsWith("mongodb")) {
    problems.push("MONGODB_URI must be a MongoDB connection string");
  }

  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
  }
}

export default env;
