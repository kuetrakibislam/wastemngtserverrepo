import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyOperator } from "../../middleware/verifyOperator.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import {
  createRecyclingSchema,
  listRecyclingQuerySchema,
  updateRecyclingSchema,
} from "./validation.js";

const router = Router();

router.use(verifyToken);

router.get("/", validate(listRecyclingQuerySchema, "query"), controller.getRecyclingRecords);
router.post("/", verifyOperator, validate(createRecyclingSchema), controller.createRecycling);
router.patch("/:id", verifyOperator, validate(updateRecyclingSchema), controller.updateRecycling);
router.patch("/:id/process", verifyOperator, controller.processRecycling);

export default router;
