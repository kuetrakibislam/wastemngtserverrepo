import mongoose from "mongoose";
import { PAYMENT_GATEWAY, PAYMENT_STATUS } from "../../utils/constants.js";

const paymentSchema = new mongoose.Schema(
  {
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CollectionRequest",
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    /** Gateway checkout session id (cs_...) — unique per payment attempt. */
    transactionId: { type: String, required: true, unique: true, trim: true },
    gateway: {
      type: String,
      enum: [PAYMENT_GATEWAY],
      default: PAYMENT_GATEWAY,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, trim: true },
    paymentStatus: {
      type: String,
      enum: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PAID, PAYMENT_STATUS.FAILED],
      default: PAYMENT_STATUS.PENDING,
      index: true,
    },
    /** Non-secret data returned by the gateway after server-side verification. */
    gatewayValidationData: { type: mongoose.Schema.Types.Mixed, default: {} },
    checkoutUrl: { type: String, default: null },
    failureReason: { type: String, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ customerId: 1, createdAt: -1 });
paymentSchema.index({ requestId: 1, paymentStatus: 1 });
// Database-level guarantee: at most one PAID payment per collection request.
paymentSchema.index(
  { requestId: 1 },
  {
    unique: true,
    partialFilterExpression: { paymentStatus: PAYMENT_STATUS.PAID },
    name: "one_paid_payment_per_request",
  }
);

export const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);

export default Payment;
