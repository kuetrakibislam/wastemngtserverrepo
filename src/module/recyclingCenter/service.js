import mongoose from "mongoose";
import { z } from "zod";
import { RecyclingCenter } from "./model.js";
import { Recycling } from "../recycling/model.js";
import ApiError from "../../utils/ApiError.js";

export const createRecyclingCenterSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120, "Name is too long"),
  location: z.string().trim().min(2, "Location is required").max(200, "Location is too long"),
  description: z.string().trim().max(500, "Description is too long").default(""),
  isActive: z.boolean().default(true),
});

export const updateRecyclingCenterSchema = createRecyclingCenterSchema
  .partial()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Provide at least one field to update",
  });

function serializeCenter(center) {
  return {
    id: String(center._id),
    name: center.name,
    location: center.location,
    description: center.description ?? "",
    isActive: center.isActive !== false,
    createdAt: center.createdAt,
    updatedAt: center.updatedAt,
  };
}

export async function listRecyclingCenters({ includeInactive = false } = {}) {
  const filter = includeInactive ? {} : { isActive: true };
  const centers = await RecyclingCenter.find(filter).sort({ name: 1 }).lean();
  return centers.map(serializeCenter);
}

export async function createRecyclingCenter(payload) {
  const center = await RecyclingCenter.create(payload);
  return serializeCenter(center.toObject());
}

export async function updateRecyclingCenter(id, payload) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid recycling center id", "INVALID_ID");
  const center = await RecyclingCenter.findByIdAndUpdate(
    id,
    { $set: payload },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!center) throw ApiError.notFound("Recycling center not found", "NOT_FOUND");
  return serializeCenter(center);
}

export async function deleteRecyclingCenter(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid recycling center id", "INVALID_ID");
  const center = await RecyclingCenter.findById(id);
  if (!center) throw ApiError.notFound("Recycling center not found", "NOT_FOUND");

  const used = await Recycling.countDocuments({ recyclingCenterId: center._id });
  if (used > 0) {
    throw ApiError.conflict(
      "This recycling center is referenced by recycling records. Deactivate it instead.",
      "CENTER_IN_USE"
    );
  }

  await center.deleteOne();
  return { id: String(center._id) };
}
