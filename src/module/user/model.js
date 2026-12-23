import mongoose from "mongoose";
import { ROLES } from "../../utils/constants.js";

/**
 * Business view of the Better Auth `user` collection.
 *
 * Better Auth (running in Next.js) owns account creation, password hashing,
 * sessions and OAuth. Express only reads the identity fields and updates the
 * business fields (role, phone, image, isActive). `strict: false` keeps any
 * extra Better Auth fields intact when documents are saved through Mongoose.
 */
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    emailVerified: { type: Boolean, default: false },
    image: { type: String, default: null },
    phone: { type: String, default: null, trim: true, maxlength: 30 },
    role: {
      type: String,
      enum: Object.values(ROLES),
      default: ROLES.CUSTOMER,
      index: true,
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    collection: "user",
    timestamps: true,
    strict: false,
    minimize: false,
    autoIndex: false, // Better Auth manages indexes on its own collections.
  }
);

export const User = mongoose.models.User || mongoose.model("User", userSchema);

export function serializeUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name ?? null,
    email: user.email ?? null,
    phone: user.phone ?? null,
    image: user.image ?? null,
    role: user.role ?? ROLES.CUSTOMER,
    isActive: user.isActive !== false,
    createdAt: user.createdAt ?? null,
    updatedAt: user.updatedAt ?? null,
  };
}

export default User;
