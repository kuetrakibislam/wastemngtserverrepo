import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import { createAreaSchema, listAreasQuerySchema, updateAreaSchema } from "./validation.js";

const router = Router();

// Public
router.get("/", validate(listAreasQuerySchema, "query"), controller.getAreas);

// Admin
router.get("/all", verifyToken, verifyAdmin, validate(listAreasQuerySchema, "query"), controller.getAllAreas);
router.post("/", verifyToken, verifyAdmin, validate(createAreaSchema), controller.createArea);
router.patch("/:id", verifyToken, verifyAdmin, validate(updateAreaSchema), controller.updateArea);
router.delete("/:id", verifyToken, verifyAdmin, controller.deleteArea);

// Public detail
router.get("/:id", controller.getArea);

export default router;
