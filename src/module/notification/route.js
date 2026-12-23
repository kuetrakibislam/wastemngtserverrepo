import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import * as controller from "./controller.js";

const router = Router();

router.use(verifyToken);

router.get("/", controller.getNotifications);
router.patch("/read-all", controller.readAllNotifications);
router.patch("/:id/read", controller.readNotification);

export default router;
