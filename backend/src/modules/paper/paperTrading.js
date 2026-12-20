import BigNumber from "bignumber.js";
import User from "../../../Database_Schema/core/User.js";
import UserHolding from "../../../Database_Schema/finance/UserHolding.js";
import StockTransaction from "../../../Database_Schema/trading/StockTransaction.js";
import AuditLog from "./auditLog.model.js";
import { checkOrder, DEFAULT_LIMITS } from "./guardrails.js";
import { getPortfolioSnapshot } from "../portfolio/portfolio.service.js";

const round2 = (x) => Number(new BigNumber(x).toFixed(2));

export class OrderRejected extends Error {
  constructor(reasons) {
    super(`Order rejected: ${reasons.join("; ")}`);
    this.code = "ORDER_REJECTED";
    this.reasons = reasons;
  }
}

/**
 * Executes one paper order at the server's market price.
 * Used by the stock simulator route and, after a human approves, by the agent.
 * @returns {Promise<{ transaction, price, priceSource }>}
 */
export async function executePaperOrder({ userId, symbol, side, quantity, gateway, limits = DEFAULT_LIMITS, runId = null, fallbackPrice = null }) {
  symbol = String(symbol).toUpperCase();
  let price = null;
  let priceSource = null;
  try {
    const quote = await gateway.quote(symbol);
    price = quote.data.price;
    priceSource = quote.provenance.source;
  } catch {
    // Only used when no market-data provider is configured (local development).
    if (fallbackPrice != null && process.env.NODE_ENV !== "production") {
      price = Number(fallbackPrice);
      priceSource = "client-fallback";
    }
  }

  const snapshot = await getPortfolioSnapshot(userId, gateway);
  const account = {
    cash: snapshot.cash,
    positions: Object.fromEntries(snapshot.positions.map((p) => [p.symbol, { quantity: p.quantity }])),
    prices: { ...snapshot.prices, ...(price ? { [symbol]: price } : {}) },
  };
  const reasons = checkOrder({ side, symbol, quantity, price }, account, limits);
  if (reasons.length) {
    await AuditLog.create({ userId, kind: "guardrail_block", runId, detail: { symbol, side, quantity, price, reasons } }).catch(() => {});
    throw new OrderRejected(reasons);
  }

  const user = await User.findById(userId);
  const holding = (await UserHolding.findOne({ userId })) || new UserHolding({ userId, stocks: [] });
  const total = new BigNumber(quantity).times(price);
  let stock = holding.stocks.find((s) => s.stockSymbol.toUpperCase() === symbol);

  if (side === "buy") {
    user.bankingAccountData.cash = round2(new BigNumber(user.bankingAccountData.cash).minus(total));
    user.bankingAccountData.stockValue = round2(new BigNumber(user.bankingAccountData.stockValue).plus(total));
    if (stock) {
      stock.quantity = Number(new BigNumber(stock.quantity).plus(quantity));
      stock.purchasePrice = round2(new BigNumber(stock.purchasePrice).plus(total));
    } else {
      holding.stocks.push({ stockSymbol: symbol, quantity, purchasePrice: round2(total) });
    }
  } else {
    // Selling reduces cost basis proportionally (average-cost method).
    const fraction = new BigNumber(quantity).div(stock.quantity);
    const costRemoved = new BigNumber(stock.purchasePrice).times(fraction);
    user.bankingAccountData.cash = round2(new BigNumber(user.bankingAccountData.cash).plus(total));
    user.bankingAccountData.stockValue = round2(BigNumber.max(0, new BigNumber(user.bankingAccountData.stockValue).minus(costRemoved)));
    stock.quantity = Number(new BigNumber(stock.quantity).minus(quantity));
    stock.purchasePrice = round2(new BigNumber(stock.purchasePrice).minus(costRemoved));
    if (stock.quantity <= 0) holding.stocks = holding.stocks.filter((s) => s.stockSymbol.toUpperCase() !== symbol);
  }

  await user.save();
  await holding.save();
  const transaction = await StockTransaction.create({ stockSymbol: symbol, type: side, quantity, price, userId });
  await AuditLog.create({ userId, kind: "fill", runId, detail: { symbol, side, quantity, price, priceSource } }).catch(() => {});
  return { transaction, price, priceSource };
}
