import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import { verifyOperator } from "../../middleware/verifyOperator.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import {
  approveRequestSchema,
  assignOperatorSchema,
  collectRequestSchema,
  createRequestSchema,
  listRequestsQuerySchema,
  rejectRequestSchema,
  scheduleRequestSchema,
} from "./validation.js";

const router = Router();

router.use(verifyToken);

// Customer
router.post("/", verifyCustomer, validate(createRequestSchema), controller.createRequest);
router.get("/my", verifyCustomer, validate(listRequestsQuerySchema, "query"), controller.getMyRequests);
router.patch("/:id/cancel", verifyCustomer, controller.cancelRequest);

// Operator
router.get("/assigned", verifyOperator, validate(listRequestsQuerySchema, "query"), controller.getAssignedRequests);
router.patch("/:id/schedule", verifyOperator, validate(scheduleRequestSchema), controller.scheduleRequest);
router.patch("/:id/collect", verifyOperator, validate(collectRequestSchema), controller.collectRequest);
router.patch("/:id/confirm-fee", verifyOperator, controller.confirmFinalFee);
router.patch("/:id/complete", verifyOperator, controller.completeRequest);

// Admin
router.get("/", verifyAdmin, validate(listRequestsQuerySchema, "query"), controller.getAllRequests);
router.patch("/:id/approve", verifyAdmin, validate(approveRequestSchema), controller.approveRequest);
router.patch("/:id/reject", verifyAdmin, validate(rejectRequestSchema), controller.rejectRequest);
router.patch("/:id/assign", verifyAdmin, validate(assignOperatorSchema), controller.assignOperator);

// Shared (ownership / assignment enforced in the service)
router.get("/:id", controller.getRequest);

export default router;
