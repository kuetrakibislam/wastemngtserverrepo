import mongoose from "mongoose";

const recyclingCenterSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Recycling center name is required"],
      trim: true,
      maxlength: [120, "Name is too long"],
      unique: true,
    },
    location: {
      type: String,
      required: [true, "Location is required"],
      trim: true,
      maxlength: [200, "Location is too long"],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, "Description is too long"],
      default: "",
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const RecyclingCenter =
  mongoose.models.RecyclingCenter || mongoose.model("RecyclingCenter", recyclingCenterSchema);

export default RecyclingCenter;
