// Small helpers shared by agent nodes.

/** Plain text from a LangChain message (string or content blocks). */
export function messageText(message) {
  const c = message?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === "string" ? p : p.text || "")).join("");
  return "";
}

/** Tool output as a string (MCP adapters may return strings, blocks or tuples). */
export function toolOutputText(out) {
  if (typeof out === "string") return out;
  if (Array.isArray(out)) {
    const [first] = out;
    if (typeof first === "string") return first;
    return out.map((p) => p?.text ?? (typeof p === "string" ? p : JSON.stringify(p))).join("");
  }
  if (out?.content !== undefined) return messageText(out);
  return JSON.stringify(out);
}

export const truncate = (s, n) => (s.length > n ? `${s.slice(0, n)}…[truncated ${s.length - n} chars]` : s);

/** Parses the first JSON object in a model reply (tolerates ```json fences and chatter). */
export function parseJsonObject(text) {
  const cleaned = String(text).replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Asks a model for JSON and validates it with a Zod schema. Works with every
 * provider (and with fake models in tests), unlike vendor-specific structured output.
 * Returns { value, message } or { value: fallback } when the reply is unusable.
 */
export async function invokeJson(model, messages, schema, fallback, opts = {}) {
  const reply = await model.invoke(messages, opts);
  const parsed = schema.safeParse(parseJsonObject(messageText(reply)));
  return { value: parsed.success ? parsed.data : fallback, message: reply, ok: parsed.success };
}
