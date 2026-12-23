import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import {
  createRecyclingCenterSchema,
  updateRecyclingCenterSchema,
} from "./service.js";

const router = Router();

router.get("/", verifyToken, controller.getRecyclingCenters);
router.post("/", verifyToken, verifyAdmin, validate(createRecyclingCenterSchema), controller.createRecyclingCenter);
router.patch("/:id", verifyToken, verifyAdmin, validate(updateRecyclingCenterSchema), controller.updateRecyclingCenter);
router.delete("/:id", verifyToken, verifyAdmin, controller.deleteRecyclingCenter);

export default router;
