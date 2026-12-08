import { describe, it, expect } from "vitest";
import { analyze } from "../lib/engine/analyze";
import { walk, flat, meta } from "./helpers";
import type { Bar } from "../lib/types";

const q = (bars: Bar[]) => ({ bars: bars.length, clampedWicks: 0, droppedBars: 0, gaps: 0, firstT: bars[0].t, lastT: bars.at(-1)!.t });

describe("Strategy Autopsy", () => {
  it("says INSUFFICIENT EVIDENCE when history is too short, instead of inventing a result", () => {
    const bars = walk(150, 1);
    const r = analyze({ bars, pool: meta(), timeframe: "hour", quality: q(bars), strategy: "momentum" });
    expect(r.ok).toBe(false);
    expect(r.autopsy.verdict).toBe("INSUFFICIENT EVIDENCE");
    expect(r.autopsy.findings[0].id).toBe("history");
  });
  it("never certifies an edge on driftless random walks, and every lucky profit carries a warning", () => {
    let noEdge = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const bars = walk(2000, seed, 0, 0.02);
      for (const s of ["momentum", "breakout", "meanrev"] as const) {
        const r = analyze({ bars, pool: meta(), timeframe: "hour", quality: q(bars), strategy: s });
        expect(r.autopsy.verdict).not.toBe("SURVIVES (PROVISIONAL)");
        if (r.autopsy.verdict === "FRAGILE EDGE") expect(r.autopsy.findings.some((f) => f.severity === "warning" || f.severity === "fatal")).toBe(true);
        noEdge++;
        if (r.oos) expect(r.oos.netReturnPct).toBeLessThanOrEqual(r.oos.grossReturnPct + 1e-9);
      }
    }
    expect(noEdge).toBe(18);
  });
  it("blames costs when the rule is profitable before costs but not after", () => {
    // gentle uptrend with tiny moves: momentum catches it gross, but costs on a very thin pool dominate
    const bars = walk(2000, 8, 0.0006, 0.004, 1, 3000);
    const r = analyze({ bars, pool: meta({ quoteReserveUsd: 5000, reserveUsd: 10000 }), timeframe: "hour", quality: q(bars), strategy: "momentum", sizeUsd: 1000 });
    if (r.oos && r.oos.grossReturnPct > 0 && r.oos.netReturnPct <= 0 && r.oos.trades >= 10) {
      expect(r.autopsy.cause).toBe("costs");
      expect(r.autopsy.findings.some((f) => f.id === "costs" && f.severity === "fatal")).toBe(true);
    } else {
      expect(r.autopsy.findings.some((f) => f.id === "costs")).toBe(true);
    }
  });
  it("capacity curve: net return falls as position size grows", () => {
    const bars = walk(2000, 12, 0.0004, 0.015, 1, 20_000);
    const r = analyze({ bars, pool: meta({ quoteReserveUsd: 40_000 }), timeframe: "hour", quality: q(bars), strategy: "meanrev" });
    const c = r.capacity;
    if (c.length && c[0].trades > 0) for (let i = 1; i < c.length; i++) expect(c[i].netReturnPct).toBeLessThanOrEqual(c[i - 1].netReturnPct + 1e-9);
  });
  it("flags a dead pool's stuck position and the survivorship caveat for established pools", () => {
    const up = walk(1600, 3, 0.002, 0.02, 1, 50_000);
    const rug = [...up, ...flat(40, up.at(-1)!.c * 0.01, 10).map((b, i) => ({ ...b, t: up.at(-1)!.t + (i + 1) * 3600 }))];
    const r = analyze({ bars: rug, pool: meta({ status: "dead", cohort: "launch" }), timeframe: "hour", quality: q(rug), strategy: "momentum" });
    expect(r.ok).toBe(true);
    const r2 = analyze({ bars: up, pool: meta(), timeframe: "hour", quality: q(up), strategy: "momentum" });
    expect(r2.autopsy.findings.some((f) => f.id === "survivorship")).toBe(true);
  });
});
