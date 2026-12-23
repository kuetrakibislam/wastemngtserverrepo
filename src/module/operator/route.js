import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import {
  createOperatorSchema,
  listOperatorsQuerySchema,
  updateOperatorSchema,
} from "./validation.js";

const router = Router();

// Every operator management endpoint is admin-only.
router.use(verifyToken, verifyAdmin);

router.get("/", validate(listOperatorsQuerySchema, "query"), controller.getOperators);
router.get("/active", controller.getActiveOperators);
router.post("/", validate(createOperatorSchema), controller.createOperator);
router.get("/:id", controller.getOperator);
router.patch("/:id", validate(updateOperatorSchema), controller.updateOperator);
router.delete("/:id", controller.deleteOperator);

export default router;
