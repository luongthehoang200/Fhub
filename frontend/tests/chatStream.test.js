import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("../src/utils/api.js", () => ({ default: { post: vi.fn() }, API_BASE_URL: "http://api.test" }));
import { llmChatStream } from "../src/services/serverAI.js";
import { gptStream } from "../src/services/gptServices.js";
import { readSse } from "../src/utils/sse.js";

const body = (chunks) =>
  new ReadableStream({
    start(c) {
      chunks.forEach((x) => c.enqueue(typeof x === "string" ? new TextEncoder().encode(x) : x));
      c.close();
    },
  });
const sse = (chunks, status = 200) => new Response(body(chunks), { status, headers: { "Content-Type": "text/event-stream" } });

afterEach(() => vi.unstubAllGlobals());

describe("readSse", () => {
  it("keeps multi-byte characters that are split between chunks", async () => {
    const bytes = new TextEncoder().encode('event: delta\ndata: {"text":"Tiết kiệm 💖"}\n\n');
    const cut = bytes.indexOf(0xf0) + 2; // inside the emoji
    const events = [];
    await readSse(body([bytes.slice(0, 20), bytes.slice(20, cut), bytes.slice(cut)]), (e, d) => events.push([e, d]));
    expect(events).toEqual([["delta", { text: "Tiết kiệm 💖" }]]);
  });
});

describe("llmChatStream", () => {
  it("calls onDelta for each piece and resolves with the whole answer", async () => {
    const fetchMock = vi.fn(async () =>
      sse(['event: delta\ndata: {"text":"Save "}\n\n: ping\n\nevent: del', 'ta\ndata: {"text":"**20%**"}\n\n', 'event: done\ndata: {"text":"Save **20%**"}\n\n'])
    );
    vi.stubGlobal("fetch", fetchMock);
    const seen = [];
    const text = await llmChatStream({ system: "Be kind.", messages: [{ role: "user", content: "hi" }] }, (piece, soFar) => seen.push([piece, soFar]));
    expect(text).toBe("Save **20%**");
    expect(seen).toEqual([["Save ", "Save "], ["**20%**", "Save **20%**"]]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/llm/chat/stream");
    expect(JSON.parse(init.body)).toEqual({ system: "Be kind.", messages: [{ role: "user", content: "hi" }], tier: "fast", maxTokens: 2048, temperature: 0.4 });
  });

  it("throws the server's error event, and a cut-off stream", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sse(['event: delta\ndata: {"text":"Sa"}\n\nevent: error\ndata: {"message":"AI down"}\n\n'])));
    await expect(llmChatStream({ messages: [{ role: "user", content: "x" }] })).rejects.toThrow("AI down");
    vi.stubGlobal("fetch", vi.fn(async () => sse(['event: delta\ndata: {"text":"Sa"}\n\n'])));
    await expect(llmChatStream({ messages: [{ role: "user", content: "x" }] })).rejects.toThrow(/cut off/);
  });

  it("keeps the HTTP status of a refused request", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "You have used today's AI budget." }), { status: 429 })));
    const err = await llmChatStream({ messages: [{ role: "user", content: "x" }] }).catch((e) => e);
    expect(err.message).toBe("You have used today's AI budget.");
    expect(err.status).toBe(429);
  });
});

describe("gptStream", () => {
  it("sends system messages separately and skips empty conversations", async () => {
    const fetchMock = vi.fn(async () => sse(['event: done\ndata: {"text":"ok"}\n\n']));
    vi.stubGlobal("fetch", fetchMock);
    expect(await gptStream([{ role: "system", content: "A" }, { role: "system", content: "B" }, { role: "user", content: "hi" }], () => {})).toBe("ok");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ system: "A\n\nB", messages: [{ role: "user", content: "hi" }] });
    expect(await gptStream([{ role: "system", content: "only" }], () => {})).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
