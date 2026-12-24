import mongoose from "mongoose";
import env from "../../config/env.js";
import ApiError from "../../utils/ApiError.js";
import { COLLECTED_STATUSES, ROLES } from "../../utils/constants.js";
import { buildPaginationMeta, escapeRegex, parsePagination } from "../../utils/pagination.js";
import { User, serializeUser } from "../user/model.js";
import { CollectionRequest } from "../request/model.js";
import { Recycling } from "../recycling/model.js";

/**
 * Creates an Operator account through Better Auth's own sign-up endpoint
 * (running in Next.js) so the password is hashed by Better Auth. Express then
 * promotes the fresh account to OPERATOR. The public sign-up flow always
 * creates CUSTOMER accounts, so this server-to-server promotion is the only
 * way an Operator account comes into existence.
 */
export async function createOperator(payload) {
  const email = payload.email.toLowerCase();

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw ApiError.conflict("An account with this email already exists", "EMAIL_IN_USE");
  }

  let response;
  try {
    response = await fetch(`${env.frontendUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: env.frontendUrl,
      },
      body: JSON.stringify({
        name: payload.name,
        email,
        password: payload.password,
        phone: payload.phone,
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    console.error("[operator] Better Auth sign-up request failed:", error?.message ?? error);
    throw ApiError.serviceUnavailable(
      "The authentication service is unavailable. Please try again in a moment.",
      "AUTH_SERVICE_UNAVAILABLE"
    );
  }

  const body = await response.json().catch(() => null);

  if (!response.ok || !body?.user?.id) {
    const message =
      typeof body?.message === "string" && body.message
        ? body.message
        : "Could not create the operator account";
    if (response.status === 422 || response.status === 400) {
      throw ApiError.badRequest(message, "OPERATOR_CREATE_FAILED");
    }
    if (response.status === 409) {
      throw ApiError.conflict("An account with this email already exists", "EMAIL_IN_USE");
    }
    throw new ApiError(502, message, "AUTH_SERVICE_ERROR");
  }

  const userId = body.user.id;

  try {
    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { role: ROLES.OPERATOR, isActive: true, phone: payload.phone, name: payload.name } },
      { returnDocument: "after", runValidators: true }
    ).lean();

    if (!updated) throw new Error("Operator user document was not found after sign-up");
    return serializeUser(updated);
  } catch (error) {
    // Roll back the half-created account so the email is not left in use.
    try {
      const db = mongoose.connection.db;
      const objectId = new mongoose.Types.ObjectId(userId);
      await Promise.all([
        db.collection("user").deleteOne({ _id: objectId }),
        db.collection("account").deleteMany({ userId: objectId }),
        db.collection("session").deleteMany({ userId: objectId }),
      ]);
    } catch (cleanupError) {
      console.error("[operator] rollback failed:", cleanupError?.message ?? cleanupError);
    }
    throw error;
  }
}

async function operatorStatsMap(operatorIds) {
  if (operatorIds.length === 0) return new Map();

  const rows = await CollectionRequest.aggregate([
    { $match: { operatorId: { $in: operatorIds } } },
    {
      $group: {
        _id: "$operatorId",
        assignedRequests: { $sum: 1 },
        completedRequests: {
          $sum: { $cond: [{ $eq: ["$requestStatus", "COMPLETED"] }, 1, 0] },
        },
        activeRequests: {
          $sum: {
            $cond: [
              { $in: ["$requestStatus", ["APPROVED", "SCHEDULED", "COLLECTED", "AWAITING_PAYMENT", "PAID"]] },
              1,
              0,
            ],
          },
        },
        totalCollectedWeight: {
          $sum: {
            $cond: [
              { $in: ["$requestStatus", COLLECTED_STATUSES] },
              {
                $sum: {
                  $map: {
                    input: "$items",
                    as: "item",
                    in: { $ifNull: ["$$item.actualWeight", 0] },
                  },
                },
              },
              0,
            ],
          },
        },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
}

function emptyStats() {
  return { assignedRequests: 0, completedRequests: 0, activeRequests: 0, totalCollectedWeight: 0 };
}

export async function listOperators(query = {}) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 10, maxLimit: 100 });
  const filter = { role: ROLES.OPERATOR };

  if (query.status === "active") filter.isActive = { $ne: false };
  if (query.status === "inactive") filter.isActive = false;

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const [operators, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  const stats = await operatorStatsMap(operators.map((operator) => operator._id));

  return {
    items: operators.map((operator) => ({
      ...serializeUser(operator),
      stats: stats.get(String(operator._id)) ?? emptyStats(),
    })),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

export async function listActiveOperators() {
  const operators = await User.find({ role: ROLES.OPERATOR, isActive: { $ne: false } })
    .select("name email phone")
    .sort({ name: 1 })
    .lean();
  return operators.map((operator) => ({
    id: String(operator._id),
    name: operator.name,
    email: operator.email,
    phone: operator.phone ?? null,
  }));
}

export async function getOperatorById(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid operator id", "INVALID_ID");

  const operator = await User.findOne({ _id: id, role: ROLES.OPERATOR }).lean();
  if (!operator) throw ApiError.notFound("Operator not found", "NOT_FOUND");

  const [stats, assignedRequests, recyclingCount] = await Promise.all([
    operatorStatsMap([operator._id]),
    CollectionRequest.find({ operatorId: operator._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("customerId", "name email phone")
      .select("requestNumber requestStatus paymentStatus preferredDate estimatedFee finalFee items createdAt customerId")
      .lean(),
    Recycling.countDocuments({ operatorId: operator._id }),
  ]);

  return {
    operator: {
      ...serializeUser(operator),
      stats: { ...(stats.get(String(operator._id)) ?? emptyStats()), recyclingRecords: recyclingCount },
    },
    assignedRequests: assignedRequests.map((request) => ({
      id: String(request._id),
      requestNumber: request.requestNumber,
      customerName: request.customerId?.name ?? "Unknown customer",
      requestStatus: request.requestStatus,
      paymentStatus: request.paymentStatus,
      preferredDate: request.preferredDate,
      estimatedFee: request.estimatedFee,
      finalFee: request.finalFee,
      categories: request.items.map((item) => item.categoryNameSnapshot),
      estimatedWeight: request.items.reduce((sum, item) => sum + (item.estimatedWeight ?? 0), 0),
      createdAt: request.createdAt,
    })),
  };
}

export async function updateOperator(id, payload) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid operator id", "INVALID_ID");

  const operator = await User.findOne({ _id: id, role: ROLES.OPERATOR });
  if (!operator) throw ApiError.notFound("Operator not found", "NOT_FOUND");

  if (payload.name !== undefined) operator.name = payload.name;
  if (payload.phone !== undefined) operator.phone = payload.phone;
  if (payload.isActive !== undefined) operator.isActive = payload.isActive;

  await operator.save();

  // Deactivating an operator immediately revokes their Better Auth sessions.
  // verifyToken also checks isActive on every request, so API access stops
  // even if a session document somehow survived.
  if (payload.isActive === false) {
    await mongoose.connection
      .collection("session")
      .deleteMany({ userId: operator._id })
      .catch(() => {});
  }

  return serializeUser(operator.toObject());
}

export async function deleteOperator(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest("Invalid operator id", "INVALID_ID");

  const operator = await User.findOne({ _id: id, role: ROLES.OPERATOR }).lean();
  if (!operator) throw ApiError.notFound("Operator not found", "NOT_FOUND");

  const [assignedCount, recyclingCount] = await Promise.all([
    CollectionRequest.countDocuments({ operatorId: operator._id }),
    Recycling.countDocuments({ operatorId: operator._id }),
  ]);

  if (assignedCount > 0 || recyclingCount > 0) {
    throw ApiError.conflict(
      "This operator has collection or recycling records and cannot be deleted. Deactivate the account instead.",
      "OPERATOR_IN_USE"
    );
  }

  const db = mongoose.connection.db;
  await Promise.all([
    db.collection("user").deleteOne({ _id: operator._id }),
    db.collection("account").deleteMany({ userId: operator._id }),
    db.collection("session").deleteMany({ userId: operator._id }),
  ]);

  return { id: String(operator._id) };
}
