import { asyncHandler } from "../../utils/asyncHandler.js";
import { ok } from "../../utils/ApiResponse.js";
import * as notificationService from "./service.js";

export const getNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(req.user.id, req.query);
  return ok(res, "Notifications fetched successfully", data);
});

export const readNotification = asyncHandler(async (req, res) => {
  const data = await notificationService.markNotificationRead(req.user.id, req.params.id);
  return ok(res, "Notification marked as read", data);
});

export const readAllNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.markAllNotificationsRead(req.user.id);
  return ok(res, "All notifications marked as read", data);
});
