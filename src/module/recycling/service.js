import mongoose from "mongoose";
import { Recycling } from "./model.js";
import { RecyclingCenter } from "../recyclingCenter/model.js";
import { CollectionRequest } from "../request/model.js";
import { createNotification } from "../notification/service.js";
import ApiError from "../../utils/ApiError.js";
import {
  NOTIFICATION_TYPES,
  PROCESSING_STATUS,
  REQUEST_STATUS,
  ROLES,
} from "../../utils/constants.js";
import {
  buildPaginationMeta,
  parsePagination,
  round2,
} from "../../utils/pagination.js";

const RECYCLING_POPULATE = [
  { path: "requestId", select: "requestNumber requestStatus customerId" },
  { path: "recyclingCenterId", select: "name location" },
  { path: "operatorId", select: "name" },
];

export function serializeRecycling(record) {
  const request = record.requestId?._id ? record.requestId : null;
  const center = record.recyclingCenterId?._id ? record.recyclingCenterId : null;
  const operator = record.operatorId?._id ? record.operatorId : null;

  return {
    id: String(record._id),
    requestId: request ? String(request._id) : String(record.requestId),
    requestNumber: request?.requestNumber ?? null,
    requestStatus: request?.requestStatus ?? null,
    operator: operator ? { id: String(operator._id), name: operator.name ?? null } : null,
    categoryId: String(record.categoryId),
    categoryName: record.categoryNameSnapshot,
    actualWeight: record.actualWeight,
    recyclableWeight: record.recyclableWeight,
    nonRecyclableWeight: record.nonRecyclableWeight,
    recyclingCenter: center
      ? { id: String(center._id), name: center.name, location: center.location }
      : null,
    processingNotes: record.processingNotes ?? "",
    processingStatus: record.processingStatus,
    processedAt: record.processedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Recyclable + non-recyclable must equal the actual collected weight for the
 * category. Weights are rounded to 2 decimals before comparing.
 */
function validateWeights(actualWeight, recyclableWeight, nonRecyclableWeight) {
  const actual = round2(actualWeight);
  const recyclable = round2(recyclableWeight);
  const nonRecyclable = round2(nonRecyclableWeight);

  if (recyclable < 0 || nonRecyclable < 0) {
    throw ApiError.badRequest("Weights cannot be negative", "INVALID_WEIGHT");
  }

  if (Math.abs(round2(recyclable + nonRecyclable) - actual) > 0.005) {
    throw ApiError.badRequest(
      `Recyclable weight + non-recyclable weight must equal the actual collected weight (${actual} kg)`,
      "WEIGHT_MISMATCH"
    );
  }

  return { actual, recyclable, nonRecyclable };
}

async function resolveCenter(centerId) {
  if (centerId === undefined) return undefined;
  if (centerId === null || centerId === "") return null;

  const center = await RecyclingCenter.findById(centerId).lean();
  if (!center || center.isActive === false) {
    throw ApiError.badRequest("Select an active recycling center", "CENTER_UNAVAILABLE");
  }
  return center;
}

async function findOwnedRecord(operator, id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid recycling record id", "INVALID_ID");

  const record = await Recycling.findById(id);
  if (!record) throw ApiError.notFound("Recycling record not found", "NOT_FOUND");

  if (String(record.operatorId) !== operator.id) {
    throw ApiError.forbidden("You can only manage recycling records you created", "FORBIDDEN");
  }
  return record;
}

export async function createRecycling(operator, payload) {
  const request = await CollectionRequest.findById(payload.requestId).lean();
  if (!request) throw ApiError.notFound("Collection request not found", "NOT_FOUND");

  if (!request.operatorId || String(request.operatorId) !== operator.id) {
    throw ApiError.forbidden(
      "You can only record recycling for collection requests assigned to you",
      "FORBIDDEN"
    );
  }

  if (request.requestStatus === REQUEST_STATUS.COMPLETED) {
    throw ApiError.conflict("This collection request is already completed", "REQUEST_COMPLETED");
  }

  // Recycling is only allowed after the payment has been verified.
  if (request.requestStatus !== REQUEST_STATUS.PAID || request.paymentStatus !== "PAID") {
    throw ApiError.conflict(
      "Recycling can only be recorded after the customer's payment has been verified",
      "PAYMENT_REQUIRED"
    );
  }

  const item = request.items.find((entry) => String(entry.categoryId) === payload.categoryId);
  if (!item) {
    throw ApiError.badRequest("This waste category is not part of the collection request", "INVALID_CATEGORY");
  }
  if (item.actualWeight == null) {
    throw ApiError.conflict("Actual collected weight is missing for this category", "ACTUAL_WEIGHT_MISSING");
  }

  const { recyclable, nonRecyclable } = validateWeights(
    item.actualWeight,
    payload.recyclableWeight,
    payload.nonRecyclableWeight
  );

  const existing = await Recycling.findOne({
    requestId: request._id,
    categoryId: item.categoryId,
  }).lean();

  if (existing) {
    throw ApiError.conflict(
      existing.processingStatus === PROCESSING_STATUS.PROCESSED
        ? "Recycling for this category has already been processed"
        : "A recycling record already exists for this category. Update the pending record instead.",
      "RECYCLING_EXISTS"
    );
  }

  const center = await resolveCenter(payload.recyclingCenterId);

  let record;
  try {
    record = await Recycling.create({
      requestId: request._id,
      operatorId: operator.id,
      categoryId: item.categoryId,
      categoryNameSnapshot: item.categoryNameSnapshot,
      actualWeight: round2(item.actualWeight),
      recyclableWeight: recyclable,
      nonRecyclableWeight: nonRecyclable,
      recyclingCenterId: center?._id ?? null,
      processingNotes: payload.processingNotes ?? "",
      processingStatus: PROCESSING_STATUS.PENDING,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw ApiError.conflict("A recycling record already exists for this category", "RECYCLING_EXISTS");
    }
    throw error;
  }

  const populated = await Recycling.findById(record._id).populate(RECYCLING_POPULATE).lean();
  return serializeRecycling(populated);
}

export async function updateRecycling(operator, id, payload) {
  const record = await findOwnedRecord(operator, id);

  if (record.processingStatus === PROCESSING_STATUS.PROCESSED) {
    throw ApiError.conflict("Processed recycling records cannot be modified", "ALREADY_PROCESSED");
  }

  const request = await CollectionRequest.findById(record.requestId).lean();
  if (!request || request.requestStatus !== REQUEST_STATUS.PAID) {
    throw ApiError.conflict(
      "Recycling records can only be updated while the request is awaiting recycling",
      "INVALID_STATUS_TRANSITION"
    );
  }

  const nextRecyclable = payload.recyclableWeight ?? record.recyclableWeight;
  const nextNonRecyclable = payload.nonRecyclableWeight ?? record.nonRecyclableWeight;
  const { recyclable, nonRecyclable } = validateWeights(
    record.actualWeight,
    nextRecyclable,
    nextNonRecyclable
  );

  const center = await resolveCenter(payload.recyclingCenterId);

  record.recyclableWeight = recyclable;
  record.nonRecyclableWeight = nonRecyclable;
  if (center !== undefined) record.recyclingCenterId = center?._id ?? null;
  if (payload.processingNotes !== undefined) record.processingNotes = payload.processingNotes;

  await record.save();

  const populated = await Recycling.findById(record._id).populate(RECYCLING_POPULATE).lean();
  return serializeRecycling(populated);
}

export async function processRecycling(operator, id) {
  const record = await findOwnedRecord(operator, id);

  if (record.processingStatus === PROCESSING_STATUS.PROCESSED) {
    throw ApiError.conflict("This recycling record has already been processed", "ALREADY_PROCESSED");
  }

  const request = await CollectionRequest.findById(record.requestId).lean();
  if (!request || request.requestStatus !== REQUEST_STATUS.PAID) {
    throw ApiError.conflict(
      "Recycling can only be processed while the request is in PAID status",
      "INVALID_STATUS_TRANSITION"
    );
  }

  const now = new Date();
  const updated = await Recycling.findOneAndUpdate(
    { _id: record._id, operatorId: operator.id, processingStatus: PROCESSING_STATUS.PENDING },
    { $set: { processingStatus: PROCESSING_STATUS.PROCESSED, processedAt: now } },
    { returnDocument: "after" }
  )
    .populate(RECYCLING_POPULATE)
    .lean();

  if (!updated) {
    throw ApiError.conflict("This recycling record has already been processed", "ALREADY_PROCESSED");
  }

  await createNotification({
    userId: request.customerId,
    title: "Recycling update",
    message: `${record.categoryNameSnapshot} from request ${request.requestNumber} has been processed: ${updated.recyclableWeight} kg recycled and ${updated.nonRecyclableWeight} kg non-recyclable.`,
    type: NOTIFICATION_TYPES.RECYCLING_COMPLETED,
    relatedRequestId: request._id,
  });

  return serializeRecycling(updated);
}

export async function listRecycling(user, query = {}) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const filter = {};

  if (user.role === ROLES.OPERATOR) {
    filter.operatorId = new mongoose.Types.ObjectId(user.id);
  } else if (user.role === ROLES.CUSTOMER) {
    const ownRequests = await CollectionRequest.find({ customerId: user.id }).select("_id").lean();
    filter.requestId = { $in: ownRequests.map((request) => request._id) };
  }

  if (query.status && query.status !== "ALL") filter.processingStatus = query.status;
  if (query.requestId) {
    const requestedId = new mongoose.Types.ObjectId(query.requestId);
    if (Array.isArray(filter.requestId?.$in)) {
      // Customers are already scoped to their own requests: intersect the two
      // filters so a foreign requestId can never widen the scope.
      filter.requestId = {
        $in: filter.requestId.$in.filter((id) => String(id) === String(requestedId)),
      };
    } else {
      filter.requestId = requestedId;
    }
  }

  const [records, total] = await Promise.all([
    Recycling.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate(RECYCLING_POPULATE)
      .lean(),
    Recycling.countDocuments(filter),
  ]);

  return {
    items: records.map(serializeRecycling),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}
