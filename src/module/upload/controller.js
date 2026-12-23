import { asyncHandler } from "../../utils/asyncHandler.js";
import { created } from "../../utils/ApiResponse.js";
import * as uploadService from "./service.js";

/**
 * POST /api/upload/image — any authenticated user may upload an image.
 * The caller decides what the returned URL is used for (category image,
 * profile image, waste image, collection proof).
 */
export const uploadImage = asyncHandler(async (req, res) => {
  const folder =
    req.user.role === "ADMIN"
      ? "greenloop/categories"
      : req.user.role === "OPERATOR"
        ? "greenloop/collections"
        : "greenloop/customers";

  const result = await uploadService.uploadImageBuffer(req.file, folder);
  return created(res, "Image uploaded successfully", result);
});
