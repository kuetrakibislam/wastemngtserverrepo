import { z } from "zod";
import {
  PAYMENT_STATUS,
  REQUEST_STATUS,
  TIME_SLOTS,
} from "../../utils/constants.js";

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid id");

const optionalUrl = z
  .union([z.string().trim().url("Image must be a valid URL").max(2000), z.literal(""), z.null()])
  .optional();

const dateInput = z.string().trim().min(1, "Date is required").max(40, "Invalid date");

export const createRequestSchema = z.object({
  items: z
    .array(
      z.object({
        categoryId: objectId,
        estimatedWeight: z.coerce
          .number({ message: "Estimated weight must be a number" })
          .min(0.1, "Estimated weight must be at least 0.1 kg")
          .max(100000, "Estimated weight is too high"),
        wasteDescription: z.string().trim().max(500, "Description is too long").optional().default(""),
        wasteImage: optionalUrl,
      })
    )
    .min(1, "Select at least one waste category")
    .max(10, "You can select up to 10 waste categories"),
  pickupAddress: z
    .string()
    .trim()
    .min(10, "Pickup address must be at least 10 characters")
    .max(300, "Pickup address is too long"),
  areaId: objectId,
  preferredDate: dateInput,
  preferredTimeSlot: z.enum([...TIME_SLOTS], { message: "Select a valid time slot" }),
  additionalInstructions: z.string().trim().max(1000, "Instructions are too long").optional().default(""),
});

export const scheduleRequestSchema = z.object({
  scheduledDate: dateInput,
  scheduledTimeSlot: z.enum([...TIME_SLOTS], { message: "Select a valid time slot" }),
});

export const collectRequestSchema = z.object({
  items: z
    .array(
      z.object({
        categoryId: objectId,
        actualWeight: z.coerce
          .number({ message: "Actual weight must be a number" })
          .min(0, "Actual weight cannot be negative")
          .max(100000, "Actual weight is too high"),
      })
    )
    .min(1, "At least one category is required")
    .max(10, "Too many categories"),
  collectionNotes: z.string().trim().max(1000, "Collection notes are too long").optional().default(""),
  collectionProof: optionalUrl,
  collectionDate: dateInput.optional(),
});

export const rejectRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please provide a rejection reason (at least 5 characters)")
    .max(500, "Rejection reason is too long"),
});

export const assignOperatorSchema = z.object({
  operatorId: objectId,
});

export const approveRequestSchema = z.object({
  operatorId: objectId,
});

export const listRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().max(120).optional(),
  customer: z.string().trim().max(120).optional(),
  status: z.enum([...Object.values(REQUEST_STATUS), "ALL"]).optional(),
  paymentStatus: z.enum([...Object.values(PAYMENT_STATUS), "ALL"]).optional(),
  operatorId: z.union([objectId, z.literal("all"), z.literal("unassigned")]).optional(),
  areaId: z.union([objectId, z.literal("all")]).optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  sortBy: z
    .enum(["createdAt", "updatedAt", "preferredDate", "estimatedFee", "finalFee", "requestNumber", "requestStatus"])
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});
