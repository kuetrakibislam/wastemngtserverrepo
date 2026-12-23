import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as categoryService from "./service.js";

/** Public: active categories only. */
export const getCategories = asyncHandler(async (req, res) => {
  const { search } = req.validatedQuery ?? {};
  const categories = await categoryService.listCategories({ includeInactive: false, search });
  return ok(res, "Categories fetched successfully", { categories });
});

/** Admin: every category with usage counts. */
export const getAllCategories = asyncHandler(async (req, res) => {
  const { search } = req.validatedQuery ?? {};
  const categories = await categoryService.listCategories({ includeInactive: true, search });
  return ok(res, "Categories fetched successfully", { categories });
});

export const getCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.getCategoryById(req.params.id);
  return ok(res, "Category fetched successfully", { category });
});

export const createCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(req.body);
  return created(res, "Category created successfully", { category });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.params.id, req.body);
  return ok(res, "Category updated successfully", { category });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const data = await categoryService.deleteCategory(req.params.id);
  return ok(res, "Category deleted successfully", data);
});
