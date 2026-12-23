import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import { validate } from "../../middleware/validateRequest.js";
import { paymentLimiter } from "../../middleware/rateLimiters.js";
import * as controller from "./controller.js";
import {
  initiatePaymentSchema,
  listPaymentsQuerySchema,
  paymentCancelSchema,
  paymentFailSchema,
  paymentSuccessSchema,
} from "./validation.js";

const router = Router();

router.use(verifyToken);

router.post("/initiate", verifyCustomer, paymentLimiter, validate(initiatePaymentSchema), controller.initiatePayment);
router.post("/success", verifyCustomer, paymentLimiter, validate(paymentSuccessSchema), controller.paymentSuccess);
router.post("/fail", verifyCustomer, paymentLimiter, validate(paymentFailSchema), controller.paymentFail);
router.post("/cancel", verifyCustomer, paymentLimiter, validate(paymentCancelSchema), controller.paymentCancel);

router.get("/my", verifyCustomer, validate(listPaymentsQuerySchema, "query"), controller.getMyPayments);
router.get("/:id", controller.getPayment);

export default router;
