// All AI calls go through Fhub's backend (/api/llm/chat). API keys stay on the
// server; the browser bundle contains none. The backend picks the provider
// (Anthropic, OpenAI, Gemini, ...), enforces login, rate limits and a daily
// token budget.
import api from "@/utils/api";
import { postSse } from "@/utils/sse";

const clampTokens = (n) => Math.min(8192, Math.max(16, Number(n) || 2048));

/**
 * @param {{ system?: string, messages: {role:"user"|"assistant", content:string}[],
 *           tier?: "fast"|"strong", json?: boolean, maxTokens?: number,
 *           temperature?: number, images?: {mimeType:string, data:string}[] }} req
 * @returns {Promise<{ text: string, json?: any }>}
 */
export async function llmChat({ system, messages, tier = "fast", json = false, maxTokens = 2048, temperature = 0.4, images } = {}) {
  const { data } = await api.post("/api/llm/chat", {
    ...(system ? { system } : {}),
    messages,
    tier,
    json,
    maxTokens: clampTokens(maxTokens),
    temperature,
    ...(images?.length ? { images } : {}),
  });
  return data;
}

/**
 * Same request as llmChat, streamed: onDelta(piece, soFar) runs for each piece
 * of the answer as the model writes it. Resolves with the whole answer.
 * @returns {Promise<string>}
 */
export async function llmChatStream({ system, messages, tier = "fast", maxTokens = 2048, temperature = 0.4 } = {}, onDelta = () => {}, signal) {
  let text = "";
  let finished = false;
  let failure = null;
  await postSse(
    "/api/llm/chat/stream",
    { ...(system ? { system } : {}), messages, tier, maxTokens: clampTokens(maxTokens), temperature },
    (event, data) => {
      if (event === "delta" && typeof data?.text === "string") {
        text += data.text;
        onDelta(data.text, text);
      } else if (event === "done") {
        finished = true;
        if (typeof data?.text === "string") text = data.text;
      } else if (event === "error") {
        failure = data?.message || "AI service temporarily unavailable. Please try again.";
      }
    },
    signal
  );
  if (failure) throw new Error(failure);
  if (!finished) throw new Error("The answer was cut off. Please try again.");
  return text;
}

/** One-shot prompt -> text. */
export async function askAI(prompt, opts = {}) {
  const { text } = await llmChat({ ...opts, messages: [{ role: "user", content: String(prompt) }] });
  return text;
}

// ---------------------------------------------------------------------------
// Drop-in replacement for the parts of the @google/generative-ai SDK the app
// used (getGenerativeModel / generateContent / startChat / sendMessage), so
// existing components keep their code shape but call the backend instead.

const wrap = (text) => ({
  response: {
    text: () => text,
    candidates: [{ content: { parts: [{ text }] } }],
  },
});

const partText = (parts = []) =>
  parts.map((p) => (typeof p === "string" ? p : p.text || "")).filter(Boolean).join("\n");

function fromGemini(input, systemInstruction) {
  const images = [];
  let contents;
  if (typeof input === "string") contents = [{ role: "user", parts: [{ text: input }] }];
  else if (Array.isArray(input)) contents = [{ role: "user", parts: input.map((p) => (typeof p === "string" ? { text: p } : p)) }];
  else contents = input.contents || [];

  const messages = [];
  for (const c of contents) {
    for (const p of c.parts || []) if (p.inlineData) images.push({ mimeType: p.inlineData.mimeType, data: p.inlineData.data });
    const role = c.role === "model" ? "assistant" : "user";
    const content = partText(c.parts);
    if (!content) continue;
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content += `\n\n${content}`;
    else messages.push({ role, content });
  }
  if (!messages.length || messages[0].role !== "user") messages.unshift({ role: "user", content: "(start)" });
  const system = typeof systemInstruction === "string" ? systemInstruction : partText(systemInstruction?.parts);
  return { messages, images, system: system || undefined };
}

class ServerModel {
  constructor({ systemInstruction, generationConfig } = {}) {
    this.systemInstruction = systemInstruction;
    this.generationConfig = generationConfig || {};
  }

  async generateContent(input) {
    const cfg = { ...this.generationConfig, ...(input?.generationConfig || {}) };
    const { messages, images, system } = fromGemini(input, input?.systemInstruction || this.systemInstruction);
    const { text } = await llmChat({
      system,
      messages,
      images,
      maxTokens: cfg.maxOutputTokens,
      temperature: cfg.temperature ?? 0.4,
      json: cfg.responseMimeType === "application/json",
    });
    return wrap(text);
  }

  startChat({ history = [], generationConfig } = {}) {
    const turns = [...history];
    const cfg = { ...this.generationConfig, ...(generationConfig || {}) };
    return {
      sendMessage: async (msg) => {
        turns.push({ role: "user", parts: typeof msg === "string" ? [{ text: msg }] : msg });
        const result = await this.generateContent({ contents: turns, generationConfig: cfg });
        turns.push({ role: "model", parts: [{ text: result.response.text() }] });
        return result;
      },
    };
  }
}

export class ServerGenerativeAI {
  getGenerativeModel(opts = {}) {
    return new ServerModel(opts);
  }
}

export const serverGenAI = new ServerGenerativeAI();

/** Reads a File as base64 (without the data: prefix). */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
