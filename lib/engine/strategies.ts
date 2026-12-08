import type { Bar } from "../types";
import { sma, rollingStd, priorMax, priorMin, priorMean, rateOfChange } from "./indicators";

/** Long-only rules (spot DEX tokens cannot be shorted reliably). Params are in bars of the series timeframe. */
export type StrategyId = "momentum" | "breakout" | "meanrev";
export type Params = Record<string, number>;
export type Decision = "enter" | "exit" | "hold";

export interface Strategy {
  id: StrategyId; name: string; summary: string;
  grid: Record<string, number[]>;
  defaults: Params;
  /** Precompute causal indicator arrays once per run. */
  prepare(bars: Bar[], p: Params): Record<string, number[]>;
  /** Decision at the CLOSE of bar i, using bars[0..i] only. Orders fill at the OPEN of the next bar. */
  decide(i: number, bars: Bar[], ind: Record<string, number[]>, p: Params, pos: { entryIndex: number; entryPx: number } | null): Decision;
  warmup(p: Params): number;
}

/** Protective stop evaluated on closes (no intrabar fills, which would be optimistic). */
export const STOP_LOSS = 0.25;
const stopHit = (bar: Bar, pos: { entryPx: number } | null) => !!pos && bar.c <= pos.entryPx * (1 - STOP_LOSS);

export const momentum: Strategy = {
  id: "momentum", name: "Momentum",
  summary: "Buy when the trailing L-bar return exceeds θ; exit when it turns negative, after H bars, or on a 25% close-based stop.",
  grid: { lookback: [12, 24, 48], threshold: [0.05, 0.1, 0.2], maxHold: [12, 48] },
  defaults: { lookback: 24, threshold: 0.1, maxHold: 48 },
  prepare: (bars, p) => ({ roc: rateOfChange(bars.map((b) => b.c), p.lookback) }),
  decide(i, bars, ind, p, pos) {
    const r = ind.roc[i];
    if (!Number.isFinite(r)) return "hold";
    if (!pos) return r > p.threshold ? "enter" : "hold";
    if (r < 0 || i - pos.entryIndex >= p.maxHold || stopHit(bars[i], pos)) return "exit";
    return "hold";
  },
  warmup: (p) => p.lookback,
};

export const breakout: Strategy = {
  id: "breakout", name: "Breakout (Donchian + volume)",
  summary: "Buy when the close breaks the prior N-bar high with volume above k x its N-bar average; exit below the prior M-bar low or on a 25% stop.",
  grid: { entryN: [24, 48, 96], exitN: [12, 24], volMult: [1, 1.5] },
  defaults: { entryN: 48, exitN: 24, volMult: 1.5 },
  prepare: (bars, p) => ({ hi: priorMax(bars.map((b) => b.h), p.entryN), lo: priorMin(bars.map((b) => b.l), p.exitN), vavg: priorMean(bars.map((b) => b.v), p.entryN) }),
  decide(i, bars, ind, p, pos) {
    const b = bars[i];
    if (!pos) return Number.isFinite(ind.hi[i]) && b.c > ind.hi[i] && b.v > p.volMult * ind.vavg[i] ? "enter" : "hold";
    if ((Number.isFinite(ind.lo[i]) && b.c < ind.lo[i]) || stopHit(b, pos)) return "exit";
    return "hold";
  },
  warmup: (p) => Math.max(p.entryN, p.exitN),
};

export const meanrev: Strategy = {
  id: "meanrev", name: "Mean reversion (z-score)",
  summary: "Buy when the close is z standard deviations below its N-bar mean; exit when it reverts to the mean, after H bars, or on a 25% stop.",
  grid: { n: [24, 48, 96], z: [1.5, 2, 2.5], maxHold: [12, 24] },
  defaults: { n: 48, z: 2, maxHold: 24 },
  prepare: (bars, p) => { const c = bars.map((b) => b.c); return { m: sma(c, p.n), s: rollingStd(c, p.n) }; },
  decide(i, bars, ind, p, pos) {
    const m = ind.m[i], s = ind.s[i];
    if (!Number.isFinite(m) || !Number.isFinite(s) || s <= 0) return pos && (i - pos.entryIndex >= p.maxHold || stopHit(bars[i], pos)) ? "exit" : "hold";
    const z = (bars[i].c - m) / s;
    if (!pos) return z < -p.z ? "enter" : "hold";
    if (z >= 0 || i - pos.entryIndex >= p.maxHold || stopHit(bars[i], pos)) return "exit";
    return "hold";
  },
  warmup: (p) => p.n,
};

export const STRATEGIES: Record<StrategyId, Strategy> = { momentum, breakout, meanrev };
export const STRATEGY_IDS = Object.keys(STRATEGIES) as StrategyId[];

/** Cartesian product of a parameter grid. */
export function expandGrid(grid: Record<string, number[]>): Params[] {
  let out: Params[] = [{}];
  for (const [k, vals] of Object.entries(grid)) out = out.flatMap((p) => vals.map((v) => ({ ...p, [k]: v })));
  return out;
}
export const paramKey = (p: Params) => Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join(",");
/** Grid neighbours: params that differ by one step in exactly one dimension. */
export function neighbours(grid: Record<string, number[]>, p: Params): Params[] {
  const out: Params[] = [];
  for (const [k, vals] of Object.entries(grid)) {
    const i = vals.indexOf(p[k]);
    for (const j of [i - 1, i + 1]) if (i >= 0 && j >= 0 && j < vals.length) out.push({ ...p, [k]: vals[j] });
  }
  return out;
}
