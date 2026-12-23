import { asyncHandler } from "../../utils/asyncHandler.js";
import { ok } from "../../utils/ApiResponse.js";
import * as dashboardService from "./service.js";

export const getCustomerDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getCustomerDashboard(req.user.id);
  return ok(res, "Customer dashboard fetched successfully", data);
});

export const getOperatorDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getOperatorDashboard(req.user.id);
  return ok(res, "Operator dashboard fetched successfully", data);
});

export const getAdminDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getAdminDashboard();
  return ok(res, "Admin dashboard fetched successfully", data);
});
