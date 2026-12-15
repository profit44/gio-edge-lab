import { liveCohort } from "../lib/universe";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseOhlcv, mergeBars, closedBars, WICK_LIMIT } from "../lib/engine/ohlcv";
import { toPoolMeta, classifyStatus, pickEstablished, feeFromName } from "../lib/universe";
import { cohortTest } from "../lib/engine/cohort";
import { stepBook, appendLedger, type PaperBook } from "../lib/engine/paper";
import { canonicalJson, reportHash, memoText } from "../lib/report";
import { DEFAULT_COSTS } from "../lib/engine/costs";
import { walk, flat, meta } from "./helpers";

const fx = (n: string) => JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", n), "utf8"));

describe("CoinGecko data handling (recorded real responses)", () => {
  it("parses real onchain OHLCV newest-first into ascending bars and clamps the bad rug-pull wick", () => {
    const { bars, quality } = parseOhlcv(fx("cg-ohlcv-qrl-2026-12-08.json"), 3600);
    expect(bars.length).toBe(8);
    for (let i = 1; i < bars.length; i++) expect(bars[i].t).toBeGreaterThan(bars[i - 1].t);
    // the real response has a high of 188 on a bar that opened at 0.000176: clamped to the body
    expect(quality.clampedWicks).toBe(1);
    expect(Math.max(...bars.map((b) => b.h / Math.max(b.o, b.c)))).toBeLessThanOrEqual(WICK_LIMIT);
  });
  it("drops malformed rows and never interpolates gaps", () => {
    const { bars, quality } = parseOhlcv({ data: { attributes: { ohlcv_list: [[7200, 1, 1, 1, 1, 5], [0, 1, 1, 1, 1, 5], [3600, "x", 1, 1, 1, 1], [100, -1, 1, 1, 1, 1]] } } }, 3600);
    expect(bars.map((b) => b.t)).toEqual([0, 7200]);
    expect(quality.gaps).toBe(1); expect(quality.droppedBars).toBe(2);
  });
  it("merges re-fetched bars (the last bar is finalised later) and keeps only closed bars for decisions", () => {
    const a = flat(3), b = [{ ...a[2], c: 2 }, { ...a[2], t: a[2].t + 3600 }];
    const m = mergeBars(a, b); expect(m.length).toBe(4); expect(m[2].c).toBe(2);
    expect(closedBars(m, 3600, m[3].t + 1800).length).toBe(3);
  });
  it("normalises real megafilter pools, including dead ones, and picks one pool per base token", () => {
    const j = fx("cg-megafilter-launch-2026-12-08.json");
    const pools = j.data.map((p: any) => toPoolMeta(p, "launch", "t")).filter(Boolean);
    expect(pools.length).toBe(j.data.length);
    expect(pools.filter((p: any) => p.status === "dead").length).toBeGreaterThan(10);
    expect(classifyStatus(5_000_000, 1e6)).toBe("alive"); expect(classifyStatus(20_000, 1e5)).toBe("thin"); expect(classifyStatus(0.01, 0)).toBe("dead");
    expect(feeFromName("SOL / USDC 0.04%")).toBe(0.04); expect(feeFromName("SOL / USDC")).toBeNull();
    const est = pickEstablished([meta({ base: "A", reserveUsd: 1 }), meta({ base: "A", reserveUsd: 5, address: "x" }), meta({ base: "U", baseSymbol: "USDC" })], 10);
    expect(est.map((p) => p.address)).toEqual(["x"]);
  });
});
describe("survivorship cohort test", () => {
  it("keeps dead pools in the cohort and reports survivors separately", () => {
    const alive = { pool: meta({ status: "thin", address: "alive" }), bars: walk(800, 2, 0, 0.03, 1, 20_000).map((b, i) => ({ ...b, t: i * 300 })) };
    const dead = { pool: meta({ status: "dead", address: "dead" }), bars: walk(30, 3, -0.05, 0.05, 1, 5_000).map((b, i) => ({ ...b, t: i * 300 })) };
    const r = cohortTest([alive, dead], "momentum", "minute5", 100);
    expect(r.subsets[0].pools).toBe(2);
    expect(r.subsets[2].pools).toBe(1);
    expect(r.rows.find((x) => x.pool === "dead")!.lifeHours).toBeCloseTo(2.5, 6);
  });
});
describe("paper trading", () => {
  const book: PaperBook = { id: "b", pool: "p", poolName: "P", strategy: "momentum", params: { lookback: 12, threshold: 0.02, maxHold: 12 }, sizeUsd: 1000, costs: DEFAULT_COSTS, verdictAtRegistration: "NO EDGE", quoteReserveUsd: 1e6 };
  it("ignores every bar before the registry start time", () => {
    const bars = walk(500, 5, 0.002, 0.02);
    const { state, events } = stepBook(book, bars, bars[450].t);
    for (const e of events) expect(e.barT).toBeGreaterThanOrEqual(bars[450].t);
    expect(state.bars).toBe(50);
    expect(stepBook(book, bars, bars.at(-1)!.t + 3600).events).toEqual([]);
  });
  it("ledger is append-only: re-running adds nothing; a revised bar adds a revision event instead of rewriting", () => {
    const bars = walk(500, 5, 0.002, 0.02); const start = bars[300].t;
    const a = stepBook(book, bars, start).events; expect(a.length).toBeGreaterThan(0);
    const l1 = appendLedger([], a, "t1"); const l2 = appendLedger(l1.ledger, a, "t2");
    expect(l2.added).toEqual([]);
    const revised = a.map((e, i) => (i === 0 ? { ...e, price: e.price * 1.02 } : e));
    const l3 = appendLedger(l2.ledger, revised, "t3");
    expect(l3.added.length).toBe(1); expect(l3.added[0].type).toBe("revision");
    expect(l3.ledger.slice(0, l1.ledger.length)).toEqual(l1.ledger);
  });
});
describe("report integrity", () => {
  it("canonical JSON is key-order independent and the memo format is fixed", () => {
    expect(canonicalJson({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(canonicalJson({ a: [1, { c: 3, d: 2 }], b: 1 }));
    expect(reportHash({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
    expect(memoText("el-202612080800", "ab")).toBe("gio-edge-lab:v1:el-202612080800:ab");
  });
});

describe("live pool cohort label", () => {
  const uni = { established: { pools: [{ address: "EST111" }] }, launchCohort: { pools: [{ address: "LAUNCH111" }] } };
  it("uses the stored cohort for pools in the study universe and 'custom' otherwise", () => {
    expect(liveCohort("EST111", uni)).toBe("established");
    expect(liveCohort("LAUNCH111", uni)).toBe("launch");
    expect(liveCohort("Ennxh6huB4L8Fu4EbdUnb7SKZJQqQodmfnSyCYWSqDL7", uni)).toBe("custom");
  });
  it("falls back to 'custom', never 'established', when the universe cannot be read", () => {
    expect(liveCohort("EST111", null)).toBe("custom");
    expect(liveCohort("EST111", undefined)).toBe("custom");
  });
});
