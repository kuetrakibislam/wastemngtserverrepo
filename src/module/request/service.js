import mongoose from "mongoose";
import { CollectionRequest } from "./model.js";
import { Category } from "../category/model.js";
import { Area } from "../area/model.js";
import { User } from "../user/model.js";
import { Recycling } from "../recycling/model.js";
import { Payment } from "../payment/model.js";
import { createNotification, createNotifications, notifyAdmins } from "../notification/service.js";
import ApiError from "../../utils/ApiError.js";
import { generateRequestNumber } from "../../utils/generateRequestNumber.js";
import {
  ASSIGNABLE_STATUSES,
  CANCELLABLE_STATUSES,
  NOTIFICATION_TYPES,
  PAYMENT_STATUS,
  PROCESSING_STATUS,
  REJECTABLE_STATUSES,
  REQUEST_STATUS,
  ROLES,
} from "../../utils/constants.js";
import {
  buildPaginationMeta,
  escapeRegex,
  formatDateOnly,
  parseDateOnly,
  parsePagination,
  round2,
  startOfToday,
} from "../../utils/pagination.js";

const REQUEST_POPULATE = [
  { path: "customerId", select: "name email phone" },
  { path: "operatorId", select: "name email phone" },
  { path: "areaId", select: "areaName city district" },
];

function serializePerson(person) {
  if (!person) return null;
  if (person._id) {
    return {
      id: String(person._id),
      name: person.name ?? null,
      email: person.email ?? null,
      phone: person.phone ?? null,
    };
  }
  return { id: String(person), name: null, email: null, phone: null };
}

function buildTimeline(doc) {
  const events = [];
  const push = (status, label, at, note = null) => {
    if (at) events.push({ status, label, at, note });
  };

  push(REQUEST_STATUS.REQUESTED, "Request submitted", doc.createdAt);
  push(REQUEST_STATUS.APPROVED, "Request approved and operator assigned", doc.approvedAt);
  push(REQUEST_STATUS.REJECTED, "Request rejected", doc.rejectedAt, doc.rejectionReason ?? null);
  push(REQUEST_STATUS.SCHEDULED, "Pickup scheduled", doc.scheduledAt);
  push(REQUEST_STATUS.COLLECTED, "Waste collected", doc.collectedAt);
  push(REQUEST_STATUS.AWAITING_PAYMENT, "Final fee confirmed — awaiting payment", doc.feeConfirmedAt);
  push(REQUEST_STATUS.PAID, "Payment verified", doc.paidAt);
  push(REQUEST_STATUS.COMPLETED, "Recycling completed", doc.completedAt);
  push(REQUEST_STATUS.CANCELLED, "Request cancelled", doc.cancelledAt);

  return events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function serializeRequest(doc) {
  const items = (doc.items ?? []).map((item) => ({
    categoryId: String(item.categoryId),
    categoryName: item.categoryNameSnapshot,
    pricePerKg: item.pricePerKgSnapshot,
    estimatedWeight: item.estimatedWeight,
    actualWeight: item.actualWeight ?? null,
    wasteDescription: item.wasteDescription ?? "",
    wasteImage: item.wasteImage ?? null,
    estimatedLineTotal: round2(item.estimatedWeight * item.pricePerKgSnapshot),
    actualLineTotal:
      item.actualWeight != null ? round2(item.actualWeight * item.pricePerKgSnapshot) : null,
  }));

  const estimatedWeight = round2(items.reduce((sum, item) => sum + item.estimatedWeight, 0));
  const hasActual = items.some((item) => item.actualWeight != null);
  const actualWeight = hasActual
    ? round2(items.reduce((sum, item) => sum + (item.actualWeight ?? 0), 0))
    : null;

  const area = doc.areaId?._id
    ? {
        id: String(doc.areaId._id),
        areaName: doc.areaId.areaName,
        city: doc.areaId.city,
        district: doc.areaId.district ?? "",
      }
    : {
        id: doc.areaId ? String(doc.areaId) : null,
        areaName: doc.areaNameSnapshot ?? "",
        city: doc.citySnapshot ?? "",
        district: "",
      };

  return {
    id: String(doc._id),
    requestNumber: doc.requestNumber,
    customer: serializePerson(doc.customerId),
    operator: doc.operatorId ? serializePerson(doc.operatorId) : null,
    items,
    estimatedWeight,
    actualWeight,
    pickupAddress: doc.pickupAddress,
    area,
    preferredDate: formatDateOnly(doc.preferredDate),
    preferredTimeSlot: doc.preferredTimeSlot,
    scheduledDate: formatDateOnly(doc.scheduledDate),
    scheduledTimeSlot: doc.scheduledTimeSlot ?? null,
    additionalInstructions: doc.additionalInstructions ?? "",
    collectionNotes: doc.collectionNotes ?? "",
    collectionProof: doc.collectionProof ?? null,
    collectionDate: formatDateOnly(doc.collectionDate),
    estimatedFee: doc.estimatedFee,
    finalFee: doc.finalFee ?? null,
    requestStatus: doc.requestStatus,
    paymentStatus: doc.paymentStatus,
    rejectionReason: doc.rejectionReason ?? null,
    timeline: buildTimeline(doc),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    approvedAt: doc.approvedAt ?? null,
    rejectedAt: doc.rejectedAt ?? null,
    scheduledAt: doc.scheduledAt ?? null,
    collectedAt: doc.collectedAt ?? null,
    feeConfirmedAt: doc.feeConfirmedAt ?? null,
    paidAt: doc.paidAt ?? null,
    completedAt: doc.completedAt ?? null,
    cancelledAt: doc.cancelledAt ?? null,
    cancelledBy: doc.cancelledBy ?? null,
  };
}

async function loadPopulatedRequest(id) {
  return CollectionRequest.findById(id).populate(REQUEST_POPULATE).lean();
}

function assertOwnerOrAssigned(user, request) {
  if (user.role === ROLES.ADMIN) return;
  if (user.role === ROLES.CUSTOMER) {
    const ownerId = request.customerId?._id ?? request.customerId;
    if (String(ownerId) !== user.id) {
      throw ApiError.forbidden("You can only access your own collection requests", "FORBIDDEN");
    }
    return;
  }
  if (user.role === ROLES.OPERATOR) {
    const operatorId = request.operatorId?._id ?? request.operatorId;
    if (!operatorId || String(operatorId) !== user.id) {
      throw ApiError.forbidden(
        "You can only access collection requests assigned to you",
        "FORBIDDEN"
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Create                                                                     */
/* -------------------------------------------------------------------------- */

export async function createRequest(user, payload) {
  const categoryIds = payload.items.map((item) => item.categoryId);
  if (new Set(categoryIds).size !== categoryIds.length) {
    throw ApiError.badRequest(
      "Each waste category can only appear once per request",
      "DUPLICATE_CATEGORY"
    );
  }

  const preferredDate = parseDateOnly(payload.preferredDate);
  if (!preferredDate) {
    throw ApiError.badRequest("Preferred pickup date is invalid", "INVALID_DATE");
  }
  if (preferredDate.getTime() < startOfToday().getTime()) {
    throw ApiError.badRequest("Preferred pickup date cannot be in the past", "INVALID_DATE");
  }

  const [categories, area] = await Promise.all([
    Category.find({ _id: { $in: categoryIds } }).lean(),
    Area.findById(payload.areaId).lean(),
  ]);

  if (!area || area.isActive === false) {
    throw ApiError.badRequest(
      "The selected service area is not available for pickup",
      "AREA_UNAVAILABLE"
    );
  }

  const categoryMap = new Map(categories.map((category) => [String(category._id), category]));

  // Prices and names always come from the database, never from the client.
  const items = payload.items.map((item) => {
    const category = categoryMap.get(item.categoryId);
    if (!category) {
      throw ApiError.badRequest("One of the selected waste categories does not exist", "CATEGORY_NOT_FOUND");
    }
    if (category.isActive === false) {
      throw ApiError.badRequest(
        `"${category.name}" is not accepting new collection requests right now`,
        "CATEGORY_UNAVAILABLE"
      );
    }
    return {
      categoryId: category._id,
      categoryNameSnapshot: category.name,
      pricePerKgSnapshot: category.pricePerKg,
      estimatedWeight: round2(item.estimatedWeight),
      actualWeight: null,
      wasteDescription: item.wasteDescription ?? "",
      wasteImage: item.wasteImage || null,
    };
  });

  const estimatedFee = round2(
    items.reduce((sum, item) => sum + item.estimatedWeight * item.pricePerKgSnapshot, 0)
  );

  const requestNumber = await generateRequestNumber();

  const request = await CollectionRequest.create({
    requestNumber,
    customerId: user.id,
    operatorId: null,
    items,
    pickupAddress: payload.pickupAddress,
    areaId: area._id,
    areaNameSnapshot: area.areaName,
    citySnapshot: area.city,
    preferredDate,
    preferredTimeSlot: payload.preferredTimeSlot,
    additionalInstructions: payload.additionalInstructions ?? "",
    estimatedFee,
    finalFee: null,
    requestStatus: REQUEST_STATUS.REQUESTED,
    paymentStatus: PAYMENT_STATUS.UNPAID,
  });

  await notifyAdmins({
    title: "New collection request",
    message: `${user.name ?? "A customer"} submitted request ${requestNumber} with an estimated fee of $${estimatedFee.toFixed(2)}.`,
    type: NOTIFICATION_TYPES.REQUEST_CREATED,
    relatedRequestId: request._id,
  });

  const populated = await loadPopulatedRequest(request._id);
  return serializeRequest(populated);
}

/* -------------------------------------------------------------------------- */
/* Read                                                                       */
/* -------------------------------------------------------------------------- */

export async function listRequests(user, query = {}) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const filter = {};
  const and = [];

  if (user.role === ROLES.CUSTOMER) {
    filter.customerId = new mongoose.Types.ObjectId(user.id);
  } else if (user.role === ROLES.OPERATOR) {
    filter.operatorId = new mongoose.Types.ObjectId(user.id);
  }

  if (query.status && query.status !== "ALL") filter.requestStatus = query.status;
  if (query.paymentStatus && query.paymentStatus !== "ALL") filter.paymentStatus = query.paymentStatus;

  if (user.role === ROLES.ADMIN && query.operatorId && query.operatorId !== "all") {
    filter.operatorId =
      query.operatorId === "unassigned" ? null : new mongoose.Types.ObjectId(query.operatorId);
  }

  if (query.areaId && query.areaId !== "all") {
    filter.areaId = new mongoose.Types.ObjectId(query.areaId);
  }

  if (query.from || query.to) {
    const createdAt = {};
    if (query.from) {
      const from = parseDateOnly(query.from);
      if (!from) throw ApiError.badRequest("Invalid 'from' date", "INVALID_DATE");
      createdAt.$gte = from;
    }
    if (query.to) {
      const to = parseDateOnly(query.to, { endOfDay: true });
      if (!to) throw ApiError.badRequest("Invalid 'to' date", "INVALID_DATE");
      createdAt.$lte = to;
    }
    filter.createdAt = createdAt;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    const or = [{ requestNumber: regex }, { "items.categoryNameSnapshot": regex }];

    if (user.role === ROLES.ADMIN) {
      const customers = await User.find({
        role: ROLES.CUSTOMER,
        $or: [{ name: regex }, { email: regex }],
      })
        .select("_id")
        .limit(200)
        .lean();
      if (customers.length > 0) or.push({ customerId: { $in: customers.map((c) => c._id) } });
    }
    and.push({ $or: or });
  }

  if (user.role === ROLES.ADMIN && query.customer) {
    const regex = new RegExp(escapeRegex(query.customer), "i");
    const customers = await User.find({ $or: [{ name: regex }, { email: regex }] })
      .select("_id")
      .limit(200)
      .lean();
    and.push({ customerId: { $in: customers.map((c) => c._id) } });
  }

  if (and.length > 0) filter.$and = and;

  const sortField = query.sortBy ?? "createdAt";
  const sortOrder = query.sortOrder === "asc" ? 1 : -1;

  const [docs, total] = await Promise.all([
    CollectionRequest.find(filter)
      .sort({ [sortField]: sortOrder, _id: sortOrder })
      .skip(skip)
      .limit(limit)
      .populate(REQUEST_POPULATE)
      .lean(),
    CollectionRequest.countDocuments(filter),
  ]);

  return {
    items: docs.map(serializeRequest),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getRequestDetail(user, id) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid request id", "INVALID_ID");
  }

  const doc = await CollectionRequest.findById(id).populate(REQUEST_POPULATE).lean();
  if (!doc) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  assertOwnerOrAssigned(user, doc);

  const [recyclingDocs, paymentDocs] = await Promise.all([
    Recycling.find({ requestId: doc._id })
      .populate("recyclingCenterId", "name location")
      .sort({ createdAt: 1 })
      .lean(),
    user.role === ROLES.OPERATOR
      ? Promise.resolve([])
      : Payment.find({ requestId: doc._id }).sort({ createdAt: -1 }).lean(),
  ]);

  const request = serializeRequest(doc);

  request.recycling = recyclingDocs.map((record) => ({
    id: String(record._id),
    categoryId: String(record.categoryId),
    categoryName: record.categoryNameSnapshot,
    actualWeight: record.actualWeight,
    recyclableWeight: record.recyclableWeight,
    nonRecyclableWeight: record.nonRecyclableWeight,
    recyclingCenter: record.recyclingCenterId?._id
      ? {
          id: String(record.recyclingCenterId._id),
          name: record.recyclingCenterId.name,
          location: record.recyclingCenterId.location,
        }
      : null,
    processingNotes: record.processingNotes ?? "",
    processingStatus: record.processingStatus,
    processedAt: record.processedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }));

  request.recyclingSummary = {
    totalCategories: request.items.length,
    processedCategories: recyclingDocs.filter((r) => r.processingStatus === PROCESSING_STATUS.PROCESSED).length,
    totalRecyclableWeight: round2(recyclingDocs.reduce((sum, r) => sum + r.recyclableWeight, 0)),
    totalNonRecyclableWeight: round2(recyclingDocs.reduce((sum, r) => sum + r.nonRecyclableWeight, 0)),
  };

  request.payments = paymentDocs.map((payment) => ({
    id: String(payment._id),
    transactionId: payment.transactionId,
    amount: payment.amount,
    currency: payment.currency,
    paymentStatus: payment.paymentStatus,
    paidAt: payment.paidAt ?? null,
    createdAt: payment.createdAt,
  }));

  return request;
}

/* -------------------------------------------------------------------------- */
/* Admin actions                                                              */
/* -------------------------------------------------------------------------- */

async function findActiveOperator(operatorId) {
  const operator = await User.findOne({
    _id: operatorId,
    role: ROLES.OPERATOR,
    isActive: { $ne: false },
  })
    .select("name email phone")
    .lean();

  if (!operator) {
    throw ApiError.badRequest("Select an active operator to assign", "OPERATOR_UNAVAILABLE");
  }
  return operator;
}

export async function approveRequest(admin, id, payload) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid request id", "INVALID_ID");

  const [request, operator] = await Promise.all([
    CollectionRequest.findById(id).lean(),
    findActiveOperator(payload.operatorId),
  ]);

  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (request.requestStatus !== REQUEST_STATUS.REQUESTED) {
    throw ApiError.conflict(
      `Only requests with status REQUESTED can be approved (current status: ${request.requestStatus})`,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: request._id, requestStatus: REQUEST_STATUS.REQUESTED },
    {
      $set: {
        operatorId: operator._id,
        requestStatus: REQUEST_STATUS.APPROVED,
        approvedAt: now,
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("This request was already processed by another action", "INVALID_STATUS_TRANSITION");
  }

  await Promise.all([
    createNotification({
      userId: request.customerId,
      title: "Request approved",
      message: `Your collection request ${request.requestNumber} was approved and assigned to ${operator.name}.`,
      type: NOTIFICATION_TYPES.REQUEST_APPROVED,
      relatedRequestId: request._id,
    }),
    createNotification({
      userId: operator._id,
      title: "New collection request assigned",
      message: `Request ${request.requestNumber} has been assigned to you. Please confirm the pickup schedule.`,
      type: NOTIFICATION_TYPES.REQUEST_APPROVED,
      relatedRequestId: request._id,
    }),
  ]);

  return serializeRequest(await loadPopulatedRequest(request._id));
}

export async function assignOperator(admin, id, payload) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid request id", "INVALID_ID");

  const [request, operator] = await Promise.all([
    CollectionRequest.findById(id).lean(),
    findActiveOperator(payload.operatorId),
  ]);

  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (!ASSIGNABLE_STATUSES.includes(request.requestStatus)) {
    throw ApiError.conflict(
      "Operators can only be assigned or reassigned before collection starts",
      "INVALID_STATUS_TRANSITION"
    );
  }

  if (request.operatorId && String(request.operatorId) === String(operator._id)) {
    throw ApiError.conflict("This operator is already assigned to the request", "ALREADY_ASSIGNED");
  }

  const previousOperatorId = request.operatorId;
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: request._id, requestStatus: { $in: ASSIGNABLE_STATUSES } },
    { $set: { operatorId: operator._id } },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("This request can no longer be reassigned", "INVALID_STATUS_TRANSITION");
  }

  const notifications = [];

  if (request.requestStatus !== REQUEST_STATUS.REQUESTED) {
    notifications.push({
      userId: operator._id,
      title: "Collection request assigned",
      message: `Request ${request.requestNumber} has been assigned to you.`,
      type: NOTIFICATION_TYPES.REQUEST_APPROVED,
      relatedRequestId: request._id,
    });
    notifications.push({
      userId: request.customerId,
      title: "Operator updated",
      message: `Request ${request.requestNumber} is now handled by ${operator.name}.`,
      type: NOTIFICATION_TYPES.REQUEST_APPROVED,
      relatedRequestId: request._id,
    });
    if (previousOperatorId) {
      notifications.push({
        userId: previousOperatorId,
        title: "Request reassigned",
        message: `Request ${request.requestNumber} is no longer assigned to you.`,
        type: NOTIFICATION_TYPES.REQUEST_APPROVED,
        relatedRequestId: request._id,
      });
    }
  }

  if (notifications.length > 0) {
    await createNotifications(notifications);
  }

  return serializeRequest(await loadPopulatedRequest(request._id));
}

export async function rejectRequest(admin, id, payload) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid request id", "INVALID_ID");

  const request = await CollectionRequest.findById(id).lean();
  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (!REJECTABLE_STATUSES.includes(request.requestStatus)) {
    throw ApiError.conflict(
      "Requests can only be rejected before collection starts",
      "INVALID_STATUS_TRANSITION"
    );
  }

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: request._id, requestStatus: { $in: REJECTABLE_STATUSES } },
    {
      $set: {
        requestStatus: REQUEST_STATUS.REJECTED,
        rejectionReason: payload.reason,
        rejectedAt: now,
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("This request can no longer be rejected", "INVALID_STATUS_TRANSITION");
  }

  const notifications = [
    {
      userId: request.customerId,
      title: "Request rejected",
      message: `Your collection request ${request.requestNumber} was rejected. Reason: ${payload.reason}`,
      type: NOTIFICATION_TYPES.REQUEST_REJECTED,
      relatedRequestId: request._id,
    },
  ];

  if (request.operatorId) {
    notifications.push({
      userId: request.operatorId,
      title: "Assigned request rejected",
      message: `Request ${request.requestNumber} was rejected by the admin and no longer needs collection.`,
      type: NOTIFICATION_TYPES.REQUEST_REJECTED,
      relatedRequestId: request._id,
    });
  }

  await createNotifications(notifications);

  return serializeRequest(await loadPopulatedRequest(request._id));
}

/* -------------------------------------------------------------------------- */
/* Customer actions                                                           */
/* -------------------------------------------------------------------------- */

export async function cancelRequest(customer, id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid request id", "INVALID_ID");

  const request = await CollectionRequest.findById(id).lean();
  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (String(request.customerId) !== customer.id) {
    throw ApiError.forbidden("You can only cancel your own collection requests", "FORBIDDEN");
  }

  if (!CANCELLABLE_STATUSES.includes(request.requestStatus)) {
    const message = [
      REQUEST_STATUS.COLLECTED,
      REQUEST_STATUS.AWAITING_PAYMENT,
      REQUEST_STATUS.PAID,
      REQUEST_STATUS.COMPLETED,
    ].includes(request.requestStatus)
      ? "Collection has already started, so this request can no longer be cancelled"
      : `A request with status ${request.requestStatus} cannot be cancelled`;
    throw ApiError.conflict(message, "INVALID_STATUS_TRANSITION");
  }

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    {
      _id: request._id,
      customerId: customer.id,
      requestStatus: { $in: CANCELLABLE_STATUSES },
    },
    {
      $set: {
        requestStatus: REQUEST_STATUS.CANCELLED,
        cancelledAt: now,
        cancelledBy: "CUSTOMER",
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("This request can no longer be cancelled", "INVALID_STATUS_TRANSITION");
  }

  await notifyAdmins({
    title: "Request cancelled",
    message: `${customer.name ?? "A customer"} cancelled request ${request.requestNumber}.`,
    type: NOTIFICATION_TYPES.REQUEST_CANCELLED,
    relatedRequestId: request._id,
  });

  if (request.operatorId) {
    await createNotification({
      userId: request.operatorId,
      title: "Assigned request cancelled",
      message: `Request ${request.requestNumber} was cancelled by the customer.`,
      type: NOTIFICATION_TYPES.REQUEST_CANCELLED,
      relatedRequestId: request._id,
    });
  }

  return serializeRequest(await loadPopulatedRequest(request._id));
}

/* -------------------------------------------------------------------------- */
/* Operator actions                                                           */
/* -------------------------------------------------------------------------- */

async function findAssignedRequest(operator, id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid request id", "INVALID_ID");

  const request = await CollectionRequest.findById(id).lean();
  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (!request.operatorId || String(request.operatorId) !== operator.id) {
    throw ApiError.forbidden(
      "You can only manage collection requests assigned to you",
      "FORBIDDEN"
    );
  }
  return request;
}

export async function scheduleRequest(operator, id, payload) {
  const request = await findAssignedRequest(operator, id);

  if (![REQUEST_STATUS.APPROVED, REQUEST_STATUS.SCHEDULED].includes(request.requestStatus)) {
    throw ApiError.conflict(
      `Only approved requests can be scheduled (current status: ${request.requestStatus})`,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const scheduledDate = parseDateOnly(payload.scheduledDate);
  if (!scheduledDate) throw ApiError.badRequest("Scheduled date is invalid", "INVALID_DATE");
  if (scheduledDate.getTime() < startOfToday().getTime()) {
    throw ApiError.badRequest("Scheduled pickup date cannot be in the past", "INVALID_DATE");
  }

  const isReschedule = request.requestStatus === REQUEST_STATUS.SCHEDULED;
  const now = new Date();

  const updated = await CollectionRequest.findOneAndUpdate(
    {
      _id: request._id,
      operatorId: operator.id,
      requestStatus: { $in: [REQUEST_STATUS.APPROVED, REQUEST_STATUS.SCHEDULED] },
    },
    {
      $set: {
        scheduledDate,
        scheduledTimeSlot: payload.scheduledTimeSlot,
        requestStatus: REQUEST_STATUS.SCHEDULED,
        scheduledAt: request.scheduledAt ?? now,
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("The request status changed. Please refresh and try again.", "INVALID_STATUS_TRANSITION");
  }

  await createNotification({
    userId: request.customerId,
    title: isReschedule ? "Pickup rescheduled" : "Pickup scheduled",
    message: `Pickup for request ${request.requestNumber} is confirmed for ${scheduledDate.toDateString()} (${payload.scheduledTimeSlot}).`,
    type: NOTIFICATION_TYPES.PICKUP_SCHEDULED,
    relatedRequestId: request._id,
  });

  return serializeRequest(await loadPopulatedRequest(request._id));
}

export async function collectRequest(operator, id, payload) {
  const request = await findAssignedRequest(operator, id);

  if (request.requestStatus !== REQUEST_STATUS.SCHEDULED) {
    throw ApiError.conflict(
      `Only scheduled requests can be collected (current status: ${request.requestStatus})`,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const submitted = new Map(payload.items.map((item) => [item.categoryId, item.actualWeight]));

  for (const categoryId of submitted.keys()) {
    if (!request.items.some((item) => String(item.categoryId) === categoryId)) {
      throw ApiError.badRequest("One of the submitted categories is not part of this request", "INVALID_ITEM");
    }
  }

  const updatedItems = request.items.map((item) => {
    const key = String(item.categoryId);
    if (!submitted.has(key)) {
      throw ApiError.badRequest(
        `Actual weight is required for "${item.categoryNameSnapshot}"`,
        "MISSING_ACTUAL_WEIGHT"
      );
    }
    const actualWeight = round2(submitted.get(key));
    if (!Number.isFinite(actualWeight) || actualWeight < 0) {
      throw ApiError.badRequest("Actual weights must be non-negative numbers", "INVALID_WEIGHT");
    }
    return { ...item, actualWeight };
  });

  const totalActualWeight = round2(updatedItems.reduce((sum, item) => sum + item.actualWeight, 0));
  if (totalActualWeight <= 0) {
    throw ApiError.badRequest("Total actual collected weight must be greater than zero", "INVALID_WEIGHT");
  }

  let collectionDate = new Date();
  if (payload.collectionDate) {
    const parsed = parseDateOnly(payload.collectionDate);
    if (!parsed) throw ApiError.badRequest("Collection date is invalid", "INVALID_DATE");
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    if (parsed.getTime() > endOfToday.getTime()) {
      throw ApiError.badRequest("Collection date cannot be in the future", "INVALID_DATE");
    }
    collectionDate = parsed;
  }

  // Final fee is always computed on the server from actual weights and the
  // unit price snapshots saved when the request was created.
  const finalFee = round2(
    updatedItems.reduce((sum, item) => sum + item.actualWeight * item.pricePerKgSnapshot, 0)
  );

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    {
      _id: request._id,
      operatorId: operator.id,
      requestStatus: REQUEST_STATUS.SCHEDULED,
    },
    {
      $set: {
        items: updatedItems,
        collectionNotes: payload.collectionNotes ?? "",
        collectionProof: payload.collectionProof || null,
        collectionDate,
        finalFee,
        requestStatus: REQUEST_STATUS.COLLECTED,
        collectedAt: now,
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("The request status changed. Please refresh and try again.", "INVALID_STATUS_TRANSITION");
  }

  await createNotification({
    userId: request.customerId,
    title: "Waste collected",
    message: `We collected ${totalActualWeight} kg of waste for request ${request.requestNumber}. The calculated final fee is $${finalFee.toFixed(2)}.`,
    type: NOTIFICATION_TYPES.WASTE_COLLECTED,
    relatedRequestId: request._id,
  });

  return serializeRequest(await loadPopulatedRequest(request._id));
}

export async function confirmFinalFee(operator, id) {
  const request = await findAssignedRequest(operator, id);

  if (request.requestStatus !== REQUEST_STATUS.COLLECTED) {
    throw ApiError.conflict(
      `Only collected requests can be moved to awaiting payment (current status: ${request.requestStatus})`,
      "INVALID_STATUS_TRANSITION"
    );
  }

  if (request.finalFee == null) {
    throw ApiError.conflict("The final fee has not been calculated yet", "FINAL_FEE_MISSING");
  }

  const updated = await CollectionRequest.findOneAndUpdate(
    {
      _id: request._id,
      operatorId: operator.id,
      requestStatus: REQUEST_STATUS.COLLECTED,
    },
    {
      $set: {
        requestStatus: REQUEST_STATUS.AWAITING_PAYMENT,
        paymentStatus: PAYMENT_STATUS.UNPAID,
        feeConfirmedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("The request status changed. Please refresh and try again.", "INVALID_STATUS_TRANSITION");
  }

  await createNotification({
    userId: request.customerId,
    title: "Payment due",
    message: `The final fee for request ${request.requestNumber} is $${Number(request.finalFee).toFixed(2)}. Please complete the payment from your dashboard.`,
    type: NOTIFICATION_TYPES.PAYMENT_DUE,
    relatedRequestId: request._id,
  });

  return serializeRequest(await loadPopulatedRequest(request._id));
}

export async function completeRequest(operator, id) {
  const request = await findAssignedRequest(operator, id);

  if (request.requestStatus !== REQUEST_STATUS.PAID) {
    throw ApiError.conflict(
      `Only paid requests can be completed (current status: ${request.requestStatus})`,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const processed = await Recycling.find({
    requestId: request._id,
    processingStatus: PROCESSING_STATUS.PROCESSED,
  })
    .select("categoryId")
    .lean();

  const processedIds = new Set(processed.map((record) => String(record.categoryId)));
  const allProcessed = request.items.every((item) => processedIds.has(String(item.categoryId)));

  if (!allProcessed) {
    throw ApiError.conflict(
      "Every waste category must have a processed recycling record before the request can be completed",
      "RECYCLING_INCOMPLETE"
    );
  }

  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: request._id, operatorId: operator.id, requestStatus: REQUEST_STATUS.PAID },
    { $set: { requestStatus: REQUEST_STATUS.COMPLETED, completedAt: new Date() } },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw ApiError.conflict("The request status changed. Please refresh and try again.", "INVALID_STATUS_TRANSITION");
  }

  await createNotification({
    userId: request.customerId,
    title: "Request completed",
    message: `Your collection request ${request.requestNumber} is complete. All collected waste has been sorted and processed. Thank you for recycling with EcoCollect!`,
    type: NOTIFICATION_TYPES.REQUEST_COMPLETED,
    relatedRequestId: request._id,
  });

  return serializeRequest(await loadPopulatedRequest(request._id));
}
