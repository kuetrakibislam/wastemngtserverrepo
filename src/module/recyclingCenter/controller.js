import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as centerService from "./service.js";

export const getRecyclingCenters = asyncHandler(async (req, res) => {
  const includeInactive = req.user?.role === "ADMIN" && req.query.all === "true";
  const centers = await centerService.listRecyclingCenters({ includeInactive });
  return ok(res, "Recycling centers fetched successfully", { centers });
});

export const createRecyclingCenter = asyncHandler(async (req, res) => {
  const center = await centerService.createRecyclingCenter(req.body);
  return created(res, "Recycling center created successfully", { center });
});

export const updateRecyclingCenter = asyncHandler(async (req, res) => {
  const center = await centerService.updateRecyclingCenter(req.params.id, req.body);
  return ok(res, "Recycling center updated successfully", { center });
});

export const deleteRecyclingCenter = asyncHandler(async (req, res) => {
  const data = await centerService.deleteRecyclingCenter(req.params.id);
  return ok(res, "Recycling center deleted successfully", data);
});
