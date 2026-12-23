import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as recyclingService from "./service.js";

export const getRecyclingRecords = asyncHandler(async (req, res) => {
  const data = await recyclingService.listRecycling(req.user, req.validatedQuery ?? {});
  return ok(res, "Recycling records fetched successfully", data);
});

export const createRecycling = asyncHandler(async (req, res) => {
  const record = await recyclingService.createRecycling(req.user, req.body);
  return created(res, "Recycling record saved successfully", { record });
});

export const updateRecycling = asyncHandler(async (req, res) => {
  const record = await recyclingService.updateRecycling(req.user, req.params.id, req.body);
  return ok(res, "Recycling record updated successfully", { record });
});

export const processRecycling = asyncHandler(async (req, res) => {
  const record = await recyclingService.processRecycling(req.user, req.params.id);
  return ok(res, "Recycling record processed successfully", { record });
});
