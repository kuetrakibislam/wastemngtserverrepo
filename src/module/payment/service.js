import mongoose from "mongoose";
import env from "../../config/env.js";
import {
  isStripeConfigured,
  stripe,
  stripeCurrency,
  stripeWebhookSecret,
} from "../../config/stripe.js";
import { Payment } from "./model.js";
import { CollectionRequest } from "../request/model.js";
import { createNotification } from "../notification/service.js";
import ApiError from "../../utils/ApiError.js";
import {
  MIN_PAYABLE_AMOUNT,
  NOTIFICATION_TYPES,
  PAYMENT_GATEWAY,
  PAYMENT_STATUS,
  REQUEST_STATUS,
  ROLES,
} from "../../utils/constants.js";
import {
  buildPaginationMeta,
  parsePagination,
  round2,
} from "../../utils/pagination.js";

const SESSION_TTL_SECONDS = 30 * 60;

function assertStripe() {
  if (!isStripeConfigured || !stripe) {
    throw ApiError.serviceUnavailable(
      "The payment gateway is not configured yet. Please contact support.",
      "PAYMENT_GATEWAY_NOT_CONFIGURED"
    );
  }
}

/** Only non-secret, display-friendly gateway fields are ever returned. */
function sanitizeValidationData(data = {}) {
  const allowed = [
    "sessionId",
    "paymentIntentId",
    "amountTotal",
    "currency",
    "stripeStatus",
    "stripePaymentStatus",
    "verifiedAt",
    "receiptUrl",
    "createdAt",
    "failureCode",
  ];
  const safe = {};
  for (const key of allowed) {
    if (data[key] !== undefined && data[key] !== null) safe[key] = data[key];
  }
  return safe;
}

export function serializePayment(payment, request = null) {
  const requestDoc = request ?? (payment.requestId?._id ? payment.requestId : null);
  return {
    id: String(payment._id),
    requestId: requestDoc ? String(requestDoc._id) : String(payment.requestId),
    requestNumber: requestDoc?.requestNumber ?? null,
    requestStatus: requestDoc?.requestStatus ?? null,
    transactionId: payment.transactionId,
    gateway: payment.gateway,
    method: "Card (Stripe)",
    amount: payment.amount,
    currency: payment.currency,
    paymentStatus: payment.paymentStatus,
    paidAt: payment.paidAt ?? null,
    failureReason: payment.failureReason ?? null,
    gatewayValidationData: sanitizeValidationData(payment.gatewayValidationData),
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

async function markRequestPaymentStatus(requestId, paymentStatus, extraFilter = {}) {
  return CollectionRequest.findOneAndUpdate(
    {
      _id: requestId,
      requestStatus: REQUEST_STATUS.AWAITING_PAYMENT,
      paymentStatus: { $ne: PAYMENT_STATUS.PAID },
      ...extraFilter,
    },
    { $set: { paymentStatus } },
    { returnDocument: "after" }
  ).lean();
}

/* -------------------------------------------------------------------------- */
/* Initiate                                                                   */
/* -------------------------------------------------------------------------- */

export async function initiatePayment(customer, { requestId }) {
  assertStripe();

  const request = await CollectionRequest.findById(requestId).lean();
  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (String(request.customerId) !== customer.id) {
    throw ApiError.forbidden("You can only pay for your own collection requests", "FORBIDDEN");
  }

  if (request.paymentStatus === PAYMENT_STATUS.PAID) {
    throw ApiError.conflict("This collection request has already been paid", "ALREADY_PAID");
  }

  if (request.requestStatus !== REQUEST_STATUS.AWAITING_PAYMENT) {
    const message =
      request.requestStatus === REQUEST_STATUS.PAID || request.requestStatus === REQUEST_STATUS.COMPLETED
        ? "This collection request has already been paid"
        : "This collection request is not awaiting payment yet";
    throw ApiError.conflict(message, "NOT_PAYABLE");
  }

  const amount = round2(request.finalFee ?? 0);
  if (!Number.isFinite(amount) || amount < MIN_PAYABLE_AMOUNT) {
    throw ApiError.badRequest(
      `The final fee ($${amount.toFixed(2)}) is below the minimum card payment amount of $${MIN_PAYABLE_AMOUNT.toFixed(2)}. Please contact support.`,
      "AMOUNT_TOO_LOW"
    );
  }

  // Reuse an existing open checkout session for this request instead of
  // creating duplicate payable sessions.
  const pending = await Payment.findOne({
    requestId: request._id,
    paymentStatus: PAYMENT_STATUS.PENDING,
  })
    .sort({ createdAt: -1 })
    .lean();

  if (pending) {
    try {
      const existing = await stripe.checkout.sessions.retrieve(pending.transactionId);
      if (existing.status === "open" && existing.url) {
        return {
          paymentId: String(pending._id),
          sessionId: existing.id,
          url: existing.url,
          amount: pending.amount,
          currency: pending.currency,
          reused: true,
        };
      }
      if (existing.payment_status === "paid") {
        return {
          paymentId: String(pending._id),
          sessionId: existing.id,
          url: null,
          amount: pending.amount,
          currency: pending.currency,
          requiresVerification: true,
        };
      }
      await Payment.updateOne(
        { _id: pending._id, paymentStatus: PAYMENT_STATUS.PENDING },
        { $set: { paymentStatus: PAYMENT_STATUS.FAILED, failureReason: "CHECKOUT_SESSION_EXPIRED" } }
      );
    } catch (error) {
      console.error("[payment] could not inspect previous session:", error?.message ?? error);
    }
  }

  const currency = stripeCurrency;
  const amountInMinorUnits = Math.round(amount * 100);

  let session;
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        // Stripe API 2026-09-30+ replaced `payment_method_types` with
        // `allowed_payment_method_types` for Checkout Sessions.
        allowed_payment_method_types: ["card"],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: amountInMinorUnits,
              product_data: {
                name: `Waste collection ${request.requestNumber}`,
                description: `${request.items.length} waste categor${request.items.length === 1 ? "y" : "ies"} — verified final collection fee`,
              },
            },
          },
        ],
        ...(customer.email ? { customer_email: customer.email } : {}),
        client_reference_id: String(request._id),
        metadata: {
          requestId: String(request._id),
          customerId: customer.id,
          requestNumber: request.requestNumber,
        },
        success_url: `${env.frontendUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.frontendUrl}/payment/cancel?session_id={CHECKOUT_SESSION_ID}&requestId=${request._id}`,
        expires_at: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
      },
      { idempotencyKey: `payment-init-${request._id}-${Date.now()}` }
    );
  } catch (error) {
    console.error("[payment] Stripe session creation failed:", error?.message ?? error);
    throw new ApiError(
      502,
      "We could not start the payment session with Stripe. Please try again.",
      "PAYMENT_SESSION_FAILED"
    );
  }

  const payment = await Payment.create({
    requestId: request._id,
    customerId: request.customerId,
    transactionId: session.id,
    gateway: PAYMENT_GATEWAY,
    amount,
    currency: currency.toUpperCase(),
    paymentStatus: PAYMENT_STATUS.PENDING,
    checkoutUrl: session.url,
    gatewayValidationData: {
      sessionId: session.id,
      amountTotal: session.amount_total,
      currency: session.currency,
      createdAt: new Date().toISOString(),
    },
  });

  await markRequestPaymentStatus(request._id, PAYMENT_STATUS.PENDING);

  return {
    paymentId: String(payment._id),
    sessionId: session.id,
    url: session.url,
    amount,
    currency: currency.toUpperCase(),
    reused: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Server-side verification                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Independently validates a Stripe Checkout Session against the stored payment
 * (request association, customer, amount, currency, paid status) and only then
 * marks the payment and request as PAID. Safe to call repeatedly.
 *
 * Exported so the webhook handler and the integration tests exercise the exact
 * same verification path.
 */
export async function verifyAndFinalizePayment(payment, session) {
  const expectedAmount = Math.round(Number(payment.amount) * 100);
  const checks = {
    requestAssociation: session?.metadata?.requestId === String(payment.requestId),
    customerAssociation: session?.metadata?.customerId === String(payment.customerId),
    sessionComplete: session?.status === "complete",
    paymentPaid: session?.payment_status === "paid",
    amountMatches: session?.amount_total === expectedAmount,
    currencyMatches: String(session?.currency ?? "").toUpperCase() === payment.currency,
    paymentIntentPresent: Boolean(
      typeof session?.payment_intent === "string"
        ? session.payment_intent
        : session?.payment_intent?.id
    ),
  };

  const failedChecks = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  const paymentIntentId =
    typeof session?.payment_intent === "string"
      ? session.payment_intent
      : session?.payment_intent?.id ?? null;

  const validationData = {
    sessionId: session?.id ?? payment.transactionId,
    paymentIntentId,
    amountTotal: session?.amount_total ?? null,
    currency: session?.currency ? String(session.currency).toUpperCase() : null,
    stripeStatus: session?.status ?? null,
    stripePaymentStatus: session?.payment_status ?? null,
    verifiedAt: new Date().toISOString(),
  };

  if (failedChecks.length > 0) {
    const reason = `VERIFICATION_FAILED:${failedChecks.join(",")}`;
    await Payment.updateOne(
      { _id: payment._id, paymentStatus: { $ne: PAYMENT_STATUS.PAID } },
      {
        $set: {
          paymentStatus: PAYMENT_STATUS.FAILED,
          failureReason: reason,
          gatewayValidationData: { ...validationData, failureCode: failedChecks.join(",") },
        },
      }
    );
    await markRequestPaymentStatus(payment.requestId, PAYMENT_STATUS.FAILED);
    return {
      verified: false,
      message: "The payment could not be verified with Stripe. You have not been charged for a confirmed payment.",
    };
  }

  const now = new Date();

  // Atomic transition PENDING/FAILED -> PAID. The partial unique index on
  // (requestId) for PAID payments is the final guard against double payment.
  let paidPayment;
  try {
    paidPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, paymentStatus: { $ne: PAYMENT_STATUS.PAID } },
      {
        $set: {
          paymentStatus: PAYMENT_STATUS.PAID,
          paidAt: now,
          failureReason: null,
          gatewayValidationData: validationData,
        },
      },
      { returnDocument: "after" }
    ).lean();
  } catch (error) {
    if (error?.code === 11000) {
      // Another payment for this request was already verified as PAID.
      const existingPaid = await Payment.findOne({
        requestId: payment.requestId,
        paymentStatus: PAYMENT_STATUS.PAID,
      }).lean();
      return { verified: true, alreadyProcessed: true, payment: existingPaid ?? payment };
    }
    throw error;
  }

  if (!paidPayment) {
    const existing = await Payment.findById(payment._id).lean();
    if (existing?.paymentStatus === PAYMENT_STATUS.PAID) {
      return { verified: true, alreadyProcessed: true, payment: existing };
    }
    throw ApiError.conflict("The payment could not be finalized. Please try again.", "PAYMENT_FINALIZE_FAILED");
  }

  const updatedRequest = await CollectionRequest.findOneAndUpdate(
    {
      _id: payment.requestId,
      requestStatus: REQUEST_STATUS.AWAITING_PAYMENT,
      paymentStatus: { $ne: PAYMENT_STATUS.PAID },
    },
    {
      $set: {
        requestStatus: REQUEST_STATUS.PAID,
        paymentStatus: PAYMENT_STATUS.PAID,
        paidAt: now,
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updatedRequest) {
    // Idempotent replay: the request may already be PAID/COMPLETED.
    const current = await CollectionRequest.findById(payment.requestId).lean();
    if (current && current.paymentStatus !== PAYMENT_STATUS.PAID) {
      console.error(
        `[payment] verified payment ${payment.transactionId} but request ${payment.requestId} is in status ${current.requestStatus}`
      );
    }
  }

  await createNotification({
    userId: payment.customerId,
    title: "Payment completed",
    message: `Your payment of $${Number(payment.amount).toFixed(2)} for request ${updatedRequest?.requestNumber ?? ""} was verified successfully.`,
    type: NOTIFICATION_TYPES.PAYMENT_COMPLETED,
    relatedRequestId: payment.requestId,
  });

  return {
    verified: true,
    alreadyProcessed: false,
    payment: paidPayment,
    request: updatedRequest ?? (await CollectionRequest.findById(payment.requestId).lean()),
  };
}

async function findOwnedPayment(customer, sessionId) {
  const payment = await Payment.findOne({ transactionId: sessionId }).lean();
  if (!payment) throw ApiError.notFound("Payment session not found", "PAYMENT_NOT_FOUND");
  if (String(payment.customerId) !== customer.id) {
    throw ApiError.forbidden("You can only manage your own payments", "FORBIDDEN");
  }
  return payment;
}

async function retrieveStripeSession(sessionId) {
  try {
    return await stripe.checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error("[payment] Stripe session retrieve failed:", error?.message ?? error);
    throw new ApiError(
      502,
      "We could not verify this payment with Stripe right now. Please try again in a moment.",
      "PAYMENT_VERIFICATION_UNAVAILABLE"
    );
  }
}

export async function handlePaymentSuccess(customer, { sessionId }) {
  assertStripe();

  const payment = await findOwnedPayment(customer, sessionId);

  // Idempotent: a verified payment is returned as-is without contacting Stripe
  // again or creating a second successful transaction.
  if (payment.paymentStatus === PAYMENT_STATUS.PAID) {
    const request = await CollectionRequest.findById(payment.requestId).lean();
    return {
      verified: true,
      alreadyProcessed: true,
      payment: serializePayment(payment, request),
      request: request
        ? {
            id: String(request._id),
            requestNumber: request.requestNumber,
            requestStatus: request.requestStatus,
            paymentStatus: request.paymentStatus,
          }
        : null,
    };
  }

  const session = await retrieveStripeSession(sessionId);
  const result = await verifyAndFinalizePayment(payment, session);

  if (!result.verified) {
    throw ApiError.badRequest(result.message, "PAYMENT_NOT_VERIFIED");
  }

  const request = result.request ?? (await CollectionRequest.findById(payment.requestId).lean());

  return {
    verified: true,
    alreadyProcessed: result.alreadyProcessed === true,
    payment: serializePayment(result.payment, request),
    request: request
      ? {
          id: String(request._id),
          requestNumber: request.requestNumber,
          requestStatus: request.requestStatus,
          paymentStatus: request.paymentStatus,
        }
      : null,
  };
}

async function markPaymentFailed(payment, reason, extraValidation = {}) {
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, paymentStatus: { $ne: PAYMENT_STATUS.PAID } },
    {
      $set: {
        paymentStatus: PAYMENT_STATUS.FAILED,
        failureReason: reason,
        gatewayValidationData: {
          ...(payment.gatewayValidationData ?? {}),
          ...extraValidation,
        },
      },
    },
    { returnDocument: "after" }
  ).lean();

  await markRequestPaymentStatus(payment.requestId, PAYMENT_STATUS.FAILED);

  return updated ?? payment;
}

export async function handlePaymentFail(customer, { sessionId, reason }) {
  assertStripe();

  const payment = await findOwnedPayment(customer, sessionId);
  if (payment.paymentStatus === PAYMENT_STATUS.PAID) {
    throw ApiError.conflict("This payment has already been completed successfully", "ALREADY_PAID");
  }

  const session = await retrieveStripeSession(sessionId);
  if (session.payment_status === "paid") {
    throw ApiError.conflict(
      "Stripe reports this payment as paid. Please verify the payment instead of marking it failed.",
      "PAYMENT_ALREADY_PAID_AT_GATEWAY"
    );
  }

  const updated = await markPaymentFailed(payment, reason || "PAYMENT_FAILED", {
    stripeStatus: session.status,
    stripePaymentStatus: session.payment_status,
  });

  await createNotification({
    userId: payment.customerId,
    title: "Payment failed",
    message: "Your recent payment attempt was not successful. You can retry the payment from your dashboard.",
    type: NOTIFICATION_TYPES.PAYMENT_FAILED,
    relatedRequestId: payment.requestId,
  });

  return { payment: serializePayment(updated) };
}

export async function handlePaymentCancel(customer, { sessionId }) {
  assertStripe();

  const payment = await findOwnedPayment(customer, sessionId);
  if (payment.paymentStatus === PAYMENT_STATUS.PAID) {
    throw ApiError.conflict("This payment has already been completed successfully", "ALREADY_PAID");
  }

  const session = await retrieveStripeSession(sessionId);
  if (session.payment_status === "paid") {
    throw ApiError.conflict(
      "Stripe reports this payment as paid. Please verify the payment instead of cancelling it.",
      "PAYMENT_ALREADY_PAID_AT_GATEWAY"
    );
  }

  if (session.status === "open") {
    try {
      await stripe.checkout.sessions.expire(sessionId);
    } catch (error) {
      console.error("[payment] could not expire checkout session:", error?.message ?? error);
    }
  }

  const updated = await markPaymentFailed(payment, "CANCELLED_BY_CUSTOMER", {
    stripeStatus: "expired",
    stripePaymentStatus: session.payment_status,
  });

  return { payment: serializePayment(updated) };
}

/* -------------------------------------------------------------------------- */
/* Stripe webhook (optional extra safety net)                                 */
/* -------------------------------------------------------------------------- */

export async function handleStripeWebhook(rawBody, signature) {
  assertStripe();

  if (!stripeWebhookSecret) {
    throw ApiError.serviceUnavailable("Stripe webhook secret is not configured", "WEBHOOK_NOT_CONFIGURED");
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, stripeWebhookSecret);
  } catch (error) {
    throw ApiError.badRequest("Invalid Stripe webhook signature", "INVALID_SIGNATURE");
  }

  const session = event.data?.object;
  if (!session?.id) return { received: true, ignored: true };

  const payment = await Payment.findOne({ transactionId: session.id }).lean();
  if (!payment) return { received: true, ignored: true };

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    if (payment.paymentStatus !== PAYMENT_STATUS.PAID) {
      // Re-fetch from Stripe so the decision never relies on webhook payload alone.
      const fresh = await stripe.checkout.sessions.retrieve(session.id);
      await verifyAndFinalizePayment(payment, fresh);
    }
  } else if (
    event.type === "checkout.session.async_payment_failed" ||
    event.type === "checkout.session.expired"
  ) {
    if (payment.paymentStatus !== PAYMENT_STATUS.PAID) {
      await markPaymentFailed(payment, event.type === "checkout.session.expired" ? "SESSION_EXPIRED" : "ASYNC_PAYMENT_FAILED");
    }
  }

  return { received: true };
}

/* -------------------------------------------------------------------------- */
/* Read                                                                       */
/* -------------------------------------------------------------------------- */

export async function listMyPayments(customer, query = {}) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { customerId: new mongoose.Types.ObjectId(customer.id) };

  if (query.status && query.status !== "ALL") filter.paymentStatus = query.status;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate("requestId", "requestNumber requestStatus finalFee")
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return {
    items: payments.map((payment) => serializePayment(payment)),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getPaymentDetail(user, id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid payment id", "INVALID_ID");

  const payment = await Payment.findById(id)
    .populate("requestId", "requestNumber requestStatus finalFee customerId")
    .lean();

  if (!payment) throw ApiError.notFound("Payment not found", "NOT_FOUND");

  if (user.role === ROLES.CUSTOMER) {
    if (String(payment.customerId) !== user.id) {
      throw ApiError.forbidden("You can only view your own payments", "FORBIDDEN");
    }
  } else if (user.role !== ROLES.ADMIN) {
    throw ApiError.forbidden("You do not have permission to view this payment", "FORBIDDEN");
  }

  return serializePayment(payment);
}
