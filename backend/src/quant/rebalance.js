import BigNumber from "bignumber.js";

/**
 * Orders that move a portfolio toward target weights.
 *
 * - Targets are fractions of total value (cash + positions); they may sum to less
 *   than 1 (the rest stays in cash), never more.
 * - Symbols held but not in `targets` are left alone unless sellUnlisted is set.
 * - Sells are computed first, buys are then limited by available cash.
 * - Whole shares by default; trades smaller than minTradeValue are skipped.
 *
 * @param {{ cash:number, positions:Record<string,{quantity:number}>, prices:Record<string,number>,
 *           targets:Record<string,number>, minTradeValue?:number, fractional?:boolean, sellUnlisted?:boolean }} input
 * @returns {{ orders: Array<{symbol,side,quantity,estValue,reason}>, before: Record<string,number>, after: Record<string,number>, cashAfter: number, unpriced: string[] }}
 */
export function planRebalance({ cash, positions = {}, prices = {}, targets, minTradeValue = 25, fractional = false, sellUnlisted = false }) {
  const tgt = Object.fromEntries(Object.entries(targets || {}).map(([s, w]) => [s.toUpperCase(), Number(w)]));
  if (Object.values(tgt).some((w) => !Number.isFinite(w) || w < 0)) throw new Error("Target weights must be numbers >= 0");
  const sum = Object.values(tgt).reduce((a, b) => a + b, 0);
  if (sum > 1.0001) throw new Error(`Target weights add up to ${(sum * 100).toFixed(1)}%, more than 100%`);

  const held = Object.fromEntries(Object.entries(positions).map(([s, p]) => [s.toUpperCase(), new BigNumber(p.quantity || 0)]));
  const symbols = [...new Set([...Object.keys(held), ...Object.keys(tgt)])];
  const unpriced = symbols.filter((s) => !(prices[s] > 0) && (tgt[s] != null || held[s]?.gt(0)));
  const value = (s) => (held[s] || new BigNumber(0)).times(prices[s] || 0);

  let total = new BigNumber(cash || 0);
  for (const s of symbols) total = total.plus(value(s));
  const weights = () => Object.fromEntries(symbols.filter((s) => prices[s] > 0).map((s) => [s, total.gt(0) ? value(s).div(total).decimalPlaces(4).toNumber() : 0]));
  const before = weights();

  const roundQty = (q) => (fractional ? q.decimalPlaces(4, BigNumber.ROUND_DOWN) : q.integerValue(BigNumber.ROUND_DOWN));
  const orders = [];
  let cashLeft = new BigNumber(cash || 0);

  // 1. Sells (over-weight, or unlisted when requested)
  for (const s of symbols) {
    if (!(prices[s] > 0) || !held[s]?.gt(0)) continue;
    const target = tgt[s] ?? (sellUnlisted ? 0 : null);
    if (target == null) continue;
    const excess = value(s).minus(total.times(target));
    if (excess.lte(0)) continue;
    let qty = roundQty(excess.div(prices[s]));
    if (qty.gt(held[s])) qty = held[s];
    const est = qty.times(prices[s]);
    if (qty.lte(0) || est.lt(minTradeValue)) continue;
    orders.push({ symbol: s, side: "sell", quantity: qty.toNumber(), estValue: est.decimalPlaces(2).toNumber(), reason: `reduce to ${(target * 100).toFixed(1)}% target` });
    held[s] = held[s].minus(qty);
    cashLeft = cashLeft.plus(est);
  }

  // 2. Buys (under-weight), largest gap first, limited by cash
  const gaps = Object.keys(tgt)
    .filter((s) => prices[s] > 0)
    .map((s) => ({ s, gap: total.times(tgt[s]).minus(value(s)) }))
    .filter((g) => g.gap.gt(0))
    .sort((a, b) => b.gap.comparedTo(a.gap));
  for (const { s, gap } of gaps) {
    const spend = BigNumber.min(gap, cashLeft);
    const qty = roundQty(spend.div(prices[s]));
    const est = qty.times(prices[s]);
    if (qty.lte(0) || est.lt(minTradeValue)) continue;
    orders.push({ symbol: s, side: "buy", quantity: qty.toNumber(), estValue: est.decimalPlaces(2).toNumber(), reason: `raise to ${(tgt[s] * 100).toFixed(1)}% target` });
    held[s] = (held[s] || new BigNumber(0)).plus(qty);
    cashLeft = cashLeft.minus(est);
  }

  return { orders, before, after: weights(), cashAfter: cashLeft.decimalPlaces(2).toNumber(), unpriced };
}
