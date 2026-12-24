import mongoose from "mongoose";
import { User, serializeUser } from "./model.js";
import ApiError from "../../utils/ApiError.js";

export async function getProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) throw ApiError.notFound("User not found", "NOT_FOUND");
  return serializeUser(user);
}

/**
 * Updates only self-service profile fields. Role, isActive and email can never
 * be changed through this endpoint.
 */
export async function updateProfile(userId, payload) {
  if (!mongoose.isValidObjectId(userId)) {
    throw ApiError.badRequest("Invalid user id", "INVALID_ID");
  }

  const update = {};
  if (payload.name !== undefined) update.name = payload.name;
  if (payload.phone !== undefined) update.phone = payload.phone;
  if (payload.image !== undefined) update.image = payload.image === "" ? null : payload.image;

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: update },
    { returnDocument: "after", runValidators: true }
  ).lean();

  if (!user) throw ApiError.notFound("User not found", "NOT_FOUND");
  return serializeUser(user);
}
