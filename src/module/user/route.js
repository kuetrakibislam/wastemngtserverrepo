import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { validate } from "../../middleware/validateRequest.js";
import * as controller from "./controller.js";
import { updateProfileSchema } from "./validation.js";

const router = Router();

router.use(verifyToken);

router.get("/me", controller.getMe);
router.patch("/me", validate(updateProfileSchema), controller.updateMe);

export default router;
