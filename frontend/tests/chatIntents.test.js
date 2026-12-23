import { describe, it, expect, vi } from "vitest";
import { handleIntent, answerWithContext, parseQuiz, PERSONA } from "../src/components/ChatPage/chat/intentHandlers.js";
import { reply, makeSay, langOf, guessLang } from "../src/components/ChatPage/chat/replies.js";
import { cryptoTableHtml, sampleListingsHtml } from "../src/components/ChatPage/chat/tables.js";

function fakeCtx(overrides = {}) {
  const pushed = [];
  const navigated = [];
  const emitted = [];
  const lang = overrides.lang || "en";
  const ctx = {
    text: "hello",
    lang,
    language: lang === "vi" ? "Vietnamese" : "English",
    history: [],
    isAuthenticated: true,
    llm: vi.fn(async () => "model answer"),
    say: makeSay(lang, lang === "vi" ? "Vietnamese" : "English"),
    push: (m) => pushed.push(m),
    navigate: (path, after) => {
      navigated.push(path);
      after?.();
    },
    emit: (event, payload) => emitted.push({ event, payload }),
    services: {
      quote: vi.fn(async () => ({ price: 187.456 })),
      coins: vi.fn(async () => []),
      saveTransaction: vi.fn(async (tx) => ({ ...tx, balance: 919.75 })),
      analyzePortfolio: vi.fn(async () => ({ stock: "<p>stocks</p>" })),
      search: vi.fn(async () => ({ sources: [{ title: "Investopedia", snippet: "Compound interest is…", link: "https://x.test" }] })),
    },
    ...overrides,
  };
  return { ctx, pushed, navigated, emitted };
}

describe("handleIntent", () => {
  it("answers general messages with the persona, history and the user's language", async () => {
    const { ctx } = fakeCtx({ text: "Tôi nên tiết kiệm thế nào?", lang: "vi", history: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }] });
    const r = await handleIntent({ intent: "general" }, ctx);
    expect(r).toEqual({ answers: ["model answer"], followUp: true });
    const [messages] = ctx.llm.mock.calls[0];
    expect(messages[0]).toEqual({ role: "system", content: `${PERSONA}\n\nReply in Vietnamese.` });
    expect(messages.slice(1)).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
      { role: "user", content: "Tôi nên tiết kiệm thế nào?" },
    ]);
  });

  it("records an expense through the API and shows the server's balance", async () => {
    const { ctx, pushed } = fakeCtx();
    const r = await handleIntent({ intent: "expense", amount: 80.25, description: "groceries", category: "Food & Groceries" }, ctx);
    expect(ctx.services.saveTransaction).toHaveBeenCalledWith({ description: "groceries", amount: -80.25, type: "Expense", category: "Food & Groceries" });
    expect(pushed[0].financeCard).toEqual({ type: "expense", amount: "80.25", description: "groceries" });
    expect(pushed[0].text).toBe('Recorded an expense of $80.25 for "groceries" (Food & Groceries). Your balance is now $919.75.');
    expect(r.answers).toEqual([]);
    expect(r.saved).toEqual([pushed[0].text]);
    expect(ctx.llm).not.toHaveBeenCalled();
  });

  it("asks for the amount instead of recording a transaction without one", async () => {
    const { ctx } = fakeCtx();
    const r = await handleIntent({ intent: "income", description: "refund", missing: ["amount"] }, ctx);
    expect(r.answers[0]).toMatch(/How much/);
    expect(ctx.services.saveTransaction).not.toHaveBeenCalled();
  });

  it("does not record money for signed-out users", async () => {
    const { ctx } = fakeCtx({ isAuthenticated: false });
    const r = await handleIntent({ intent: "income", amount: 5, description: "gift" }, ctx);
    expect(r.answers[0]).toMatch(/Sign in/);
    expect(ctx.services.saveTransaction).not.toHaveBeenCalled();
  });

  it("reports a failed save instead of claiming success", async () => {
    const { ctx, pushed } = fakeCtx();
    ctx.services.saveTransaction.mockRejectedValueOnce(new Error("500"));
    const r = await handleIntent({ intent: "expense", amount: 3, description: "coffee" }, ctx);
    expect(r.answers[0]).toMatch(/couldn't save/);
    expect(pushed).toHaveLength(0);
  });

  it("shows a price with an analyze prompt and a chart, without a translation call", async () => {
    const { ctx, pushed } = fakeCtx({ lang: "vi" });
    await handleIntent({ intent: "stock_price", symbol: "KO" }, ctx);
    expect(pushed[0]).toMatchObject({ isConfirm: true, confirmAction: "analyze", confirmParams: { stockCode: "KO", price: "187.46" } });
    expect(pushed[0].text).toMatch(/^KO đang giao dịch ở mức \$187\.46/);
    expect(pushed[1]).toMatchObject({ showChart: true, stockSymbol: "KO" });
    expect(ctx.llm).not.toHaveBeenCalled();
  });

  it("says so when no price is available", async () => {
    const { ctx, pushed } = fakeCtx();
    ctx.services.quote.mockRejectedValueOnce(new Error("all providers failed"));
    const r = await handleIntent({ intent: "stock_price", symbol: "ZZZZ" }, ctx);
    expect(r.answers[0]).toBe("I couldn't get a price for ZZZZ right now.");
    expect(pushed).toHaveLength(0);
  });

  it("opens the simulator with the order for buy and sell", async () => {
    const { ctx, navigated, emitted } = fakeCtx();
    const r = await handleIntent({ intent: "sell", symbol: "AAPL", quantity: 5 }, ctx);
    expect(navigated).toEqual(["/stock-simulator"]);
    expect(emitted).toEqual([{ event: "stock-sell-request", payload: { symbol: "AAPL", quantity: 5, action: "sell" } }]);
    expect(r.answers[0]).toBe("I'll help you sell 5 shares of AAPL. Opening the stock simulator for you!");
  });

  it("asks for the missing part of a trade", async () => {
    const { ctx, navigated } = fakeCtx();
    const r = await handleIntent({ intent: "buy", symbol: "TSLA", missing: ["quantity"] }, ctx);
    expect(r.answers[0]).toMatch(/number of shares/);
    expect(navigated).toEqual([]);
  });

  it("grounds search answers in the results and returns them as sources", async () => {
    const { ctx } = fakeCtx({ text: "explain compound interest" });
    const r = await handleIntent({ intent: "search", term: "compound interest" }, ctx);
    expect(r.sources).toHaveLength(1);
    expect(ctx.llm.mock.calls[0][0][0].content).toContain("[1] Investopedia: Compound interest is…");
  });

  it("starts games and the action menu without saving them to the thread", async () => {
    const { ctx, pushed } = fakeCtx();
    expect((await handleIntent({ intent: "play", game: "trivia" }, ctx)).persist).toBe(false);
    expect(pushed[0]).toMatchObject({ isGame: true, gameType: "trivia" });
    expect((await handleIntent({ intent: "actions" }, ctx)).persist).toBe(false);
    expect(pushed[1].isActionMenu).toBe(true);
  });

  it("labels real-estate listings as samples", async () => {
    const { ctx, pushed } = fakeCtx();
    await handleIntent({ intent: "real_estate", area: "new york" }, ctx);
    expect(pushed[0].htmlContent).toContain("Sample listings near New York");
    expect(pushed[0].htmlContent).toContain("not live market data");
    expect(pushed[0].htmlContent).not.toContain("San Jose, CA");
  });

  it("shows a quiz only when the model returns a valid one", async () => {
    const { ctx, pushed } = fakeCtx();
    ctx.llm.mockResolvedValueOnce('```json\n{"question":"What is a dividend?","options":["A","B","C"],"correct":1,"explanation":"…"}\n```');
    await handleIntent({ intent: "quiz", topic: "dividends" }, ctx);
    expect(pushed[0]).toMatchObject({ isQuiz: true, text: "What is a dividend?" });
    ctx.llm.mockResolvedValueOnce('{"question":"Q","options":["A"],"correct":3}');
    const r = await handleIntent({ intent: "quiz" }, ctx);
    expect(r.answers[0]).toMatch(/couldn't make a quiz/);
  });

  it("streams free-text answers when the context can, but keeps quizzes as one JSON call", async () => {
    const stream = vi.fn(async () => "streamed answer");
    const { ctx } = fakeCtx({ stream });
    for (const intent of ["general", "define", "search"]) {
      expect((await handleIntent({ intent, term: "ETF" }, ctx)).answers).toEqual(["streamed answer"]);
    }
    expect((await answerWithContext(ctx, "ctx")).answers).toEqual(["streamed answer"]);
    expect(stream).toHaveBeenCalledTimes(4);
    expect(ctx.llm).not.toHaveBeenCalled();
    await handleIntent({ intent: "quiz" }, ctx);
    expect(ctx.llm).toHaveBeenCalledTimes(1);
    expect(stream).toHaveBeenCalledTimes(4);
  });

  it("treats unknown intents as general messages", async () => {
    const { ctx } = fakeCtx();
    expect((await handleIntent({ intent: "something_new" }, ctx)).answers).toEqual(["model answer"]);
  });
});

describe("answerWithContext", () => {
  it("passes the retrieved context as reference data", async () => {
    const { ctx } = fakeCtx({ text: "What is my savings rate?" });
    await answerWithContext(ctx, "Savings rate: 22%");
    const [messages] = ctx.llm.mock.calls[0];
    expect(messages[0].content).toContain("CONTEXT:\nSavings rate: 22%");
    expect(messages.at(-1)).toEqual({ role: "user", content: "What is my savings rate?" });
  });
});

describe("replies", () => {
  it("fills templates in English and Vietnamese", () => {
    expect(reply("trade", "en", { side: "buy", quantity: 3, symbol: "MSFT" })).toBe("I'll help you buy 3 shares of MSFT. Opening the stock simulator for you!");
    expect(reply("trade", "vi", { side: "buy", quantity: 3, symbol: "MSFT" })).toMatch(/^Mình sẽ giúp bạn mua 3 cổ phiếu MSFT/);
  });

  it("translates only languages without a table", async () => {
    const translate = vi.fn(async () => "Bonjour");
    expect(await makeSay("en", "English", translate)("goal")).toMatch(/Goals page/);
    expect(translate).not.toHaveBeenCalled();
    expect(await makeSay("fr", "French", translate)("goal")).toBe("Bonjour");
    translate.mockRejectedValueOnce(new Error("down"));
    expect(await makeSay("fr", "French", translate)("goal")).toMatch(/Goals page/);
  });

  it("picks the language from the route, or guesses from the text", () => {
    expect(langOf({ languageCode: "VI" })).toBe("vi");
    expect(langOf({ language: "Vietnamese" })).toBe("vi");
    expect(langOf({})).toBe("en");
    expect(guessLang("Tôi muốn mua cổ phiếu")).toBe("vi");
    expect(guessLang("I want to buy stock")).toBe("en");
  });
});

describe("tables", () => {
  it("escapes third-party coin data and drops non-https icons", () => {
    const html = cryptoTableHtml(
      [
        { name: '<img src=x onerror="alert(1)">', symbol: "EVIL", rank: 1, price: "0.000123", change: "-4.2", iconUrl: "javascript:alert(1)" },
        { name: "Bitcoin", symbol: "BTC", rank: 2, price: "97000.5", change: "1.5", iconUrl: "https://cdn.coinranking.com/btc.svg" },
      ],
      "Top coins"
    );
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;img src=x");
    expect(html).toContain('<img class="coin-icon" src="https://cdn.coinranking.com/btc.svg"');
    expect(html).toContain("$97,000.5");
    expect(html).toContain('<td class="down">-4.20%</td>');
  });

  it("parses quizzes defensively", () => {
    expect(parseQuiz("no json here")).toBeNull();
    expect(parseQuiz('{"question":"Q","options":["a","b"],"correct":0}')).toEqual({ question: "Q", options: ["a", "b"], correct: 0, explanation: "" });
    expect(sampleListingsHtml("<b>t</b>", "n")).toContain("&lt;b&gt;t&lt;/b&gt;");
  });
});
