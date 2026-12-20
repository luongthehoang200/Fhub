// Risk and performance statistics on daily price/equity series. Pure functions:
// no I/O, so they are easy to test and the AI agent never does arithmetic itself.

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const stdev = (xs) => {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};
const round = (x, dp = 6) => (Number.isFinite(x) ? Number(x.toFixed(dp)) : null);

/** Simple period returns from a value series. */
export function simpleReturns(values) {
  const out = [];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i - 1] > 0) out.push(values[i] / values[i - 1] - 1);
  }
  return out;
}

/**
 * Drawdown episodes from peak to trough to recovery.
 * @param {{date:string,value:number}[]} series
 * @returns {{peakDate,troughDate,recoveryDate,depth,durationBars}[]} deepest first
 */
export function drawdownEpisodes(series, { top = 5 } = {}) {
  const episodes = [];
  let peak = series[0];
  let current = null;
  for (let i = 1; i < series.length; i += 1) {
    const p = series[i];
    if (p.value >= peak.value) {
      if (current) {
        current.recoveryDate = p.date;
        current.durationBars = i - current.peakIndex;
        episodes.push(current);
        current = null;
      }
      peak = { ...p, index: i };
      continue;
    }
    const depth = p.value / peak.value - 1;
    if (!current) current = { peakDate: peak.date, peakIndex: peak.index ?? 0, troughDate: p.date, depth, recoveryDate: null };
    if (depth < current.depth) {
      current.depth = depth;
      current.troughDate = p.date;
    }
  }
  if (current) {
    current.durationBars = series.length - 1 - current.peakIndex;
    episodes.push(current); // still open at the end of the window
  }
  return episodes
    .sort((a, b) => a.depth - b.depth)
    .slice(0, top)
    .map(({ peakIndex, ...e }) => ({ ...e, depth: round(e.depth) }));
}

/** Historical value-at-risk and expected shortfall (as positive loss fractions). */
export function valueAtRisk(returns, confidence = 0.95) {
  if (returns.length < 20) return { var: null, cvar: null };
  const sorted = [...returns].sort((a, b) => a - b);
  const idx = Math.floor((1 - confidence) * sorted.length);
  const tail = sorted.slice(0, Math.max(1, idx + 1));
  return { var: round(-sorted[idx]), cvar: round(-mean(tail)) };
}

export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const x = a.slice(-n);
  const y = b.slice(-n);
  const mx = mean(x);
  const my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i += 1) {
    num += (x[i] - mx) * (y[i] - my);
    dx += (x[i] - mx) ** 2;
    dy += (y[i] - my) ** 2;
  }
  return dx > 0 && dy > 0 ? round(num / Math.sqrt(dx * dy)) : null;
}

export function beta(asset, benchmark) {
  const n = Math.min(asset.length, benchmark.length);
  if (n < 3) return null;
  const x = benchmark.slice(-n);
  const y = asset.slice(-n);
  const mx = mean(x);
  const my = mean(y);
  let cov = 0, varx = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (x[i] - mx) * (y[i] - my);
    varx += (x[i] - mx) ** 2;
  }
  return varx > 0 ? round(cov / varx) : null;
}

/**
 * Summary statistics for a daily value series.
 * @param {{date:string,value:number}[]} series ascending by date
 * @param {{ periodsPerYear?: number, riskFreeRate?: number }} opts 252 for stocks, 365 for crypto
 */
export function summarize(series, { periodsPerYear = 252, riskFreeRate = 0 } = {}) {
  if (!series || series.length < 2) throw new Error("Need at least two data points");
  const values = series.map((p) => p.value);
  const rets = simpleReturns(values);
  const first = values[0];
  const last = values[values.length - 1];
  const years = (Date.parse(series[series.length - 1].date) - Date.parse(series[0].date)) / (365.25 * 86_400_000);
  const totalReturn = last / first - 1;
  const cagr = years > 0 ? (last / first) ** (1 / years) - 1 : null;
  const vol = stdev(rets) * Math.sqrt(periodsPerYear);
  const rfPerPeriod = riskFreeRate / periodsPerYear;
  const excess = rets.map((r) => r - rfPerPeriod);
  const sharpe = stdev(rets) > 0 ? (mean(excess) / stdev(rets)) * Math.sqrt(periodsPerYear) : null;
  const downside = rets.filter((r) => r < rfPerPeriod).map((r) => r - rfPerPeriod);
  const downDev = downside.length > 1 ? Math.sqrt(downside.reduce((a, r) => a + r * r, 0) / downside.length) : NaN;
  const sortino = downDev > 0 ? (mean(excess) / downDev) * Math.sqrt(periodsPerYear) : null;
  const episodes = drawdownEpisodes(series, { top: 3 });
  const maxDrawdown = episodes.length ? episodes[0].depth : 0;
  const { var: var95, cvar: cvar95 } = valueAtRisk(rets, 0.95);
  return {
    start: series[0].date,
    end: series[series.length - 1].date,
    observations: series.length,
    startValue: round(first, 4),
    endValue: round(last, 4),
    totalReturn: round(totalReturn),
    cagr: round(cagr),
    annualizedVolatility: round(vol),
    sharpe: round(sharpe, 4),
    sortino: round(sortino, 4),
    maxDrawdown: round(maxDrawdown),
    calmar: cagr != null && maxDrawdown < 0 ? round(cagr / -maxDrawdown, 4) : null,
    var95Daily: var95,
    cvar95Daily: cvar95,
    drawdowns: episodes,
    bestDay: rets.length ? round(Math.max(...rets)) : null,
    worstDay: rets.length ? round(Math.min(...rets)) : null,
    positiveDaysPct: rets.length ? round(rets.filter((r) => r > 0).length / rets.length) : null,
  };
}

/** Pairwise correlation of daily returns, aligned on shared dates. */
export function correlationMatrix(seriesBySymbol) {
  const symbols = Object.keys(seriesBySymbol);
  const maps = Object.fromEntries(symbols.map((s) => [s, new Map(seriesBySymbol[s].map((p) => [p.date, p.value]))]));
  const shared = [...maps[symbols[0]].keys()].filter((d) => symbols.every((s) => maps[s].has(d))).sort();
  const rets = Object.fromEntries(symbols.map((s) => [s, simpleReturns(shared.map((d) => maps[s].get(d)))]));
  const matrix = symbols.map((a) => symbols.map((b) => (a === b ? 1 : correlation(rets[a], rets[b]))));
  return { symbols, observations: shared.length, matrix };
}
