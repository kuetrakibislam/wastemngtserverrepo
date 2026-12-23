import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { uploadLimiter } from "../../middleware/rateLimiters.js";
import { uploadSingle } from "../../middleware/upload.js";
import * as controller from "./controller.js";

const router = Router();

router.post("/image", verifyToken, uploadLimiter, uploadSingle("image"), controller.uploadImage);

export default router;
