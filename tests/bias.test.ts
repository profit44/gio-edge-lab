import { describe, it, expect } from "vitest";
import { STRATEGIES, STRATEGY_IDS, expandGrid } from "../lib/engine/strategies";
import { backtest } from "../lib/engine/backtest";
import { walkForward } from "../lib/engine/walkforward";
import { sma, rollingStd, priorMax, priorMin, priorMean, rateOfChange, trailingVol } from "../lib/engine/indicators";
import { trendRegimes, volRegimes, solRegimes } from "../lib/engine/regime";
import { walk } from "./helpers";

const perturbAfter = (bars: ReturnType<typeof walk>, k: number) => bars.map((b, i) => (i > k ? { ...b, o: b.o * 3, h: b.h * 5, l: b.l * 0.2, c: b.c * 0.1, v: b.v * 100 } : b));

describe("no look-ahead", () => {
  it("indicators at i do not change when bars after i change", () => {
    const a = walk(300, 7).map((b) => b.c), k = 200;
    const b = a.map((x, i) => (i > k ? x * 9 : x));
    for (const f of [(x: number[]) => sma(x, 20), (x: number[]) => rollingStd(x, 20), (x: number[]) => priorMax(x, 20), (x: number[]) => priorMin(x, 20), (x: number[]) => priorMean(x, 20), (x: number[]) => rateOfChange(x, 20), (x: number[]) => trailingVol(x, 24)]) {
      expect(f(a).slice(0, k + 1)).toEqual(f(b).slice(0, k + 1));
    }
  });
  it("every strategy's decisions up to bar k are identical when the future is replaced", () => {
    const bars = walk(600, 11, 0, 0.03); const k = 400;
    const alt = perturbAfter(bars, k);
    for (const id of STRATEGY_IDS) {
      const s = STRATEGIES[id];
      for (const p of expandGrid(s.grid).slice(0, 6)) {
        const ia = s.prepare(bars, p), ib = s.prepare(alt, p);
        for (let i = 0; i <= k; i++) expect(s.decide(i, bars, ia, p, null)).toBe(s.decide(i, alt, ib, p, null));
      }
    }
  });
  it("orders decided at a close fill at the NEXT bar's open, never the same bar", () => {
    const bars = walk(400, 3, 0.002, 0.02);
    const r = backtest(bars, STRATEGIES.momentum, { lookback: 12, threshold: 0.02, maxHold: 12 }, { sizeUsd: 1000 });
    expect(r.trades.length).toBeGreaterThan(0);
    for (const t of r.trades) {
      expect(t.entryMid).toBe(bars[t.entryIdx].o);
      // the entry signal must be visible at the previous close
      const ind = STRATEGIES.momentum.prepare(bars, { lookback: 12, threshold: 0.02, maxHold: 12 });
      expect(ind.roc[t.entryIdx - 1]).toBeGreaterThan(0.02);
      if (t.exitReason === "signal") expect(t.exitMid).toBe(bars[t.exitIdx].o);
    }
  });
  it("backtest results up to bar k are identical when the future is replaced (window ending at k)", () => {
    const bars = walk(500, 5, 0, 0.03); const k = 350;
    const alt = perturbAfter(bars, k);
    for (const id of STRATEGY_IDS) {
      const p = STRATEGIES[id].defaults;
      const a = backtest(bars, STRATEGIES[id], p, { sizeUsd: 1000, end: k + 1, quoteReserveNowUsd: null });
      const b = backtest(alt, STRATEGIES[id], p, { sizeUsd: 1000, end: k + 1, quoteReserveNowUsd: null });
      expect(a.trades).toEqual(b.trades);
      expect(a.equity).toEqual(b.equity);
    }
  });
  it("walk-forward parameter choice for a fold never depends on that fold's out-of-sample bars", () => {
    const bars = walk(1400, 21, 0, 0.025);
    const a = walkForward(bars, STRATEGIES.meanrev, { sizeUsd: 1000, barsPerYear: 8760, quoteReserveNowUsd: null });
    const f0 = a.folds[0];
    const alt = perturbAfter(bars, f0.isEnd - 1);
    const b = walkForward(alt, STRATEGIES.meanrev, { sizeUsd: 1000, barsPerYear: 8760, quoteReserveNowUsd: null });
    expect(b.folds[0].params).toEqual(f0.params);
    expect(b.folds[0].is).toEqual(f0.is);
  });
  it("regime labels are causal (pool trend, volatility, SOL market)", () => {
    const bars = walk(500, 9, 0, 0.02); const k = 300; const alt = perturbAfter(bars, k);
    expect(trendRegimes(bars).slice(0, k + 1)).toEqual(trendRegimes(alt).slice(0, k + 1));
    expect(volRegimes(bars).slice(0, k + 1)).toEqual(volRegimes(alt).slice(0, k + 1));
    const sol: [number, number][] = bars.map((b, i) => [(b.t + 1800) * 1000, 100 + Math.sin(i / 10) * 5]);
    const solAlt: [number, number][] = sol.map(([t, p], i) => [t, i > k ? p * 3 : p]);
    expect(solRegimes(bars, 3600, sol).slice(0, k)).toEqual(solRegimes(bars, 3600, solAlt).slice(0, k));
  });
});
