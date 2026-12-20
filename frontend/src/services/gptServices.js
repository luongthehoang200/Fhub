// AI chat through Fhub's backend. No API keys in the browser.
import { llmChat } from "@/services/serverAI";

/** messages: [{ role: "system"|"user"|"assistant", content }] -> answer text */
async function sendMessage(messages = [], options = {}) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n") || undefined;
  const turns = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }));
  if (!turns.length) return "";
  try {
    const { text } = await llmChat({ system, messages: turns, tier: options.tier || "fast", maxTokens: options.maxTokens, temperature: options.temperature });
    return text || "";
  } catch (error) {
    throw new Error(error.response?.data?.message || "AI service temporarily unavailable. Please try again.");
  }
}

export const gptServices = (messages, options = {}) => sendMessage(messages, options);
export const geminiServices = gptServices;
export const deepseekServices = gptServices;
export const gptNewsService = gptServices;
export const GPTService = gptServices;
export default gptServices;
