import { z } from "zod";

// What the chat assistant can do. The router turns a free-text message into one
// of these, with typed arguments, so the Vue app dispatches on data instead of
// substring-matching model output ("#buy TSLA 10").
export const INTENTS = [
  "general",
  "stock_price",
  "chart",
  "search",
  "define",
  "crypto",
  "real_estate",
  "income",
  "expense",
  "buy",
  "sell",
  "create_goal",
  "analyze_portfolio",
  "play",
  "quiz",
  "actions",
];

export const INCOME_CATEGORIES = ["Salary", "Freelance & Side Job", "Allowance", "Investment Return", "Gift", "Refund"];
export const EXPENSE_CATEGORIES = [
  "Food & Groceries",
  "Housing & Utilities",
  "Transportation",
  "Health & Wellness",
  "Lifestyle & Subscriptions",
];

const ticker = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9]{1,6}([.-][A-Z0-9]{1,3})?$/));

// Optional fields accept null too: models often write `"symbol": null`.
const opt = (schema) => schema.nullish().transform((v) => v ?? undefined);

export const RouteSchema = z.object({
  language: opt(z.string().trim().min(2).max(40)),
  languageCode: opt(z.string().trim().toLowerCase().regex(/^[a-z]{2,3}$/)),
  intent: z.enum(INTENTS),
  symbol: opt(ticker.catch(undefined)),
  quantity: opt(z.coerce.number().int().positive().max(1_000_000).catch(undefined)),
  amount: opt(z.coerce.number().positive().max(1e12).catch(undefined)),
  description: opt(z.string().trim().max(200)),
  term: opt(z.string().trim().max(200)),
  topic: opt(z.string().trim().max(200)),
  area: opt(z.string().trim().max(100)),
  game: opt(z.enum(["catch", "trivia"]).catch(undefined)),
  category: opt(z.string().trim().max(60)),
  title: opt(z.string().trim().max(80)),
});

/**
 * Explicit commands typed by the user ("#buy TSLA 10", "#chart aapl") skip the
 * model entirely: they are unambiguous, so routing them costs nothing.
 * Returns a partial route or null.
 */
export function parseExplicitCommand(text) {
  const s = String(text || "").trim();
  if (!s.startsWith("#")) return null;
  const [rawCmd, ...rest] = s.split(/\s+/);
  const cmd = rawCmd.slice(1).toLowerCase();
  const args = rest.join(" ").trim();

  const trade = (intent) => {
    const m = args.match(/^([A-Za-z0-9.-]{1,10})\s+(\d+)$/);
    return m ? { intent, symbol: m[1], quantity: Number(m[2]) } : { intent };
  };
  const money = (intent) => {
    const m = args.match(/^(.*?)\s*\$?(\d+(?:[.,]\d{1,2})?)$/);
    if (!m) return { intent, description: args || undefined };
    return { intent, description: m[1].trim() || undefined, amount: Number(m[2].replace(",", ".")) };
  };

  switch (cmd) {
    case "buy":
      return trade("buy");
    case "sell":
      return trade("sell");
    case "add":
    case "income":
      return money("income");
    case "spend":
    case "expense":
      return money("expense");
    case "chart":
      return { intent: "chart", symbol: args.split(/\s+/)[0] || undefined };
    case "price":
    case "stock":
      return { intent: "stock_price", symbol: args.split(/\s+/)[0] || undefined };
    case "define":
      return { intent: "define", term: args || undefined };
    case "search":
      return { intent: "search", term: args || undefined };
    case "crypto":
      return { intent: "crypto" };
    case "realestate":
      return { intent: "real_estate", area: args || undefined };
    case "quiz":
      return { intent: "quiz", topic: args || undefined };
    case "play":
    case "game":
      return { intent: "play", game: /trivia|quiz|đố/i.test(args) ? "trivia" : "catch" };
    case "actions":
    case "help":
      return { intent: "actions" };
    case "analyze":
      return { intent: "analyze_portfolio" };
    case "create":
    case "goal":
      return { intent: "create_goal" };
    default:
      return null;
  }
}

/** Picks the closest allowed category, or the first one when nothing matches. */
export function normalizeCategory(intent, category) {
  const list = intent === "income" ? INCOME_CATEGORIES : intent === "expense" ? EXPENSE_CATEGORIES : null;
  if (!list) return undefined;
  if (!category) return undefined;
  const c = category.toLowerCase();
  return list.find((x) => x.toLowerCase() === c) || list.find((x) => x.toLowerCase().includes(c) || c.includes(x.toLowerCase().split(" ")[0])) || undefined;
}

/**
 * Validates a route and drops intents that are missing what they need, so the
 * client never has to guess: a "buy" without a quantity becomes a general
 * message the assistant answers in words.
 */
export function finalizeRoute(raw) {
  const parsed = RouteSchema.safeParse(raw);
  if (!parsed.success) return { intent: "general" };
  const r = { ...parsed.data };
  const needs = {
    stock_price: ["symbol"],
    chart: ["symbol"],
    buy: ["symbol", "quantity"],
    sell: ["symbol", "quantity"],
    income: ["amount"],
    expense: ["amount"],
  };
  const missing = (needs[r.intent] || []).filter((k) => r[k] === undefined);
  if (missing.length) r.missing = missing;
  if (r.intent === "income" || r.intent === "expense") {
    r.category = normalizeCategory(r.intent, r.category);
    if (!r.description) r.description = r.intent === "income" ? "Income" : "Expense";
  } else {
    delete r.category;
  }
  if (r.intent === "play" && !r.game) r.game = "catch";
  return r;
}
