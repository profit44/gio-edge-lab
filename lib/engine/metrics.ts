import type { Bar } from "../types";
import type { RunResult } from "./backtest";
import { mean, sd, median, skew, kurtosis } from "./stats";

export interface Metrics {
  bars: number; trades: number;
  netReturnPct: number; grossReturnPct: number; buyHoldPct: number;
  maxDrawdownPct: number; sharpe: number | null; sortino: number | null;
  winRatePct: number | null; profitFactor: number | null; avgTradePct: number | null; medianTradePct: number | null;
  tStat: number | null; exposurePct: number; costUsd: number; costShareOfGrossPct: number | null;
  blockedOrders: number; srPerBar: number; skew: number; kurtosis: number;
}

export function barReturns(r: RunResult): number[] {
  const out: number[] = []; let prev = 0;
  for (const e of r.equity) { out.push((e - prev) / r.sizeUsd); prev = e; }
  return out;
}

export function computeMetrics(r: RunResult, bars: Bar[], barsPerYear: number): Metrics {
  const n = r.equity.length;
  const rets = barReturns(r);
  const m = mean(rets), s = sd(rets);
  const down = rets.filter((x) => x < 0);
  const dd = Math.sqrt(rets.reduce((a, x) => a + Math.min(x, 0) ** 2, 0) / Math.max(rets.length, 1));
  let peak = r.sizeUsd, mdd = 0;
  for (const e of r.equity) { const v = r.sizeUsd + e; if (v > peak) peak = v; mdd = Math.max(mdd, (peak - v) / peak); }
  const tr = r.trades.map((t) => t.netRet);
  const wins = r.trades.filter((t) => t.netPnlUsd > 0), losses = r.trades.filter((t) => t.netPnlUsd <= 0);
  const sumW = wins.reduce((a, t) => a + t.netPnlUsd, 0), sumL = -losses.reduce((a, t) => a + t.netPnlUsd, 0);
  const costUsd = r.trades.reduce((a, t) => a + t.costUsd, 0);
  const grossPnl = r.trades.reduce((a, t) => a + t.grossPnlUsd, 0);
  const s0 = bars[r.start]?.c, s1 = bars[r.end - 1]?.c;
  const ts = tr.length >= 2 && sd(tr) > 0 ? mean(tr) / (sd(tr) / Math.sqrt(tr.length)) : null;
  return {
    bars: n, trades: r.trades.length,
    netReturnPct: n ? (r.equity[n - 1] / r.sizeUsd) * 100 : 0,
    grossReturnPct: n ? (r.grossEquity[n - 1] / r.sizeUsd) * 100 : 0,
    buyHoldPct: s0 && s1 ? (s1 / s0 - 1) * 100 : 0,
    maxDrawdownPct: mdd * 100,
    sharpe: s > 0 ? (m / s) * Math.sqrt(barsPerYear) : null,
    sortino: dd > 0 && down.length ? (m / dd) * Math.sqrt(barsPerYear) : null,
    winRatePct: tr.length ? (wins.length / tr.length) * 100 : null,
    profitFactor: tr.length ? (sumL > 0 ? sumW / sumL : null) : null,
    avgTradePct: tr.length ? mean(tr) * 100 : null,
    medianTradePct: tr.length ? median(tr) * 100 : null,
    tStat: ts,
    exposurePct: n ? (r.exposureBars / n) * 100 : 0,
    costUsd, costShareOfGrossPct: grossPnl > 0 ? (costUsd / grossPnl) * 100 : null,
    blockedOrders: r.blockedOrders,
    srPerBar: s > 0 ? m / s : 0, skew: skew(rets), kurtosis: kurtosis(rets),
  };
}
