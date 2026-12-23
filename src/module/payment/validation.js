import { z } from "zod";
import { PAYMENT_STATUS } from "../../utils/constants.js";

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid id");

const sessionId = z
  .string()
  .trim()
  .regex(/^cs_(test|live)_[A-Za-z0-9_]+$/, "Invalid checkout session id")
  .max(255, "Checkout session id is too long");

export const initiatePaymentSchema = z.object({
  requestId: objectId,
});

export const paymentSuccessSchema = z.object({
  sessionId,
});

export const paymentFailSchema = z.object({
  sessionId,
  reason: z.string().trim().max(300, "Reason is too long").optional(),
});

export const paymentCancelSchema = z.object({
  sessionId,
});

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum([...Object.values(PAYMENT_STATUS), "ALL"]).optional(),
});
