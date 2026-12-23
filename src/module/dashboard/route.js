import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import { verifyOperator } from "../../middleware/verifyOperator.js";
import * as controller from "./controller.js";

const router = Router();

router.use(verifyToken);

router.get("/customer", verifyCustomer, controller.getCustomerDashboard);
router.get("/operator", verifyOperator, controller.getOperatorDashboard);
router.get("/admin", verifyAdmin, controller.getAdminDashboard);

export default router;
