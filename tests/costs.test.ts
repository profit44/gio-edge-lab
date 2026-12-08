import { describe, it, expect } from "vitest";
import { cpmmImpact, sqrtImpact, impact, reserveAt, DEFAULT_COSTS } from "../lib/engine/costs";
import { backtest } from "../lib/engine/backtest";
import { STRATEGIES } from "../lib/engine/strategies";
import { walk } from "./helpers";

describe("execution costs", () => {
  it("constant-product impact matches x*y=k exactly", () => {
    // pool: y = 100,000 USD quote, x = 100,000 tokens at $1. Buy $10,000: out = x*Δ/(y+Δ) → avg price = (y+Δ)/x
    const y = 100_000, d = 10_000; const out = (100_000 * d) / (y + d); const avg = d / out;
    expect(cpmmImpact("buy", d, y)).toBeCloseTo(avg / 1 - 1, 12);
    // sell $10,000 worth (10,000 tokens): proceeds = y*Δx/(x+Δx)
    const proceeds = (y * 10_000) / (100_000 + 10_000);
    expect(cpmmImpact("sell", d, y)).toBeCloseTo(1 - proceeds / 10_000, 12);
  });
  it("square-root impact grows with sqrt(size/volume)", () => {
    expect(sqrtImpact(4000, 1000, 0.02)).toBeCloseTo(2 * sqrtImpact(1000, 1000, 0.02), 12);
    expect(Number.isNaN(sqrtImpact(1000, 0, 0.02))).toBe(true);
  });
  it("uses the larger (more conservative) estimate and refuses to price an unknowable fill", () => {
    const a = impact("buy", 1000, 50_000, 1_000_000, 0.01)!; expect(a).toBeCloseTo(Math.max(1000 / 50_000, 0.01 * Math.sqrt(1000 / 1_000_000)), 12);
    expect(impact("buy", 1000, null, 0, 0.01)).toBeNull();
    expect(impact("buy", 1e9, 1, 1, 1)).toBe(DEFAULT_COSTS.maxImpact);
  });
  it("reserve history follows y ∝ sqrt(price) and is unavailable for unknown pools", () => {
    expect(reserveAt(1_000_000, 4, 1)).toBeCloseTo(500_000, 6);
    expect(reserveAt(null, 1, 1)).toBeNull();
  });
  it("on a flat market every round trip loses exactly fees + impact + network fee (no free money)", () => {
    const bars = Array.from({ length: 300 }, (_, i) => ({ t: i * 3600, o: 1, h: 1, l: 1, c: i % 40 === 0 ? 1 : 1, v: 100_000 }));
    // force trades with a trivial strategy: mean reversion never fires on a flat line, so use momentum with negative threshold
    const r = backtest(bars, STRATEGIES.momentum, { lookback: 12, threshold: -1, maxHold: 5 }, { sizeUsd: 1000, quoteReserveNowUsd: 500_000 });
    expect(r.trades.length).toBeGreaterThan(5);
    for (const t of r.trades) { expect(t.grossPnlUsd).toBeCloseTo(0, 9); expect(t.netPnlUsd).toBeLessThan(0); expect(t.costUsd).toBeGreaterThan(1000 * 0.0025 * 2 * 0.99); }
  });
  it("bigger positions pay more impact", () => {
    const bars = walk(800, 4, 0.001, 0.02, 1, 20_000);
    const p = { lookback: 12, threshold: 0.03, maxHold: 12 };
    const small = backtest(bars, STRATEGIES.momentum, p, { sizeUsd: 100, quoteReserveNowUsd: 50_000 });
    const big = backtest(bars, STRATEGIES.momentum, p, { sizeUsd: 50_000, quoteReserveNowUsd: 50_000 });
    const avg = (r: typeof small) => r.trades.reduce((s, t) => s + t.entryImpact, 0) / r.trades.length;
    expect(avg(big)).toBeGreaterThan(avg(small) * 10);
  });
});
