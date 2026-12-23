import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import env from "../config/env.js";
import { User } from "../module/user/model.js";
import ApiError from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ROLES } from "../utils/constants.js";

/**
 * Remote JWKS published by Better Auth (Next.js). jose caches the key set and
 * refreshes it automatically when an unknown `kid` is encountered.
 */
const jwks = createRemoteJWKSet(new URL(env.authJwksUrl), {
  cooldownDuration: 30_000,
  cacheMaxAge: 10 * 60_000,
  timeoutDuration: 10_000,
});

/** Signing algorithms accepted from Better Auth (default is EdDSA / Ed25519). */
const ALLOWED_ALGORITHMS = ["EdDSA", "ES256", "ES384", "RS256", "PS256"];

function extractBearerToken(header) {
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Verifies the Better Auth JWT against the remote JWKS (signature, issuer,
 * audience, expiration and allowed algorithm), then loads the real user record
 * from MongoDB. Role and active status always come from the database, never
 * from token claims or the request body.
 */
export const verifyToken = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req.headers.authorization);

  if (!token) {
    throw ApiError.unauthorized(
      "Authentication required. Send an Authorization: Bearer <token> header.",
      "UNAUTHENTICATED"
    );
  }

  if (token.split(".").length !== 3) {
    throw ApiError.unauthorized("Malformed authentication token", "INVALID_TOKEN");
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: env.authIssuer,
      audience: env.authAudience,
      algorithms: ALLOWED_ALGORITHMS,
      clockTolerance: 5,
      requiredClaims: ["sub", "exp", "iat"],
    }));
  } catch (error) {
    if (error?.code === "ERR_JWT_EXPIRED") {
      throw ApiError.unauthorized(
        "Your session has expired. Please sign in again.",
        "TOKEN_EXPIRED"
      );
    }
    throw ApiError.unauthorized("Invalid authentication token", "INVALID_TOKEN");
  }

  if (!payload.sub || !mongoose.isValidObjectId(payload.sub)) {
    throw ApiError.unauthorized("Invalid authentication token", "INVALID_TOKEN");
  }

  const user = await User.findById(payload.sub)
    .select("name email image phone role isActive")
    .lean();

  if (!user) {
    throw ApiError.unauthorized("This account no longer exists", "UNAUTHENTICATED");
  }

  if (user.isActive === false) {
    throw ApiError.forbidden(
      "Your account has been deactivated. Please contact the platform administrator.",
      "ACCOUNT_DISABLED"
    );
  }

  const role = Object.values(ROLES).includes(user.role) ? user.role : ROLES.CUSTOMER;

  req.user = {
    id: String(user._id),
    name: user.name ?? null,
    email: user.email ?? null,
    image: user.image ?? null,
    phone: user.phone ?? null,
    role,
  };

  return next();
});

/**
 * Reusable role guard. Must run after verifyToken.
 */
export function requireRole(...roles) {
  const allowed = roles.flat();

  return function roleGuard(req, res, next) {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }
    if (!allowed.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          "You do not have permission to access this resource",
          "FORBIDDEN"
        )
      );
    }
    return next();
  };
}

export default verifyToken;
