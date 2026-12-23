import { asyncHandler } from "../../utils/asyncHandler.js";
import { ok } from "../../utils/ApiResponse.js";
import * as paymentService from "./service.js";

export const initiatePayment = asyncHandler(async (req, res) => {
  const data = await paymentService.initiatePayment(req.user, req.body);
  return ok(res, "Payment session created successfully", data);
});

export const paymentSuccess = asyncHandler(async (req, res) => {
  const data = await paymentService.handlePaymentSuccess(req.user, req.body);
  return ok(res, "Payment verified successfully", data);
});

export const paymentFail = asyncHandler(async (req, res) => {
  const data = await paymentService.handlePaymentFail(req.user, req.body);
  return ok(res, "Payment marked as failed", data);
});

export const paymentCancel = asyncHandler(async (req, res) => {
  const data = await paymentService.handlePaymentCancel(req.user, req.body);
  return ok(res, "Payment cancelled", data);
});

/** Stripe webhook: mounted with express.raw() before the JSON body parser. */
export const stripeWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers["stripe-signature"];
  const data = await paymentService.handleStripeWebhook(req.body, signature);
  return res.status(200).json({ received: true, ...data });
});

export const getMyPayments = asyncHandler(async (req, res) => {
  const data = await paymentService.listMyPayments(req.user, req.validatedQuery ?? {});
  return ok(res, "Payments fetched successfully", data);
});

export const getPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.getPaymentDetail(req.user, req.params.id);
  return ok(res, "Payment fetched successfully", { payment });
});
