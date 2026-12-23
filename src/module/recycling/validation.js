import { z } from "zod";
import { PROCESSING_STATUS } from "../../utils/constants.js";

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid id");

const weight = z.coerce
  .number({ message: "Weight must be a number" })
  .min(0, "Weight cannot be negative")
  .max(100000, "Weight is too high");

const optionalCenterId = z
  .union([objectId, z.literal(""), z.null()])
  .optional();

export const createRecyclingSchema = z.object({
  requestId: objectId,
  categoryId: objectId,
  recyclableWeight: weight,
  nonRecyclableWeight: weight,
  recyclingCenterId: optionalCenterId,
  processingNotes: z.string().trim().max(1000, "Processing notes are too long").optional().default(""),
});

export const updateRecyclingSchema = z
  .object({
    recyclableWeight: weight.optional(),
    nonRecyclableWeight: weight.optional(),
    recyclingCenterId: optionalCenterId,
    processingNotes: z.string().trim().max(1000, "Processing notes are too long").optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Provide at least one field to update",
  });

export const listRecyclingQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum([...Object.values(PROCESSING_STATUS), "ALL"]).optional(),
  requestId: objectId.optional(),
});
