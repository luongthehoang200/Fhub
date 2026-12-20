import User from "../../../Database_Schema/core/User.js";
import UserHolding from "../../../Database_Schema/finance/UserHolding.js";
import Goal from "../../../Database_Schema/finance/Goal.js";
import Transaction from "../../../Database_Schema/trading/Transaction.js";

// Read-only views of one user's paper account. The userId always comes from the
// authenticated session or MCP token, never from a tool argument.
export async function getAccount(userId) {
  const [user, holding] = await Promise.all([
    User.findById(userId).select("bankingAccountData"),
    UserHolding.findOne({ userId }),
  ]);
  if (!user) throw new Error("User not found");
  const positions = {};
  for (const s of holding?.stocks || []) {
    if (s.quantity > 0) {
      positions[s.stockSymbol.toUpperCase()] = {
        quantity: s.quantity,
        costBasis: s.purchasePrice, // total cost paid (field name kept from the original schema)
        avgCost: s.quantity ? s.purchasePrice / s.quantity : null,
      };
    }
  }
  return { cash: user.bankingAccountData?.cash ?? 0, positions };
}

/** Account plus live prices and weights. */
export async function getPortfolioSnapshot(userId, gateway) {
  const account = await getAccount(userId);
  const symbols = Object.keys(account.positions);
  const quotes = await Promise.all(
    symbols.map((s) => gateway.quote(s).then((q) => [s, q]).catch(() => [s, null]))
  );
  const prices = {};
  const sources = {};
  for (const [s, q] of quotes) {
    if (q) {
      prices[s] = q.data.price;
      sources[s] = q.provenance.source;
    }
  }
  let invested = 0;
  const rows = symbols.map((s) => {
    const p = account.positions[s];
    const price = prices[s] ?? null;
    const value = price != null ? p.quantity * price : null;
    if (value != null) invested += value;
    return { symbol: s, quantity: p.quantity, avgCost: p.avgCost, price, value, unrealizedPnl: value != null ? value - p.costBasis : null, priceSource: sources[s] || null };
  });
  const total = account.cash + invested;
  for (const r of rows) r.weight = r.value != null && total > 0 ? r.value / total : null;
  return { cash: account.cash, investedValue: invested, totalValue: total, positions: rows, prices, asOf: new Date().toISOString() };
}

export async function getGoals(userId) {
  const goals = await Goal.find({ userId }).select("-__v").lean();
  return goals.map((g) => ({
    title: g.title,
    category: g.category,
    targetAmount: g.targetAmount,
    currentAmount: g.currentAmount,
    progress: g.targetAmount ? g.currentAmount / g.targetAmount : null,
    endDate: g.endDate,
    isAchieved: g.isAchieved,
  }));
}

export async function getRecentTransactions(userId, limit = 50) {
  return Transaction.find({ userId }).sort({ date: -1 }).limit(Math.min(limit, 200)).select("description amount type category date -_id").lean();
}
