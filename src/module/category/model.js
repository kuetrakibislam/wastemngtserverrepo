import mongoose from "mongoose";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      trim: true,
      minlength: [2, "Category name is too short"],
      maxlength: [80, "Category name is too long"],
      unique: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      index: true,
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: [1000, "Description is too long"],
    },
    image: {
      type: String,
      required: [true, "Category image is required"],
      trim: true,
    },
    acceptedWasteExamples: {
      type: [String],
      default: [],
      validate: {
        validator: (items) => items.length <= 20,
        message: "A category can list at most 20 waste examples",
      },
    },
    pricePerKg: {
      type: Number,
      required: [true, "Price per kg is required"],
      min: [0, "Price per kg cannot be negative"],
      max: [100000, "Price per kg is too high"],
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

categorySchema.index({ isActive: 1, name: 1 });

export const Category = mongoose.models.Category || mongoose.model("Category", categorySchema);

export default Category;
