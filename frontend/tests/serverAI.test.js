import { describe, it, expect, vi, beforeEach } from "vitest";
const post = vi.fn();
vi.mock("../src/utils/api.js", () => ({ default: { post: (...a) => post(...a) }, API_BASE_URL: "http://api.test" }));
import { serverGenAI, askAI } from "../src/services/serverAI.js";
import { gptServices } from "../src/services/gptServices.js";

beforeEach(() => {
  post.mockReset();
  post.mockResolvedValue({ data: { text: "reply" } });
});
const body = () => post.mock.calls.at(-1)[1];

describe("Gemini-compatible client (calls the backend)", () => {
  it("maps contents, roles, images and generation config", async () => {
    const model = serverGenAI.getGenerativeModel({ model: "ignored", systemInstruction: "Be brief." });
    const r = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: "What is this?" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }] }],
      generationConfig: { maxOutputTokens: 5, temperature: 0.1, responseMimeType: "application/json" },
    });
    expect(post.mock.calls[0][0]).toBe("/api/llm/chat");
    expect(body()).toEqual({ system: "Be brief.", messages: [{ role: "user", content: "What is this?" }], tier: "fast", json: true, maxTokens: 16, temperature: 0.1, images: [{ mimeType: "image/png", data: "AAAA" }] });
    expect(r.response.text()).toBe("reply");
    expect(r.response.candidates[0].content.parts[0].text).toBe("reply");
  });

  it("keeps chat history, merges same-role turns and starts with a user turn", async () => {
    const chat = serverGenAI.getGenerativeModel({}).startChat({
      history: [
        { role: "model", parts: [{ text: "Hi, I'm FinBud." }] },
        { role: "user", parts: [{ text: "rule 1" }] },
        { role: "user", parts: [{ text: "rule 2" }] },
      ],
      generationConfig: { maxOutputTokens: 100 },
    });
    await chat.sendMessage("first question");
    expect(body().messages).toEqual([
      { role: "user", content: "(start)" },
      { role: "assistant", content: "Hi, I'm FinBud." },
      { role: "user", content: "rule 1\n\nrule 2\n\nfirst question" },
    ]);
    await chat.sendMessage("second");
    expect(body().messages.slice(-2)).toEqual([{ role: "assistant", content: "reply" }, { role: "user", content: "second" }]);
    expect(body().maxTokens).toBe(100);
  });

  it("accepts a plain string prompt", async () => {
    await serverGenAI.getGenerativeModel({}).generateContent("hello");
    expect(body().messages).toEqual([{ role: "user", content: "hello" }]);
    expect(await askAI("x")).toBe("reply");
  });
});

describe("gptServices", () => {
  it("sends system messages as the system prompt and returns text", async () => {
    const text = await gptServices([{ role: "system", content: "You are FinBud." }, { role: "user", content: "hi" }]);
    expect(text).toBe("reply");
    expect(body()).toMatchObject({ system: "You are FinBud.", messages: [{ role: "user", content: "hi" }] });
  });

  it("returns a friendly error", async () => {
    post.mockRejectedValueOnce({ response: { data: { message: "The AI service is not configured." } } });
    await expect(gptServices([{ role: "user", content: "hi" }])).rejects.toThrow("The AI service is not configured.");
  });
});
