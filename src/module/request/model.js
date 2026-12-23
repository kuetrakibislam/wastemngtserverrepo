import mongoose from "mongoose";
import {
  PAYMENT_STATUS,
  REQUEST_STATUS,
  TIME_SLOTS,
} from "../../utils/constants.js";

/**
 * One waste category line inside a collection request. Category name and unit
 * price are snapshotted at submission time so later edits to the Category
 * document never rewrite the history of an existing request.
 */
const requestItemSchema = new mongoose.Schema(
  {
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    categoryNameSnapshot: { type: String, required: true, trim: true },
    pricePerKgSnapshot: { type: Number, required: true, min: 0 },
    estimatedWeight: { type: Number, required: true, min: 0.01, max: 100000 },
    actualWeight: { type: Number, default: null, min: 0, max: 100000 },
    wasteDescription: { type: String, trim: true, maxlength: 500, default: "" },
    wasteImage: { type: String, trim: true, default: null },
  },
  { _id: false }
);

const collectionRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    items: {
      type: [requestItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0 && items.length <= 10,
        message: "A request must contain between 1 and 10 waste categories",
      },
    },
    pickupAddress: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 300,
    },
    areaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Area",
      required: true,
      index: true,
    },
    areaNameSnapshot: { type: String, required: true, trim: true },
    citySnapshot: { type: String, required: true, trim: true },
    preferredDate: { type: Date, required: true },
    preferredTimeSlot: {
      type: String,
      required: true,
      enum: TIME_SLOTS,
    },
    scheduledDate: { type: Date, default: null },
    scheduledTimeSlot: {
      type: String,
      enum: [...TIME_SLOTS, null],
      default: null,
    },
    additionalInstructions: { type: String, trim: true, maxlength: 1000, default: "" },

    collectionNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    collectionProof: { type: String, trim: true, default: null },
    collectionDate: { type: Date, default: null },

    estimatedFee: { type: Number, required: true, min: 0 },
    finalFee: { type: Number, default: null, min: 0 },

    requestStatus: {
      type: String,
      enum: Object.values(REQUEST_STATUS),
      default: REQUEST_STATUS.REQUESTED,
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.UNPAID,
      index: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },

    approvedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    scheduledAt: { type: Date, default: null },
    collectedAt: { type: Date, default: null },
    feeConfirmedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: {
      type: String,
      enum: ["CUSTOMER", "ADMIN", null],
      default: null,
    },
  },
  { timestamps: true }
);

collectionRequestSchema.index({ customerId: 1, createdAt: -1 });
collectionRequestSchema.index({ operatorId: 1, requestStatus: 1, createdAt: -1 });
collectionRequestSchema.index({ requestStatus: 1, paymentStatus: 1, createdAt: -1 });
collectionRequestSchema.index({ areaId: 1, requestStatus: 1 });
collectionRequestSchema.index({ createdAt: -1 });

export const CollectionRequest =
  mongoose.models.CollectionRequest ||
  mongoose.model("CollectionRequest", collectionRequestSchema);

export default CollectionRequest;
