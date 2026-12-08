import type { Bar, PoolMeta, Timeframe, DataQuality } from "../types";
import { BARS_PER_YEAR, BAR_SECONDS } from "../types";
import { STRATEGIES, type StrategyId, type Params } from "./strategies";
import { walkForward, stitch, type GridRow } from "./walkforward";
import { backtest } from "./backtest";
import { computeMetrics, type Metrics } from "./metrics";
import { trendRegimes, solRegimes } from "./regime";
import { autopsy, regimeTable, type Autopsy, type CapacityRow, type RegimeRow } from "./autopsy";
import { DEFAULT_COSTS, type CostModel } from "./costs";

export const CAPACITY_SIZES = [100, 1000, 10000, 50000];
export interface CompactTrade { e: number; x: number; ep: number; xp: number; r: number; g: number; c: number; why: string; reg: string | null }
export interface ComboResult {
  v: 1; pool: string; poolName: string; strategy: StrategyId; timeframe: Timeframe; cohort: PoolMeta["cohort"]; status: PoolMeta["status"];
  sizeUsd: number; costs: CostModel; bars: number; firstT: number | null; lastT: number | null;
  ok: boolean; reason?: string;
  folds: { k: number; isFrom: number; isTo: number; oosFrom: number; oosTo: number; params: Params; isNet: number; isSharpe: number | null; isTrades: number; oosNet: number; oosSharpe: number | null; oosTrades: number }[];
  oos: Metrics | null; fullBest: GridRow | null; fullGrid: GridRow[]; wfe: number | null; nTrials: number;
  capacity: CapacityRow[]; trendTable: RegimeRow[]; solTable: RegimeRow[];
  equity: [number, number, number, number][]; trades: CompactTrade[]; autopsy: Autopsy;
}

function downsample<T>(xs: T[], max: number): T[] { if (xs.length <= max) return xs; const step = xs.length / max; const out: T[] = []; for (let i = 0; i < max; i++) out.push(xs[Math.floor(i * step)]); out.push(xs[xs.length - 1]); return out; }

export function analyze(input: { bars: Bar[]; pool: PoolMeta; timeframe: Timeframe; quality: DataQuality; strategy: StrategyId; sizeUsd?: number; costs?: CostModel; sol?: [number, number][] | null; folds?: number }): ComboResult {
  const { bars, pool, timeframe } = input;
  const strat = STRATEGIES[input.strategy];
  const sizeUsd = input.sizeUsd ?? 1000;
  const costs = { ...DEFAULT_COSTS, ...(pool.feePct != null ? { feePct: pool.feePct } : {}), ...(input.costs ?? {}) };
  const bpy = BARS_PER_YEAR[timeframe];
  const trend = trendRegimes(bars); const sol = solRegimes(bars, BAR_SECONDS[timeframe], input.sol ?? null);
  const regimes = trend.map((t, i) => `${t}|${sol[i]}`);
  const qNow = pool.status === "alive" ? pool.quoteReserveUsd ?? (pool.reserveUsd != null ? pool.reserveUsd / 2 : null) : null;
  const wf = walkForward(bars, strat, { sizeUsd, costs, quoteReserveNowUsd: qNow, regimes, folds: input.folds ?? 4, barsPerYear: bpy });
  const capacity: CapacityRow[] = wf.ok ? CAPACITY_SIZES.map((s) => {
    const st = stitch(wf.folds.map((f) => backtest(bars, strat, f.params, { sizeUsd: s, costs, start: f.oosStart, end: f.oosEnd, quoteReserveNowUsd: qNow, regimes })), s);
    const m = computeMetrics(st, bars, bpy);
    return { sizeUsd: s, netReturnPct: m.netReturnPct, grossReturnPct: m.grossReturnPct, trades: m.trades };
  }) : [];
  const trades = wf.oos?.run.trades ?? [];
  const trendTable = regimeTable(trades, (l) => l.split("|")[0]);
  const solTable = regimeTable(trades, (l) => l.split("|")[1] ?? "SOL n/a");
  const ap = autopsy({ wf, strat, capacity, sizeUsd, cohort: pool.cohort, status: pool.status, quality: input.quality, trendTable, solTable });
  let equity: [number, number, number, number][] = [];
  if (wf.oos) {
    const r = wf.oos.run; const p0 = bars[r.start]?.c ?? 1;
    const idx = new Map(bars.map((b, i) => [b.t, i] as const));
    equity = downsample(r.t.map((t, i) => [t, +(r.equity[i] / sizeUsd * 100).toFixed(3), +(r.grossEquity[i] / sizeUsd * 100).toFixed(3), +((bars[idx.get(t)!].c / p0 - 1) * 100).toFixed(3)] as [number, number, number, number]), 320);
  }
  const T = (i: number) => bars[Math.min(i, bars.length - 1)].t;
  return {
    v: 1, pool: pool.address, poolName: pool.name, strategy: input.strategy, timeframe, cohort: pool.cohort, status: pool.status,
    sizeUsd, costs, bars: bars.length, firstT: bars[0]?.t ?? null, lastT: bars.at(-1)?.t ?? null, ok: wf.ok, reason: wf.reason,
    folds: wf.folds.map((f) => ({ k: f.k, isFrom: T(f.isStart), isTo: T(f.isEnd - 1), oosFrom: T(f.oosStart), oosTo: T(f.oosEnd - 1), params: f.params, isNet: f.is.netReturnPct, isSharpe: f.is.sharpe, isTrades: f.is.trades, oosNet: f.oos.netReturnPct, oosSharpe: f.oos.sharpe, oosTrades: f.oos.trades })),
    oos: wf.oos?.metrics ?? null, fullBest: wf.fullSample.best, fullGrid: wf.fullSample.grid, wfe: wf.wfe, nTrials: wf.nTrials,
    capacity, trendTable, solTable, equity,
    trades: trades.slice(-150).map((t) => ({ e: t.entryT, x: t.exitT, ep: t.entryFill, xp: t.exitFill, r: +(t.netRet * 100).toFixed(3), g: +(t.grossRet * 100).toFixed(3), c: +t.costUsd.toFixed(3), why: t.exitReason, reg: t.regime })),
    autopsy: ap,
  };
}
