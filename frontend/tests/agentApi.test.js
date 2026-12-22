import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("../src/utils/api.js", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() }, API_BASE_URL: "http://api.test" }));
import { renderAnswer, streamAgent } from "../src/services/agentApi.js";

describe("renderAnswer", () => {
  it("formats headings, bold, lists and citations", () => {
    const html = renderAnswer("## Summary\n\nApple is at **$200** [1].\n\n- one\n- two [2]");
    expect(html).toBe('<h4>Summary</h4><p>Apple is at <strong>$200</strong> <sup class="cite" data-n="1">[1]</sup>.</p><ul><li>one</li><li>two <sup class="cite" data-n="2">[2]</sup></li></ul>');
  });

  it("never renders HTML written by the model", () => {
    const html = renderAnswer('<img src=x onerror="alert(1)"> **<script>x</script>** [javascript:alert(1)](javascript:alert(1))');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<a ");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });

  it("handles empty input", () => {
    expect(renderAnswer("")).toBe("");
    expect(renderAnswer(undefined)).toBe("");
  });
});

// A fetch Response whose body arrives in the given chunks.
const streamResponse = (chunks, init = { status: 200 }) =>
  new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); } }), init);

describe("streamAgent", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses SSE events split across chunks and ignores heartbeats", async () => {
    const fetchMock = vi.fn(async () =>
      streamResponse(['event: run\ndata: {"threadId":"t1"}\n\n: ping\n\nevent: prog', 'ress\ndata: {"type":"tool","name":"get_quote"}\n', '\nevent: done\ndata: {"answer":"ok"}\n\n'])
    );
    vi.stubGlobal("fetch", fetchMock);
    const events = [];
    await streamAgent("/api/agents/research", { question: "q" }, (e, d) => events.push([e, d]));
    expect(events).toEqual([["run", { threadId: "t1" }], ["progress", { type: "tool", name: "get_quote" }], ["done", { answer: "ok" }]]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/agents/research");
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
  });

  it("surfaces the server's error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "You have used today's AI budget." }), { status: 429 })));
    await expect(streamAgent("/x", {}, () => {})).rejects.toThrow("You have used today's AI budget.");
  });
});
