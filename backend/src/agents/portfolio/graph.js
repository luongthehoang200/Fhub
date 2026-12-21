import { z } from "zod";
import { Annotation, StateGraph, START, END, interrupt } from "@langchain/langgraph";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { invokeJson, toolOutputText } from "../shared/text.js";
import { tokensOf } from "../../modules/llm/budget.js";
import { checkOrder, checkBatch, DEFAULT_LIMITS } from "../../modules/paper/guardrails.js";
import { planRebalance } from "../../quant/rebalance.js";

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export const PortfolioState = Annotation.Root({
  instruction: Annotation(), // e.g. "reduce my risk", "rebalance toward my goals"
  snapshot: Annotation(),
  goals: Annotation(),
  risk: Annotation(),
  proposal: Annotation(), // { summary, orders: [{symbol, side, quantity, reason}] }
  checked: Annotation(), // { allowed: [...], blocked: [{order, reasons}] }
  decision: Annotation(), // { action: "approve"|"reject", orders?, note? }
  fills: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
  status: Annotation(), // proposed | awaiting_approval | rejected | executed | nothing_to_do
  tokens: Annotation({ reducer: (a, b) => a + b, default: () => 0 }),
});

const OrderSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1).max(15),
  side: z.enum(["buy", "sell"]),
  quantity: z.number().positive().max(1e6),
  reason: z.string().max(400).default(""),
});
const ProposalSchema = z.object({
  summary: z.string().max(3000),
  orders: z.array(OrderSchema).max(10).default([]),
  // For allocation requests the model gives target weights; code computes the orders.
  targets: z.record(z.string().trim().toUpperCase().max(15), z.number().min(0).max(1)).optional(),
});
export const DecisionSchema = z.object({
  action: z.enum(["approve", "reject"]),
  orders: z.array(OrderSchema).max(10).optional(), // optional edited orders
  note: z.string().max(500).optional(),
});

const PROPOSER = `You are a portfolio assistant for a PAPER-trading account (no real money). Today is {today}.
You get the account snapshot, the user's goals, and risk statistics computed in code.
Propose at most {maxOrders} orders that follow the user's instruction, or none if nothing should change.
Keep each order under \${maxOrderValue} and any single position under {maxPositionPct}% of the portfolio.
Only use symbols already held, or widely known large ETFs (e.g. SPY, VTI, BND) for diversification.
Reply with JSON only: {"summary":"plain-English reasoning citing the statistics","orders":[{"symbol":"AAPL","side":"sell","quantity":2,"reason":"..."}]}
If the user asks for an allocation or a rebalance (e.g. "60% SPY, 40% BND"), do not compute share counts yourself:
reply {"summary":"...","targets":{"SPY":0.6,"BND":0.4}} with weights as fractions of total value, and the server computes the orders.`;

/**
 * Proposes paper trades and PAUSES for a human decision before executing.
 * Execution re-checks every guardrail inside executeOrder, so an edited order
 * cannot bypass the limits.
 *
 * @param {{ tools: any[], getModel: Function, executeOrder: (order) => Promise<any>, audit?: (kind, detail) => Promise<void>, checkpointer: any, limits?: object }} deps
 */
export function buildPortfolioGraph({ tools, getModel, executeOrder, audit = async () => {}, checkpointer, limits = DEFAULT_LIMITS }) {
  const tool = (name) => {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`Tool ${name} is not available`);
    return t;
  };
  const callJson = async (name, args, config) => JSON.parse(toolOutputText(await tool(name).invoke(args, { signal: config?.signal })));
  const emit = (config, e) => config?.writer?.(e);

  // Prices for symbols not in the snapshot (e.g. a new ETF), from a fresh quote.
  async function withPrices(prices, symbols, config) {
    const out = { ...prices };
    const quoteTool = tools.find((x) => x.name === "get_quote");
    if (!quoteTool) return out;
    await Promise.all(
      [...new Set(symbols)].filter((sym) => out[sym] == null).map(async (sym) => {
        try {
          const q = JSON.parse(toolOutputText(await quoteTool.invoke({ symbol: sym }, { signal: config?.signal })));
          if (Number.isFinite(q?.data?.price)) out[sym] = q.data.price;
        } catch {
          // left unpriced: guardrails block orders without a price
        }
      })
    );
    return out;
  }

  async function load(state, config) {
    emit(config, { type: "step", node: "load", status: "start" });
    const [snapshot, goals] = await Promise.all([callJson("get_portfolio", {}, config), callJson("get_goals", {}, config)]);
    emit(config, { type: "step", node: "load", status: "done", positions: snapshot.positions.length });
    return { snapshot, goals };
  }

  async function analyze(state, config) {
    const symbols = state.snapshot.positions.filter((p) => p.value > 0).map((p) => p.symbol).slice(0, 10);
    if (!symbols.length) return { risk: null };
    emit(config, { type: "step", node: "analyze", status: "start", symbols });
    const weights = symbols.map((s) => state.snapshot.positions.find((p) => p.symbol === s).value);
    let risk = null;
    try {
      risk = await callJson("compute_risk", { symbols, weights, from: daysAgo(365), to: today() }, config);
    } catch (err) {
      risk = { error: err.message };
    }
    emit(config, { type: "step", node: "analyze", status: "done" });
    return { risk };
  }

  async function propose(state, config) {
    emit(config, { type: "step", node: "propose", status: "start" });
    const system = PROPOSER.replace("{today}", today())
      .replace("{maxOrders}", String(limits.maxOrdersPerBatch))
      .replace("{maxOrderValue}", String(limits.maxOrderValue))
      .replace("{maxPositionPct}", String(limits.maxPositionPct * 100));
    const context = JSON.stringify({ instruction: state.instruction, snapshot: state.snapshot, goals: state.goals, risk: state.risk });
    const { value, message } = await invokeJson(
      getModel({ tier: "strong", temperature: 0.1 }),
      [new SystemMessage(system), new HumanMessage(context.slice(0, 30_000))],
      ProposalSchema,
      { summary: "I could not produce a valid proposal.", orders: [] },
      { signal: config?.signal }
    );
    let proposal = value;
    if (value.targets && Object.keys(value.targets).length) {
      const s = state.snapshot;
      const prices = await withPrices(s.prices, Object.keys(value.targets), config);
      const plan = planRebalance({
        cash: s.cash,
        positions: Object.fromEntries(s.positions.map((p) => [p.symbol, { quantity: p.quantity }])),
        prices,
        targets: value.targets,
      });
      proposal = { ...value, orders: plan.orders.map(({ symbol, side, quantity, reason }) => ({ symbol, side, quantity, reason })), plan: { before: plan.before, after: plan.after, cashAfter: plan.cashAfter } };
    }
    await audit("proposal", proposal);
    emit(config, { type: "proposal", ...proposal });
    return { proposal, tokens: tokensOf(message) };
  }

  // Code, not the model, decides which proposed orders are allowed. Symbols
  // not held yet (e.g. a diversifying ETF) are priced with a fresh quote.
  async function guard(state, config) {
    const s = state.snapshot;
    const prices = await withPrices(s.prices, state.proposal.orders.map((o) => o.symbol), config);
    const account = {
      cash: s.cash,
      positions: Object.fromEntries(s.positions.map((p) => [p.symbol, { quantity: p.quantity }])),
      prices,
    };
    const batchProblems = checkBatch(state.proposal.orders, limits);
    const allowed = [];
    const blocked = [];
    // Orders run in sequence at execution time (sells first in a rebalance), so
    // each order is checked against the account as the previous ones leave it.
    for (const order of state.proposal.orders) {
      const price = prices[order.symbol];
      const reasons = [...batchProblems, ...checkOrder({ ...order, price }, account, limits)];
      if (reasons.length) {
        blocked.push({ order, reasons });
        continue;
      }
      allowed.push({ ...order, estPrice: price });
      const value = order.quantity * price;
      const held = account.positions[order.symbol]?.quantity || 0;
      account.cash += order.side === "sell" ? value : -value;
      account.positions[order.symbol] = { quantity: held + (order.side === "sell" ? -order.quantity : order.quantity) };
    }
    return { checked: { allowed, blocked }, status: allowed.length ? "awaiting_approval" : "nothing_to_do" };
  }

  // Human-in-the-loop: the graph stops here and is checkpointed. It resumes when
  // the API calls graph.invoke(new Command({ resume: decision }), sameThread).
  async function approve(state) {
    const raw = interrupt({
      type: "approval_required",
      summary: state.proposal.summary,
      orders: state.checked.allowed,
      blocked: state.checked.blocked,
      limits,
    });
    const decision = DecisionSchema.parse(raw);
    await audit(decision.action === "approve" ? "approval" : "rejection", decision);
    return { decision, status: decision.action === "approve" ? "approved" : "rejected" };
  }

  async function execute(state, config) {
    const orders = state.decision.orders ?? state.checked.allowed;
    const fills = [];
    for (const o of orders) {
      try {
        const r = await executeOrder({ symbol: o.symbol, side: o.side, quantity: o.quantity });
        fills.push({ ...o, status: "filled", price: r.price, priceSource: r.priceSource });
      } catch (err) {
        fills.push({ ...o, status: "rejected", error: err.reasons?.join("; ") || err.message });
      }
      emit(config, { type: "fill", ...fills[fills.length - 1] });
    }
    return { fills, status: "executed" };
  }

  return new StateGraph(PortfolioState)
    .addNode("load", load)
    .addNode("analyze", analyze)
    .addNode("propose", propose)
    .addNode("guard", guard)
    .addNode("approve", approve)
    .addNode("execute", execute)
    .addEdge(START, "load")
    .addEdge("load", "analyze")
    .addEdge("analyze", "propose")
    .addEdge("propose", "guard")
    .addConditionalEdges("guard", (s) => (s.checked.allowed.length ? "approve" : END), ["approve", END])
    .addConditionalEdges("approve", (s) => (s.decision.action === "approve" ? "execute" : END), ["execute", END])
    .addEdge("execute", END)
    .compile({ checkpointer });
}
