import type { Bar } from "../types";
import { backtest, type RunResult, type Trade } from "./backtest";
import { computeMetrics, type Metrics } from "./metrics";
import { expandGrid, type Strategy, type Params } from "./strategies";
import type { CostModel } from "./costs";

export interface WFOptions { sizeUsd: number; costs?: CostModel; quoteReserveNowUsd?: number | null; regimes?: string[]; folds?: number; barsPerYear: number; minTradesIS?: number }
export interface WFFold { k: number; isStart: number; isEnd: number; oosStart: number; oosEnd: number; params: Params; is: Metrics; oos: Metrics }
export interface GridRow { params: Params; netReturnPct: number; sharpe: number | null; trades: number; srPerBar: number }
export interface WFResult {
  ok: boolean; reason?: string; folds: WFFold[]; warmup: number; nTrials: number;
  oos: { run: RunResult; metrics: Metrics } | null;
  fullSample: { best: GridRow | null; grid: GridRow[]; start: number; end: number };
  wfe: number | null; paramChanges: number;
}

/** Objective used to pick parameters inside the in-sample window ONLY. */
export function objective(m: Metrics, minTrades = 3): number {
  if (m.trades < minTrades || m.sharpe == null) return -1e9 + m.netReturnPct;
  return m.sharpe;
}

export function stitch(runs: RunResult[], sizeUsd: number): RunResult {
  const out: RunResult = { start: runs[0]?.start ?? 0, end: runs.at(-1)?.end ?? 0, sizeUsd, t: [], equity: [], grossEquity: [], trades: [], exposureBars: 0, blockedOrders: 0, open: false };
  let off = 0, goff = 0;
  for (const r of runs) {
    out.t.push(...r.t); out.equity.push(...r.equity.map((e) => e + off)); out.grossEquity.push(...r.grossEquity.map((e) => e + goff));
    out.trades.push(...r.trades); out.exposureBars += r.exposureBars; out.blockedOrders += r.blockedOrders;
    off += r.equity.at(-1) ?? 0; goff += r.grossEquity.at(-1) ?? 0;
  }
  return out;
}

/**
 * Rolling walk-forward: usable bars after warm-up are cut into (folds + 2) equal segments.
 * Fold k optimises on segments [k, k+2) (in-sample) and trades segment k+2 (out-of-sample) with the chosen params.
 * Parameter choice never sees out-of-sample bars (tests/bias.test.ts checks this by perturbing OOS data).
 */
export function walkForward(bars: Bar[], strat: Strategy, o: WFOptions): WFResult {
  const grid = expandGrid(strat.grid);
  const warm = Math.max(...grid.map((p) => strat.warmup(p))) + 1;
  const F = o.folds ?? 4;
  const usable = bars.length - warm;
  const seg = Math.floor(usable / (F + 2));
  const empty: WFResult = { ok: false, folds: [], warmup: warm, nTrials: grid.length, oos: null, fullSample: { best: null, grid: [], start: warm, end: bars.length }, wfe: null, paramChanges: 0 };
  if (seg < 24) return { ...empty, reason: `Not enough history: ${bars.length} bars, need at least ${warm + 24 * (F + 2)} for ${F} folds after a ${warm}-bar warm-up.` };
  const run = (p: Params, start: number, end: number) => backtest(bars, strat, p, { sizeUsd: o.sizeUsd, costs: o.costs, start, end, quoteReserveNowUsd: o.quoteReserveNowUsd, regimes: o.regimes });
  const folds: WFFold[] = []; const oosRuns: RunResult[] = [];
  for (let k = 0; k < F; k++) {
    const isStart = warm + k * seg, isEnd = isStart + 2 * seg, oosStart = isEnd, oosEnd = k === F - 1 ? bars.length : oosStart + seg;
    let best: { p: Params; m: Metrics; score: number } | null = null;
    for (const p of grid) {
      const m = computeMetrics(run(p, isStart, isEnd), bars, o.barsPerYear);
      const sc = objective(m, o.minTradesIS);
      if (!best || sc > best.score) best = { p, m, score: sc };
    }
    const oosRun = run(best!.p, oosStart, oosEnd);
    oosRuns.push(oosRun);
    folds.push({ k, isStart, isEnd, oosStart, oosEnd, params: best!.p, is: best!.m, oos: computeMetrics(oosRun, bars, o.barsPerYear) });
  }
  const st = stitch(oosRuns, o.sizeUsd);
  const oosMetrics = computeMetrics(st, bars, o.barsPerYear);
  // Naive full-sample optimisation: what an ordinary backtester would report.
  const fullGrid: GridRow[] = grid.map((p) => { const m = computeMetrics(run(p, warm, bars.length), bars, o.barsPerYear); return { params: p, netReturnPct: m.netReturnPct, sharpe: m.sharpe, trades: m.trades, srPerBar: m.srPerBar }; });
  const fb = [...fullGrid].sort((a, b) => (b.trades >= 3 ? b.sharpe ?? -1e9 : -1e9) - (a.trades >= 3 ? a.sharpe ?? -1e9 : -1e9) || b.netReturnPct - a.netReturnPct)[0] ?? null;
  const isMean = folds.reduce((s, f) => s + f.is.netReturnPct / Math.max(f.isEnd - f.isStart, 1), 0) / folds.length;
  const oosMean = oosMetrics.netReturnPct / Math.max(st.equity.length, 1);
  let changes = 0; for (let k = 1; k < folds.length; k++) if (JSON.stringify(folds[k].params) !== JSON.stringify(folds[k - 1].params)) changes++;
  return { ok: true, folds, warmup: warm, nTrials: grid.length, oos: { run: st, metrics: oosMetrics }, fullSample: { best: fb, grid: fullGrid, start: warm, end: bars.length }, wfe: isMean > 0 ? oosMean / isMean : null, paramChanges: changes };
}
