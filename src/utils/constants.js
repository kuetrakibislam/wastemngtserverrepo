/**
 * Central business constants. Every status transition in the platform is
 * validated against these values so request status and payment status never
 * get mixed.
 */

export const ROLES = Object.freeze({
  ADMIN: "ADMIN",
  OPERATOR: "OPERATOR",
  CUSTOMER: "CUSTOMER",
});

export const REQUEST_STATUS = Object.freeze({
  REQUESTED: "REQUESTED",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  SCHEDULED: "SCHEDULED",
  COLLECTED: "COLLECTED",
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  PAID: "PAID",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
});

export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "UNPAID",
  PENDING: "PENDING",
  PAID: "PAID",
  FAILED: "FAILED",
});

export const PROCESSING_STATUS = Object.freeze({
  PENDING: "PENDING",
  PROCESSED: "PROCESSED",
});

export const TIME_SLOTS = Object.freeze([
  "08:00 - 10:00",
  "10:00 - 12:00",
  "12:00 - 14:00",
  "14:00 - 16:00",
  "16:00 - 18:00",
]);

/**
 * Allowed request status transitions. The workflow is strictly:
 * REQUESTED -> APPROVED -> SCHEDULED -> COLLECTED -> AWAITING_PAYMENT -> PAID -> COMPLETED
 * with REJECTED / CANCELLED as terminal alternatives before collection starts.
 */
export const REQUEST_TRANSITIONS = Object.freeze({
  [REQUEST_STATUS.REQUESTED]: [
    REQUEST_STATUS.APPROVED,
    REQUEST_STATUS.REJECTED,
    REQUEST_STATUS.CANCELLED,
  ],
  [REQUEST_STATUS.APPROVED]: [
    REQUEST_STATUS.SCHEDULED,
    REQUEST_STATUS.REJECTED,
    REQUEST_STATUS.CANCELLED,
  ],
  [REQUEST_STATUS.SCHEDULED]: [
    REQUEST_STATUS.COLLECTED,
    REQUEST_STATUS.REJECTED,
    REQUEST_STATUS.CANCELLED,
  ],
  [REQUEST_STATUS.COLLECTED]: [REQUEST_STATUS.AWAITING_PAYMENT],
  [REQUEST_STATUS.AWAITING_PAYMENT]: [REQUEST_STATUS.PAID],
  [REQUEST_STATUS.PAID]: [REQUEST_STATUS.COMPLETED],
  [REQUEST_STATUS.REJECTED]: [],
  [REQUEST_STATUS.CANCELLED]: [],
  [REQUEST_STATUS.COMPLETED]: [],
});

/** Statuses in which a customer may still cancel their own request. */
export const CANCELLABLE_STATUSES = Object.freeze([
  REQUEST_STATUS.REQUESTED,
  REQUEST_STATUS.APPROVED,
  REQUEST_STATUS.SCHEDULED,
]);

/** Statuses in which an admin may reject a request (before collection starts). */
export const REJECTABLE_STATUSES = Object.freeze([
  REQUEST_STATUS.REQUESTED,
  REQUEST_STATUS.APPROVED,
  REQUEST_STATUS.SCHEDULED,
]);

/** Statuses in which an admin may assign or reassign an operator. */
export const ASSIGNABLE_STATUSES = Object.freeze([
  REQUEST_STATUS.REQUESTED,
  REQUEST_STATUS.APPROVED,
  REQUEST_STATUS.SCHEDULED,
]);

/** Statuses that mean the waste has physically been collected. */
export const COLLECTED_STATUSES = Object.freeze([
  REQUEST_STATUS.COLLECTED,
  REQUEST_STATUS.AWAITING_PAYMENT,
  REQUEST_STATUS.PAID,
  REQUEST_STATUS.COMPLETED,
]);

export const NOTIFICATION_TYPES = Object.freeze({
  REQUEST_CREATED: "REQUEST_CREATED",
  REQUEST_APPROVED: "REQUEST_APPROVED",
  REQUEST_REJECTED: "REQUEST_REJECTED",
  REQUEST_CANCELLED: "REQUEST_CANCELLED",
  PICKUP_SCHEDULED: "PICKUP_SCHEDULED",
  WASTE_COLLECTED: "WASTE_COLLECTED",
  PAYMENT_DUE: "PAYMENT_DUE",
  PAYMENT_COMPLETED: "PAYMENT_COMPLETED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  RECYCLING_COMPLETED: "RECYCLING_COMPLETED",
  REQUEST_COMPLETED: "REQUEST_COMPLETED",
});

export const PAYMENT_GATEWAY = "STRIPE";

/** Stripe rejects charges below this amount (USD). */
export const MIN_PAYABLE_AMOUNT = 0.5;

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
