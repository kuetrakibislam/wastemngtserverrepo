import mongoose from "mongoose";
import { Notification } from "./model.js";
import { User } from "../user/model.js";
import { ROLES } from "../../utils/constants.js";
import ApiError from "../../utils/ApiError.js";
import { buildPaginationMeta, parsePagination } from "../../utils/pagination.js";

/**
 * Creates one notification. Notifications are a side effect of business
 * actions, so a failure here is logged but never rolls back the action.
 */
export async function createNotification({ userId, title, message, type, relatedRequestId = null }) {
  if (!userId) return null;
  try {
    return await Notification.create({
      userId,
      title,
      message,
      type,
      relatedRequestId: relatedRequestId ?? null,
    });
  } catch (error) {
    console.error("[notification] failed to create notification:", error?.message ?? error);
    return null;
  }
}

export async function createNotifications(entries) {
  const valid = entries.filter((entry) => entry?.userId);
  if (valid.length === 0) return [];
  try {
    return await Notification.insertMany(
      valid.map((entry) => ({
        userId: entry.userId,
        title: entry.title,
        message: entry.message,
        type: entry.type,
        relatedRequestId: entry.relatedRequestId ?? null,
      }))
    );
  } catch (error) {
    console.error("[notification] failed to create notifications:", error?.message ?? error);
    return [];
  }
}

/** Notifies every active admin (for example about a new collection request). */
export async function notifyAdmins({ title, message, type, relatedRequestId = null }) {
  const admins = await User.find({ role: ROLES.ADMIN, isActive: { $ne: false } })
    .select("_id")
    .lean();

  return createNotifications(
    admins.map((admin) => ({
      userId: admin._id,
      title,
      message,
      type,
      relatedRequestId,
    }))
  );
}

export async function listNotifications(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 15, maxLimit: 50 });
  const filter = { userId: new mongoose.Types.ObjectId(userId) };

  if (query.unread === "true" || query.unread === true) {
    filter.isRead = false;
  }

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId: filter.userId, isRead: false }),
  ]);

  return {
    items: items.map((item) => ({
      id: String(item._id),
      title: item.title,
      message: item.message,
      type: item.type,
      relatedRequestId: item.relatedRequestId ? String(item.relatedRequestId) : null,
      isRead: item.isRead === true,
      createdAt: item.createdAt,
    })),
    unreadCount,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

export async function markNotificationRead(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) {
    throw ApiError.badRequest("Invalid notification id", "INVALID_ID");
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { isRead: true } },
    { returnDocument: "after" }
  ).lean();

  if (!notification) {
    throw ApiError.notFound("Notification not found", "NOT_FOUND");
  }

  return {
    id: String(notification._id),
    isRead: true,
  };
}

export async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true } }
  );
  return { modifiedCount: result.modifiedCount ?? 0 };
}
