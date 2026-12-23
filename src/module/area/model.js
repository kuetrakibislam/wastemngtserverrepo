import mongoose from "mongoose";

const areaSchema = new mongoose.Schema(
  {
    areaName: {
      type: String,
      required: [true, "Area name is required"],
      trim: true,
      maxlength: [100, "Area name is too long"],
    },
    city: {
      type: String,
      required: [true, "City is required"],
      trim: true,
      maxlength: [100, "City name is too long"],
    },
    district: {
      type: String,
      trim: true,
      maxlength: [100, "District name is too long"],
      default: "",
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

// The same area name may exist in different cities, but not twice in one city.
areaSchema.index({ areaName: 1, city: 1 }, { unique: true });
areaSchema.index({ isActive: 1, city: 1, areaName: 1 });

export const Area = mongoose.models.Area || mongoose.model("Area", areaSchema);

export default Area;
