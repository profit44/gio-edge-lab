import type { Bar, PoolMeta, Timeframe } from "../types";
import { BARS_PER_YEAR } from "../types";
import { STRATEGIES, type StrategyId } from "./strategies";
import { backtest } from "./backtest";
import { DEFAULT_COSTS, type CostModel } from "./costs";

export interface CohortPoolRow { pool: string; name: string; status: PoolMeta["status"]; bars: number; lifeHours: number; trades: number; netPnlUsd: number; grossPnlUsd: number; heldIntoDeath: number; volAfter24hUsd: number; wins: number }
export interface CohortSubset { label: string; pools: number; poolsTraded: number; trades: number; netPnlUsd: number; grossPnlUsd: number; netPerTradePct: number | null; grossPerTradePct: number | null; winRatePct: number | null; heldIntoDeath: number }
export interface CohortResult { strategy: StrategyId; params: Record<string, number>; sizeUsd: number; rows: CohortPoolRow[]; subsets: CohortSubset[] }

/**
 * Survivorship test with FIXED, pre-specified parameters (the strategy defaults; nothing is optimised):
 * run the rule on every pool of a cohort chosen before outcomes were known, then compare with the subset
 * a typical backtest would see (pools that survived). Dead pools stay in, including trades stuck when the price history ends.
 */
export function cohortTest(series: { bars: Bar[]; pool: PoolMeta }[], strategy: StrategyId, timeframe: Timeframe, sizeUsd = 1000, costs: CostModel = DEFAULT_COSTS, barSeconds = 300): CohortResult {
  const strat = STRATEGIES[strategy]; const p = strat.defaults;
  const rows: CohortPoolRow[] = series.map(({ bars, pool }) => {
    const r = backtest(bars, strat, p, { sizeUsd, costs: { ...costs, ...(pool.feePct != null ? { feePct: pool.feePct } : {}) }, quoteReserveNowUsd: null });
    return { pool: pool.address, name: pool.name, status: pool.status, bars: bars.length, lifeHours: bars.length ? (bars.at(-1)!.t - bars[0].t + barSeconds) / 3600 : 0,
      trades: r.trades.length, wins: r.trades.filter((t) => t.netPnlUsd > 0).length, netPnlUsd: r.trades.reduce((s, t) => s + t.netPnlUsd, 0), grossPnlUsd: r.trades.reduce((s, t) => s + t.grossPnlUsd, 0), heldIntoDeath: r.trades.filter((t) => t.exitReason === "data-end").length,
      volAfter24hUsd: bars.length ? bars.filter((b) => b.t >= bars[0].t + 86400).reduce((s, b) => s + b.v, 0) : 0 };
  });
  void BARS_PER_YEAR[timeframe];
  const sub = (label: string, f: (r: CohortPoolRow) => boolean): CohortSubset => {
    const rs = rows.filter(f); const trades = rs.reduce((s, r) => s + r.trades, 0);
    const wins = rs.reduce((s, r) => s + r.wins, 0);
    const net = rs.reduce((s, r) => s + r.netPnlUsd, 0), gross = rs.reduce((s, r) => s + r.grossPnlUsd, 0);
    return { label, pools: rs.length, poolsTraded: rs.filter((r) => r.trades > 0).length, trades, netPnlUsd: net, grossPnlUsd: gross, netPerTradePct: trades ? (net / trades / sizeUsd) * 100 : null, grossPerTradePct: trades ? (gross / trades / sizeUsd) * 100 : null, winRatePct: trades ? (wins / trades) * 100 : null, heldIntoDeath: rs.reduce((s, r) => s + r.heldIntoDeath, 0) };
  };
  return { strategy, params: p, sizeUsd, rows, subsets: [
    sub("Whole cohort (dead pools included)", () => true),
    sub("Survivors only: pools with ≥ $10K volume after their first 24h", (r) => r.volAfter24hUsd >= 10000),
    sub("Survivors only: pools alive today", (r) => r.status !== "dead"),
  ] };
}
