import mongoose from "mongoose";
import { Category } from "./model.js";
import { CollectionRequest } from "../request/model.js";
import ApiError from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/pagination.js";

export function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
}

async function ensureUniqueSlug(name, excludeId = null) {
  const base = slugify(name) || "category";
  let candidate = base;
  let counter = 2;

  // eslint-disable-next-line no-await-in-loop
  while (await Category.exists({ slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function serializeCategory(category, requestCount) {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
    acceptedWasteExamples: category.acceptedWasteExamples ?? [],
    pricePerKg: category.pricePerKg,
    isActive: category.isActive !== false,
    ...(requestCount !== undefined ? { requestCount } : {}),
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

/** Public listing returns active categories only; admins may request all. */
export async function listCategories({ includeInactive = false, search = "" } = {}) {
  const filter = {};
  if (!includeInactive) filter.isActive = true;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: regex }, { description: regex }, { acceptedWasteExamples: regex }];
  }

  const categories = await Category.find(filter).sort({ name: 1 }).lean();

  if (!includeInactive) {
    return categories.map((category) => serializeCategory(category));
  }

  // Admin view: attach how many collection requests reference each category.
  const usage = await CollectionRequest.aggregate([
    { $unwind: "$items" },
    { $group: { _id: "$items.categoryId", count: { $sum: 1 } } },
  ]);
  const usageMap = new Map(usage.map((row) => [String(row._id), row.count]));

  return categories.map((category) =>
    serializeCategory(category, usageMap.get(String(category._id)) ?? 0)
  );
}

export async function getCategoryById(id, { includeInactive = false } = {}) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid category id", "INVALID_ID");
  }
  const category = await Category.findById(id).lean();
  if (!category || (!includeInactive && category.isActive === false)) {
    throw ApiError.notFound("Category not found", "NOT_FOUND");
  }
  return serializeCategory(category);
}

export async function createCategory(payload) {
  const existing = await Category.findOne({ name: new RegExp(`^${escapeRegex(payload.name)}$`, "i") }).lean();
  if (existing) {
    throw ApiError.conflict("A category with this name already exists", "CATEGORY_EXISTS");
  }

  const category = await Category.create({
    ...payload,
    name: payload.name,
    slug: await ensureUniqueSlug(payload.name),
    acceptedWasteExamples: payload.acceptedWasteExamples ?? [],
  });

  return serializeCategory(category.toObject());
}

export async function updateCategory(id, payload) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid category id", "INVALID_ID");
  }

  const category = await Category.findById(id);
  if (!category) throw ApiError.notFound("Category not found", "NOT_FOUND");

  if (payload.name && payload.name.toLowerCase() !== category.name.toLowerCase()) {
    const duplicate = await Category.findOne({
      _id: { $ne: category._id },
      name: new RegExp(`^${escapeRegex(payload.name)}$`, "i"),
    }).lean();
    if (duplicate) {
      throw ApiError.conflict("A category with this name already exists", "CATEGORY_EXISTS");
    }
    category.name = payload.name;
    category.slug = await ensureUniqueSlug(payload.name, category._id);
  }

  if (payload.description !== undefined) category.description = payload.description;
  if (payload.image !== undefined) category.image = payload.image;
  if (payload.acceptedWasteExamples !== undefined) {
    category.acceptedWasteExamples = payload.acceptedWasteExamples;
  }
  if (payload.pricePerKg !== undefined) category.pricePerKg = payload.pricePerKg;
  if (payload.isActive !== undefined) category.isActive = payload.isActive;

  await category.save();
  return serializeCategory(category.toObject());
}

/**
 * Categories referenced by any collection request are never deleted (their
 * snapshots must stay intact) — admins deactivate them instead.
 */
export async function deleteCategory(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest("Invalid category id", "INVALID_ID");
  }

  const category = await Category.findById(id);
  if (!category) throw ApiError.notFound("Category not found", "NOT_FOUND");

  const usedCount = await CollectionRequest.countDocuments({ "items.categoryId": category._id });
  if (usedCount > 0) {
    throw ApiError.conflict(
      `This category is used in ${usedCount} collection request(s) and cannot be deleted. Deactivate it instead.`,
      "CATEGORY_IN_USE"
    );
  }

  await category.deleteOne();
  return { id: String(category._id) };
}
