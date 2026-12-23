import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as areaService from "./service.js";

export const getAreas = asyncHandler(async (req, res) => {
  const { search, city } = req.validatedQuery ?? {};
  const areas = await areaService.listAreas({ includeInactive: false, search, city });
  return ok(res, "Service areas fetched successfully", { areas });
});

export const getAllAreas = asyncHandler(async (req, res) => {
  const { search, city } = req.validatedQuery ?? {};
  const areas = await areaService.listAreas({ includeInactive: true, search, city });
  return ok(res, "Service areas fetched successfully", { areas });
});

export const getArea = asyncHandler(async (req, res) => {
  const area = await areaService.getAreaById(req.params.id);
  return ok(res, "Service area fetched successfully", { area });
});

export const createArea = asyncHandler(async (req, res) => {
  const area = await areaService.createArea(req.body);
  return created(res, "Service area created successfully", { area });
});

export const updateArea = asyncHandler(async (req, res) => {
  const area = await areaService.updateArea(req.params.id, req.body);
  return ok(res, "Service area updated successfully", { area });
});

export const deleteArea = asyncHandler(async (req, res) => {
  const data = await areaService.deleteArea(req.params.id);
  return ok(res, "Service area deleted successfully", data);
});
