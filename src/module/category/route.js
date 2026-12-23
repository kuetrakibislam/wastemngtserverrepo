import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import {
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from "./validation.js";

const router = Router();

// Public
router.get("/", validate(listCategoriesQuerySchema, "query"), controller.getCategories);

// Admin (registered before "/:id" so "all" is not parsed as an id)
router.get("/all", verifyToken, verifyAdmin, validate(listCategoriesQuerySchema, "query"), controller.getAllCategories);
router.post("/", verifyToken, verifyAdmin, validate(createCategorySchema), controller.createCategory);
router.patch("/:id", verifyToken, verifyAdmin, validate(updateCategorySchema), controller.updateCategory);
router.delete("/:id", verifyToken, verifyAdmin, controller.deleteCategory);

// Public detail
router.get("/:id", controller.getCategory);

export default router;
