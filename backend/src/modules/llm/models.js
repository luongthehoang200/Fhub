import { ChatOpenAI } from "@langchain/openai";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatAnthropic } from "@langchain/anthropic";
import { env } from "../../config/env.js";

// One place that turns config into a LangChain chat model. Every agent and route
// asks for a *tier*, not a vendor: "fast" for routing and research loops,
// "strong" for writing the final answer. Swapping providers is a config change.
const PROVIDERS = {
  anthropic: {
    available: () => Boolean(env.anthropicKey),
    defaults: { fast: "claude-haiku-5-5", strong: "claude-sonnet-5-5" },
    create: (model, opts) => new ChatAnthropic({ apiKey: env.anthropicKey, model, temperature: opts.temperature, maxTokens: opts.maxTokens }),
  },
  openai: {
    available: () => Boolean(env.openaiKey),
    defaults: { fast: "gpt-4.1-mini", strong: "gpt-4.1" },
    create: (model, opts) =>
      new ChatOpenAI({
        apiKey: env.openaiKey,
        model,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
        ...(env.openaiBaseUrl && { configuration: { baseURL: env.openaiBaseUrl } }),
      }),
  },
  gemini: {
    available: () => Boolean(env.geminiKey),
    defaults: { fast: "gemini-3.5-flash-lite", strong: "gemini-3.5-flash-lite" },
    create: (model, opts) => new ChatGoogleGenerativeAI({ apiKey: env.geminiKey, model, temperature: opts.temperature, maxOutputTokens: opts.maxTokens }),
  },
  deepseek: {
    available: () => Boolean(env.deepseekKey),
    defaults: { fast: "deepseek-chat", strong: "deepseek-chat" },
    create: (model, opts) =>
      new ChatOpenAI({ apiKey: env.deepseekKey, model, temperature: opts.temperature, maxTokens: opts.maxTokens, configuration: { baseURL: "https://api.deepseek.com/v1" } }),
  },
  groq: {
    available: () => Boolean(env.groqKey),
    defaults: { fast: "llama-3.3-70b-versatile", strong: "llama-3.3-70b-versatile" },
    create: (model, opts) =>
      new ChatOpenAI({ apiKey: env.groqKey, model, temperature: opts.temperature, maxTokens: opts.maxTokens, configuration: { baseURL: "https://api.groq.com/openai/v1" } }),
  },
};

const ORDER = ["anthropic", "openai", "gemini", "deepseek", "groq"];

export function activeProvider() {
  if (env.llmProvider && PROVIDERS[env.llmProvider]?.available()) return env.llmProvider;
  return ORDER.find((name) => PROVIDERS[name].available()) || null;
}

let override = null;
/** Tests inject fake models: setModelFactory(({ tier }) => new FakeListChatModel(...)). */
export function setModelFactory(fn) {
  override = fn;
}

export function isLlmAvailable() {
  return Boolean(override) || Boolean(activeProvider());
}

/**
 * @param {{ tier?: "fast"|"strong", temperature?: number, maxTokens?: number }} [opts]
 */
export function getChatModel({ tier = "fast", temperature = 0.2, maxTokens = 2048 } = {}) {
  if (override) return override({ tier, temperature, maxTokens });
  const name = activeProvider();
  if (!name) {
    const err = new Error("No LLM provider is configured on the server.");
    err.code = "LLM_UNAVAILABLE";
    throw err;
  }
  const provider = PROVIDERS[name];
  const model = (tier === "strong" ? env.llmStrongModel : env.llmFastModel) || provider.defaults[tier];
  return provider.create(model, { temperature, maxTokens });
}

export function describeModels() {
  const name = activeProvider();
  if (override) return { provider: "test", fast: "fake", strong: "fake" };
  if (!name) return { provider: null };
  const d = PROVIDERS[name].defaults;
  return { provider: name, fast: env.llmFastModel || d.fast, strong: env.llmStrongModel || d.strong };
}
