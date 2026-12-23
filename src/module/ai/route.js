import { Router } from "express";
import { validate } from "../../middleware/validateRequest.js";
import { aiLimiter } from "../../middleware/rateLimiters.js";
import * as controller from "./controller.js";
import { chatSchema } from "./service.js";

const router = Router();

// Public assistant for visitors and customers; protected by a dedicated rate limit.
router.post("/chat", aiLimiter, validate(chatSchema), controller.chat);

export default router;
