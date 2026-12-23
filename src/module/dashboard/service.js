import mongoose from "mongoose";
import { CollectionRequest } from "../request/model.js";
import { Payment } from "../payment/model.js";
import { Recycling } from "../recycling/model.js";
import { User } from "../user/model.js";
import { serializeRequest } from "../request/service.js";
import {
  COLLECTED_STATUSES,
  PAYMENT_STATUS,
  PROCESSING_STATUS,
  REQUEST_STATUS,
  ROLES,
} from "../../utils/constants.js";
import { round2 } from "../../utils/pagination.js";

const REQUEST_POPULATE = [
  { path: "customerId", select: "name email phone" },
  { path: "operatorId", select: "name email phone" },
  { path: "areaId", select: "areaName city district" },
];

const STATUS_ORDER = Object.values(REQUEST_STATUS);

/** Builds the last N month buckets (oldest first) for date-aware charts. */
function buildMonthBuckets(count) {
  const now = new Date();
  const buckets = [];

  for (let i = count - 1; i >= 0; i -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: `${date.toLocaleString("en-US", { month: "short" })} ${String(date.getFullYear()).slice(2)}`,
      start: date,
    });
  }
  return buckets;
}

function fillMonthly(rows, buckets, valueBuilder) {
  const byKey = new Map(rows.map((row) => [row._id, row]));
  return buckets.map((bucket) => ({
    month: bucket.key,
    label: bucket.label,
    ...valueBuilder(byKey.get(bucket.key)),
  }));
}

function toStatusDistribution(rows) {
  const map = new Map(rows.map((row) => [row._id, row.count]));
  return STATUS_ORDER.map((status) => ({ status, count: map.get(status) ?? 0 }));
}

function sumStatuses(rows, statuses) {
  return rows
    .filter((row) => statuses.includes(row._id))
    .reduce((sum, row) => sum + row.count, 0);
}

function sumItemsWeightExpression() {
  return {
    $sum: {
      $map: {
        input: "$items",
        as: "item",
        in: { $ifNull: ["$$item.actualWeight", 0] },
      },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Customer dashboard                                                         */
/* -------------------------------------------------------------------------- */

export async function getCustomerDashboard(userId) {
  const customerId = new mongoose.Types.ObjectId(userId);
  const buckets = buildMonthBuckets(6);
  const rangeStart = buckets[0].start;

  const [statusRows, weightRows, paidRows, recentDocs, monthlyRows, recyclingRows, historyDocs] =
    await Promise.all([
      CollectionRequest.aggregate([
        { $match: { customerId } },
        { $group: { _id: "$requestStatus", count: { $sum: 1 } } },
      ]),
      CollectionRequest.aggregate([
        { $match: { customerId, requestStatus: { $in: COLLECTED_STATUSES } } },
        { $unwind: "$items" },
        { $match: { "items.actualWeight": { $ne: null } } },
        { $group: { _id: null, totalWaste: { $sum: "$items.actualWeight" } } },
      ]),
      Payment.aggregate([
        { $match: { customerId, paymentStatus: PAYMENT_STATUS.PAID } },
        { $group: { _id: null, totalPaid: { $sum: "$amount" }, payments: { $sum: 1 } } },
      ]),
      CollectionRequest.find({ customerId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .populate(REQUEST_POPULATE)
        .lean(),
      CollectionRequest.aggregate([
        { $match: { customerId, createdAt: { $gte: rangeStart } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            requests: { $sum: 1 },
          },
        },
      ]),
      Recycling.aggregate([
        {
          $lookup: {
            from: "collectionrequests",
            localField: "requestId",
            foreignField: "_id",
            as: "request",
          },
        },
        { $unwind: "$request" },
        { $match: { "request.customerId": customerId, processingStatus: PROCESSING_STATUS.PROCESSED } },
        {
          $group: {
            _id: null,
            recyclable: { $sum: "$recyclableWeight" },
            nonRecyclable: { $sum: "$nonRecyclableWeight" },
          },
        },
      ]),
      CollectionRequest.find({
        customerId,
        requestStatus: { $in: COLLECTED_STATUSES },
      })
        .sort({ collectedAt: -1, _id: -1 })
        .limit(5)
        .populate(REQUEST_POPULATE)
        .lean(),
    ]);

  const totalRequests = statusRows.reduce((sum, row) => sum + row.count, 0);
  const recycling = recyclingRows[0] ?? { recyclable: 0, nonRecyclable: 0 };

  return {
    cards: {
      totalRequests,
      pendingRequests: sumStatuses(statusRows, [REQUEST_STATUS.REQUESTED, REQUEST_STATUS.APPROVED]),
      scheduledPickups: sumStatuses(statusRows, [REQUEST_STATUS.SCHEDULED]),
      completedCollections: sumStatuses(statusRows, [REQUEST_STATUS.COMPLETED]),
      awaitingPayment: sumStatuses(statusRows, [REQUEST_STATUS.AWAITING_PAYMENT]),
      totalWasteCollected: round2(weightRows[0]?.totalWaste ?? 0),
      totalAmountPaid: round2(paidRows[0]?.totalPaid ?? 0),
      totalPayments: paidRows[0]?.payments ?? 0,
      totalRecycledWeight: round2(recycling.recyclable ?? 0),
      totalNonRecyclableWeight: round2(recycling.nonRecyclable ?? 0),
    },
    statusDistribution: toStatusDistribution(statusRows),
    monthlyRequests: fillMonthly(monthlyRows, buckets, (row) => ({ requests: row?.requests ?? 0 })),
    recentRequests: recentDocs.map(serializeRequest),
    collectionHistory: historyDocs.map(serializeRequest),
  };
}

/* -------------------------------------------------------------------------- */
/* Operator dashboard                                                         */
/* -------------------------------------------------------------------------- */

export async function getOperatorDashboard(userId) {
  const operatorId = new mongoose.Types.ObjectId(userId);
  const buckets = buildMonthBuckets(6);
  const rangeStart = buckets[0].start;

  const [statusRows, weightRows, categoryRows, monthlyRows, recentDocs] = await Promise.all([
    CollectionRequest.aggregate([
      { $match: { operatorId } },
      { $group: { _id: "$requestStatus", count: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate([
      { $match: { operatorId, requestStatus: { $in: COLLECTED_STATUSES } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeight": { $ne: null } } },
      { $group: { _id: null, totalWaste: { $sum: "$items.actualWeight" } } },
    ]),
    CollectionRequest.aggregate([
      { $match: { operatorId, requestStatus: { $in: COLLECTED_STATUSES } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeight": { $ne: null } } },
      {
        $group: {
          _id: "$items.categoryNameSnapshot",
          weight: { $sum: "$items.actualWeight" },
          entries: { $sum: 1 },
        },
      },
      { $sort: { weight: -1 } },
    ]),
    CollectionRequest.aggregate([
      {
        $match: {
          operatorId,
          requestStatus: { $in: COLLECTED_STATUSES },
          collectedAt: { $gte: rangeStart },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$collectedAt" } },
          collections: { $sum: 1 },
          weight: { $sum: sumItemsWeightExpression() },
        },
      },
    ]),
    CollectionRequest.find({ operatorId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate(REQUEST_POPULATE)
      .lean(),
  ]);

  const totalAssigned = statusRows.reduce((sum, row) => sum + row.count, 0);

  return {
    cards: {
      totalAssignedRequests: totalAssigned,
      newAssignedRequests: sumStatuses(statusRows, [REQUEST_STATUS.APPROVED]),
      scheduledPickups: sumStatuses(statusRows, [REQUEST_STATUS.SCHEDULED]),
      collectedRequests: sumStatuses(statusRows, [
        REQUEST_STATUS.COLLECTED,
        REQUEST_STATUS.AWAITING_PAYMENT,
        REQUEST_STATUS.PAID,
      ]),
      completedRequests: sumStatuses(statusRows, [REQUEST_STATUS.COMPLETED]),
      totalCollectedWaste: round2(weightRows[0]?.totalWaste ?? 0),
    },
    statusDistribution: toStatusDistribution(statusRows),
    categoryDistribution: categoryRows.map((row) => ({
      category: row._id ?? "Uncategorised",
      weight: round2(row.weight),
      entries: row.entries,
    })),
    monthlyCollections: fillMonthly(monthlyRows, buckets, (row) => ({
      collections: row?.collections ?? 0,
      weight: round2(row?.weight ?? 0),
    })),
    recentRequests: recentDocs.map(serializeRequest),
  };
}

/* -------------------------------------------------------------------------- */
/* Admin dashboard                                                            */
/* -------------------------------------------------------------------------- */

export async function getAdminDashboard() {
  const buckets = buildMonthBuckets(12);
  const rangeStart = buckets[0].start;

  const [
    totalCustomers,
    totalOperators,
    statusRows,
    weightRows,
    recyclingRows,
    revenueRows,
    monthlyRequestRows,
    monthlyRevenueRows,
    categoryRows,
    areaRows,
    centerRows,
    categoryRecyclingRows,
    recentDocs,
  ] = await Promise.all([
    User.countDocuments({ role: ROLES.CUSTOMER }),
    User.countDocuments({ role: ROLES.OPERATOR }),
    CollectionRequest.aggregate([{ $group: { _id: "$requestStatus", count: { $sum: 1 } } }]),
    CollectionRequest.aggregate([
      { $match: { requestStatus: { $in: COLLECTED_STATUSES } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeight": { $ne: null } } },
      { $group: { _id: null, totalWaste: { $sum: "$items.actualWeight" } } },
    ]),
    Recycling.aggregate([
      { $match: { processingStatus: PROCESSING_STATUS.PROCESSED } },
      {
        $group: {
          _id: null,
          recyclable: { $sum: "$recyclableWeight" },
          nonRecyclable: { $sum: "$nonRecyclableWeight" },
          actual: { $sum: "$actualWeight" },
          records: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, total: { $sum: "$amount" }, payments: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate([
      { $match: { createdAt: { $gte: rangeStart } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          requests: { $sum: 1 },
          weight: { $sum: sumItemsWeightExpression() },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID, paidAt: { $gte: rangeStart } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
          revenue: { $sum: "$amount" },
          payments: { $sum: 1 },
        },
      },
    ]),
    CollectionRequest.aggregate([
      { $match: { requestStatus: { $in: COLLECTED_STATUSES } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeight": { $ne: null } } },
      {
        $group: {
          _id: "$items.categoryNameSnapshot",
          weight: { $sum: "$items.actualWeight" },
          entries: { $sum: 1 },
        },
      },
      { $sort: { weight: -1 } },
    ]),
    CollectionRequest.aggregate([
      {
        $group: {
          _id: { areaName: "$areaNameSnapshot", city: "$citySnapshot" },
          requests: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ["$requestStatus", REQUEST_STATUS.COMPLETED] }, 1, 0] },
          },
          totalWeight: { $sum: sumItemsWeightExpression() },
          revenue: {
            $sum: {
              $cond: [
                { $eq: ["$paymentStatus", PAYMENT_STATUS.PAID] },
                { $ifNull: ["$finalFee", 0] },
                0,
              ],
            },
          },
        },
      },
      { $sort: { requests: -1, totalWeight: -1 } },
      { $limit: 12 },
    ]),
    Recycling.aggregate([
      { $match: { recyclingCenterId: { $ne: null } } },
      {
        $group: {
          _id: "$recyclingCenterId",
          records: { $sum: 1 },
          processedRecords: {
            $sum: { $cond: [{ $eq: ["$processingStatus", PROCESSING_STATUS.PROCESSED] }, 1, 0] },
          },
          actualWeight: { $sum: "$actualWeight" },
          recyclableWeight: { $sum: "$recyclableWeight" },
          nonRecyclableWeight: { $sum: "$nonRecyclableWeight" },
        },
      },
      {
        $lookup: {
          from: "recyclingcenters",
          localField: "_id",
          foreignField: "_id",
          as: "center",
        },
      },
      { $unwind: { path: "$center", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          centerId: { $toString: "$_id" },
          name: { $ifNull: ["$center.name", "Unknown center"] },
          location: { $ifNull: ["$center.location", ""] },
          records: 1,
          processedRecords: 1,
          actualWeight: 1,
          recyclableWeight: 1,
          nonRecyclableWeight: 1,
        },
      },
      { $sort: { recyclableWeight: -1, records: -1 } },
    ]),
    Recycling.aggregate([
      { $match: { processingStatus: PROCESSING_STATUS.PROCESSED } },
      {
        $group: {
          _id: "$categoryNameSnapshot",
          records: { $sum: 1 },
          actualWeight: { $sum: "$actualWeight" },
          recyclableWeight: { $sum: "$recyclableWeight" },
          nonRecyclableWeight: { $sum: "$nonRecyclableWeight" },
        },
      },
      { $sort: { recyclableWeight: -1 } },
    ]),
    CollectionRequest.find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate(REQUEST_POPULATE)
      .lean(),
  ]);

  const recycling = recyclingRows[0] ?? { recyclable: 0, nonRecyclable: 0, actual: 0, records: 0 };

  return {
    cards: {
      totalCustomers,
      totalOperators,
      totalCollectionRequests: statusRows.reduce((sum, row) => sum + row.count, 0),
      pendingRequests: sumStatuses(statusRows, [REQUEST_STATUS.REQUESTED]),
      scheduledPickups: sumStatuses(statusRows, [REQUEST_STATUS.SCHEDULED]),
      completedRequests: sumStatuses(statusRows, [REQUEST_STATUS.COMPLETED]),
      totalWasteCollected: round2(weightRows[0]?.totalWaste ?? 0),
      totalRecycledWaste: round2(recycling.recyclable ?? 0),
      totalNonRecyclableWaste: round2(recycling.nonRecyclable ?? 0),
      totalRevenue: round2(revenueRows[0]?.total ?? 0),
      totalPayments: revenueRows[0]?.payments ?? 0,
    },
    statusDistribution: toStatusDistribution(statusRows),
    monthlyRequests: fillMonthly(monthlyRequestRows, buckets, (row) => ({
      requests: row?.requests ?? 0,
      weight: round2(row?.weight ?? 0),
    })),
    monthlyRevenue: fillMonthly(monthlyRevenueRows, buckets, (row) => ({
      revenue: round2(row?.revenue ?? 0),
      payments: row?.payments ?? 0,
    })),
    categoryDistribution: categoryRows.map((row) => ({
      category: row._id ?? "Uncategorised",
      weight: round2(row.weight),
      entries: row.entries,
    })),
    recycledVsNonRecycled: [
      { name: "Recyclable", weight: round2(recycling.recyclable ?? 0) },
      { name: "Non-recyclable", weight: round2(recycling.nonRecyclable ?? 0) },
    ],
    areaStats: areaRows.map((row) => ({
      areaName: row._id?.areaName ?? "Unknown area",
      city: row._id?.city ?? "",
      requests: row.requests,
      completed: row.completed,
      totalWeight: round2(row.totalWeight ?? 0),
      revenue: round2(row.revenue ?? 0),
    })),
    recyclingCenterPerformance: centerRows.map((row) => ({
      centerId: row.centerId,
      name: row.name,
      location: row.location,
      records: row.records,
      processedRecords: row.processedRecords,
      actualWeight: round2(row.actualWeight),
      recyclableWeight: round2(row.recyclableWeight),
      nonRecyclableWeight: round2(row.nonRecyclableWeight),
    })),
    categoryRecyclingStats: categoryRecyclingRows.map((row) => ({
      category: row._id ?? "Uncategorised",
      records: row.records,
      actualWeight: round2(row.actualWeight),
      recyclableWeight: round2(row.recyclableWeight),
      nonRecyclableWeight: round2(row.nonRecyclableWeight),
    })),
    recentRequests: recentDocs.map(serializeRequest),
  };
}
