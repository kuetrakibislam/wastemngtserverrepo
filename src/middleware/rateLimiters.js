import { rateLimit } from "express-rate-limit";

function jsonLimiterHandler(message, code) {
  return (req, res) => {
    res.status(429).json({ success: false, message, code });
  };
}

/** Broad protection for every /api route. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonLimiterHandler(
    "Too many requests. Please slow down and try again shortly.",
    "RATE_LIMITED"
  ),
});

/** AI chat is expensive: keep a tight per-IP budget. */
export const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonLimiterHandler(
    "You have reached the AI assistant limit. Please try again in a few minutes.",
    "AI_RATE_LIMITED"
  ),
});

/** Payment session creation / verification. */
export const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonLimiterHandler(
    "Too many payment attempts. Please wait a moment and try again.",
    "RATE_LIMITED"
  ),
});

/** Image uploads. */
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 80,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonLimiterHandler(
    "Too many uploads. Please wait a moment and try again.",
    "RATE_LIMITED"
  ),
});
