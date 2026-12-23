import { asyncHandler } from "../../utils/asyncHandler.js";
import { ok } from "../../utils/ApiResponse.js";
import { geminiConfig } from "../../config/gemini.js";
import * as aiService from "./service.js";

export const chat = asyncHandler(async (req, res) => {
  const { messages } = req.body;
  aiService.validateConversation(messages);

  const reply = await aiService.generateAssistantReply(messages);

  return ok(res, "AI response generated successfully", {
    reply,
    model: geminiConfig.model,
  });
});
