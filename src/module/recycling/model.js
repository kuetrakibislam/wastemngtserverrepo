import mongoose from "mongoose";
import { PROCESSING_STATUS } from "../../utils/constants.js";

const recyclingSchema = new mongoose.Schema(
  {
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CollectionRequest",
      required: true,
      index: true,
    },
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    categoryNameSnapshot: { type: String, required: true, trim: true },
    actualWeight: { type: Number, required: true, min: 0 },
    recyclableWeight: { type: Number, required: true, min: 0 },
    nonRecyclableWeight: { type: Number, required: true, min: 0 },
    recyclingCenterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RecyclingCenter",
      default: null,
    },
    processingNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    processingStatus: {
      type: String,
      enum: Object.values(PROCESSING_STATUS),
      default: PROCESSING_STATUS.PENDING,
      index: true,
    },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One recycling record per category per request — prevents duplicate processing.
recyclingSchema.index({ requestId: 1, categoryId: 1 }, { unique: true });
recyclingSchema.index({ recyclingCenterId: 1, processingStatus: 1 });
recyclingSchema.index({ operatorId: 1, createdAt: -1 });

export const Recycling = mongoose.models.Recycling || mongoose.model("Recycling", recyclingSchema);

export default Recycling;
