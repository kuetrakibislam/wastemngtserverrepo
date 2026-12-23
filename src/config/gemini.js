import env from "./env.js";

export const geminiConfig = Object.freeze({
  apiKey: env.gemini.apiKey,
  model: env.gemini.model,
  baseUrl: env.gemini.baseUrl.replace(/\/+$/, ""),
});

export const isGeminiConfigured = Boolean(geminiConfig.apiKey);

export default geminiConfig;
