import { describe, it, expect } from "vitest";
import { computeMetrics } from "../lib/engine/metrics";
import { deflatedSharpe, normCdf, normInv, median } from "../lib/engine/stats";
import type { RunResult } from "../lib/engine/backtest";
import { flat } from "./helpers";

const run = (equity: number[], trades: number[] = []): RunResult => ({ start: 0, end: equity.length, sizeUsd: 1000, t: equity.map((_, i) => i), equity, grossEquity: equity, exposureBars: equity.length / 2, blockedOrders: 0, open: false,
  trades: trades.map((p, i) => ({ entryT: i, exitT: i + 1, entryIdx: i, exitIdx: i + 1, entryMid: 1, exitMid: 1, entryFill: 1, exitFill: 1, bars: 1, grossRet: p / 1000, netRet: p / 1000, grossPnlUsd: p, netPnlUsd: p, costUsd: 0, entryImpact: 0, exitImpact: 0, exitReason: "signal" as const, regime: null })) });

describe("risk metrics", () => {
  it("max drawdown, win rate, profit factor and exposure", () => {
    const m = computeMetrics(run([0, 100, -100, 50], [100, -200, 150]), flat(4), 8760);
    expect(m.maxDrawdownPct).toBeCloseTo((200 / 1100) * 100, 9);
    expect(m.winRatePct).toBeCloseTo((2 / 3) * 100, 9);
    expect(m.profitFactor).toBeCloseTo(250 / 200, 9);
    expect(m.exposurePct).toBe(50);
    expect(m.netReturnPct).toBeCloseTo(5, 9);
  });
  it("Sharpe is mean/sd of per-bar returns, annualised; null when flat", () => {
    const eq = [10, 0, 10, 0, 10]; const m = computeMetrics(run(eq), flat(5), 100);
    const r = [0.01, -0.01, 0.01, -0.01, 0.01]; const mu = 0.002; const s = Math.sqrt(r.reduce((a, x) => a + (x - mu) ** 2, 0) / 4);
    expect(m.sharpe!).toBeCloseTo((mu / s) * 10, 9);
    expect(computeMetrics(run([0, 0, 0]), flat(3), 100).sharpe).toBeNull();
  });
  it("profit factor is null (not Infinity) when there are no losing trades", () => {
    expect(computeMetrics(run([0, 10], [10]), flat(2), 8760).profitFactor).toBeNull();
  });
});
describe("statistics", () => {
  it("normal CDF / inverse round trip", () => {
    for (const p of [0.01, 0.2, 0.5, 0.9, 0.999]) expect(normCdf(normInv(p))).toBeCloseTo(p, 4);
    expect(median([3, 1, 2, 10])).toBe(2.5);
  });
  it("deflated Sharpe falls as the number of trials grows", () => {
    const one = deflatedSharpe(0.05, 1000, 1, 0.0004, 0, 3).dsr, many = deflatedSharpe(0.05, 1000, 48, 0.0004, 0, 3).dsr;
    expect(one).toBeGreaterThan(many);
    expect(one).toBeGreaterThan(0.9);
  });
});
