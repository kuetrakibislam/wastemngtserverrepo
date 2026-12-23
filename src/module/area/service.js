import mongoose from "mongoose";
import { Area } from "./model.js";
import { CollectionRequest } from "../request/model.js";
import ApiError from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/pagination.js";

function serializeArea(area, requestCount) {
  return {
    id: String(area._id),
    areaName: area.areaName,
    city: area.city,
    district: area.district ?? "",
    description: area.description ?? "",
    isActive: area.isActive !== false,
    ...(requestCount !== undefined ? { requestCount } : {}),
    createdAt: area.createdAt,
    updatedAt: area.updatedAt,
  };
}

export async function listAreas({ includeInactive = false, search = "", city = "" } = {}) {
  const filter = {};
  if (!includeInactive) filter.isActive = true;
  if (city) filter.city = new RegExp(`^${escapeRegex(city)}$`, "i");
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ areaName: regex }, { city: regex }, { district: regex }];
  }

  const areas = await Area.find(filter).sort({ city: 1, areaName: 1 }).lean();

  if (!includeInactive) {
    return areas.map((area) => serializeArea(area));
  }

  const usage = await CollectionRequest.aggregate([
    { $group: { _id: "$areaId", count: { $sum: 1 } } },
  ]);
  const usageMap = new Map(usage.map((row) => [String(row._id), row.count]));

  return areas.map((area) => serializeArea(area, usageMap.get(String(area._id)) ?? 0));
}

export async function getAreaById(id, { includeInactive = false } = {}) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid area id", "INVALID_ID");
  }
  const area = await Area.findById(id).lean();
  if (!area || (!includeInactive && area.isActive === false)) {
    throw ApiError.notFound("Service area not found", "NOT_FOUND");
  }
  return serializeArea(area);
}

async function assertUniqueArea(areaName, city, excludeId = null) {
  const filter = {
    areaName: new RegExp(`^${escapeRegex(areaName)}$`, "i"),
    city: new RegExp(`^${escapeRegex(city)}$`, "i"),
  };
  if (excludeId) filter._id = { $ne: excludeId };
  const duplicate = await Area.findOne(filter).lean();
  if (duplicate) {
    throw ApiError.conflict(
      "A service area with this name already exists in this city",
      "AREA_EXISTS"
    );
  }
}

export async function createArea(payload) {
  await assertUniqueArea(payload.areaName, payload.city);
  const area = await Area.create(payload);
  return serializeArea(area.toObject());
}

export async function updateArea(id, payload) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid area id", "INVALID_ID");
  }

  const area = await Area.findById(id);
  if (!area) throw ApiError.notFound("Service area not found", "NOT_FOUND");

  const nextName = payload.areaName ?? area.areaName;
  const nextCity = payload.city ?? area.city;
  if (nextName.toLowerCase() !== area.areaName.toLowerCase() || nextCity.toLowerCase() !== area.city.toLowerCase()) {
    await assertUniqueArea(nextName, nextCity, area._id);
  }

  if (payload.areaName !== undefined) area.areaName = payload.areaName;
  if (payload.city !== undefined) area.city = payload.city;
  if (payload.district !== undefined) area.district = payload.district;
  if (payload.description !== undefined) area.description = payload.description;
  if (payload.isActive !== undefined) area.isActive = payload.isActive;

  await area.save();
  return serializeArea(area.toObject());
}

export async function deleteArea(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid area id", "INVALID_ID");
  }

  const area = await Area.findById(id);
  if (!area) throw ApiError.notFound("Service area not found", "NOT_FOUND");

  const usedCount = await CollectionRequest.countDocuments({ areaId: area._id });
  if (usedCount > 0) {
    throw ApiError.conflict(
      `This area is used in ${usedCount} collection request(s) and cannot be deleted. Deactivate it instead.`,
      "AREA_IN_USE"
    );
  }

  await area.deleteOne();
  return { id: String(area._id) };
}
