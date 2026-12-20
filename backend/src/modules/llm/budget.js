import { env } from "../../config/env.js";

// Per-user daily token budget for LLM calls (in memory; use Redis for several
// servers). Protects against runaway agent loops and surprise bills.
const usage = new Map(); // `${userId}:${YYYY-MM-DD}` -> tokens
const today = () => new Date().toISOString().slice(0, 10);

export function tokensUsed(userId) {
  return usage.get(`${userId}:${today()}`) || 0;
}

export function remainingBudget(userId) {
  return Math.max(0, env.agentDailyTokenBudget - tokensUsed(userId));
}

export function recordUsage(userId, tokens) {
  if (!userId || !Number.isFinite(tokens) || tokens <= 0) return;
  const key = `${userId}:${today()}`;
  usage.set(key, (usage.get(key) || 0) + tokens);
  if (usage.size > 100_000) usage.clear();
}

/** Tokens from a LangChain AIMessage, or a rough estimate when the provider does not report them. */
export function tokensOf(message, promptText = "") {
  const u = message?.usage_metadata;
  if (u?.total_tokens) return u.total_tokens;
  const text = typeof message?.content === "string" ? message.content : JSON.stringify(message?.content ?? "");
  return Math.ceil((promptText.length + text.length) / 4);
}

export function resetBudgets() {
  usage.clear();
}
