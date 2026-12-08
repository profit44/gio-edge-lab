/**
 * Runs the full study on the stored data: walk-forward + Strategy Autopsy for every established pool x strategy,
 * and the fixed-parameter survivorship test on the frozen launch cohort. Writes study/*.json and a report.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { analyze, type ComboResult } from "../lib/engine/analyze";
import { cohortTest } from "../lib/engine/cohort";
import { STRATEGY_IDS } from "../lib/engine/strategies";
import { fromTuples } from "../lib/engine/ohlcv";
import type { SeriesFile } from "../lib/types";
import type { Universe } from "./collect-types";

const args = process.argv.slice(2);
const STORE = args.includes("--store") ? args[args.indexOf("--store") + 1] : "./store";
const rd = <T>(p: string): T => JSON.parse(readFileSync(join(STORE, p), "utf8"));
const wr = (p: string, v: unknown) => { mkdirSync(join(STORE, p, ".."), { recursive: true }); writeFileSync(join(STORE, p), JSON.stringify(v)); };

export interface SummaryRow { pool: string; name: string; dex: string; cohort: string; status: string; strategy: string; verdict: string; cause: string; headline: string; oosNetPct: number | null; oosGrossPct: number | null; oosTrades: number; oosSharpe: number | null; maxDdPct: number | null; buyHoldPct: number | null; fullBestPct: number | null; wfe: number | null }

export function runStudy() {
  const t0 = Date.now();
  const uni = rd<Universe>("universe.json");
  const sol = existsSync(join(STORE, "sol.json")) ? rd<{ prices: [number, number][] }>("sol.json").prices : null;
  const rows: SummaryRow[] = [];
  for (const pool of uni.established.pools) {
    const s = rd<SeriesFile>(`series/${pool.address}.json`);
    const bars = fromTuples(s.bars);
    const combos: ComboResult[] = STRATEGY_IDS.map((id) => analyze({ bars, pool, timeframe: s.timeframe, quality: s.quality, strategy: id, sol }));
    wr(`study/combos/${pool.address}.json`, { pool, quality: s.quality, combos });
    for (const c of combos) rows.push({ pool: pool.address, name: pool.name, dex: pool.dex, cohort: pool.cohort, status: pool.status, strategy: c.strategy, verdict: c.autopsy.verdict, cause: c.autopsy.cause, headline: c.autopsy.headline, oosNetPct: c.oos?.netReturnPct ?? null, oosGrossPct: c.oos?.grossReturnPct ?? null, oosTrades: c.oos?.trades ?? 0, oosSharpe: c.oos?.sharpe ?? null, maxDdPct: c.oos?.maxDrawdownPct ?? null, buyHoldPct: c.oos?.buyHoldPct ?? null, fullBestPct: c.fullBest?.netReturnPct ?? null, wfe: c.wfe });
  }
  const launch = uni.launchCohort.pools.map((pool) => { const s = rd<SeriesFile>(`series/${pool.address}.json`); return { pool, bars: fromTuples(s.bars) }; });
  const est = uni.established.pools.map((pool) => ({ pool, bars: fromTuples(rd<SeriesFile>(`series/${pool.address}.json`).bars) }));
  const survivorship = STRATEGY_IDS.map((id) => ({ launch: cohortTest(launch, id, "minute5", 100, undefined, 300), established: cohortTest(est, id, "hour", 1000, undefined, 3600) }));
  wr("study/survivorship.json", { launchCohort: { ...uni.launchCohort, pools: undefined, size: launch.length, dead: launch.filter((l) => l.pool.status === "dead").length, lifeHoursMedian: median(launch.map((l) => l.bars.length ? (l.bars.at(-1)!.t - l.bars[0].t + 300) / 3600 : 0)) }, results: survivorship });
  const count = (f: (r: SummaryRow) => boolean) => rows.filter(f).length;
  const verdicts = ["SURVIVES (PROVISIONAL)", "FRAGILE EDGE", "NO EDGE", "INSUFFICIENT EVIDENCE"].map((v) => ({ verdict: v, n: count((r) => r.verdict === v) }));
  const causes = [...new Set(rows.map((r) => r.cause))].map((c) => ({ cause: c, n: count((r) => r.cause === c) })).sort((a, b) => b.n - a.n);
  const valid = rows.filter((r) => r.oosNetPct != null && r.fullBestPct != null);
  const summary = {
    v: 1, computedAt: new Date().toISOString(), runtimeMs: Date.now() - t0, sizeUsd: 1000,
    universe: { established: uni.established.pools.length, launch: launch.length, updatedAt: uni.updatedAt },
    combos: rows.length, verdicts, causes,
    naiveVsWalkForward: { combos: valid.length, meanFullSampleBestPct: mean(valid.map((r) => r.fullBestPct!)), meanWalkForwardPct: mean(valid.map((r) => r.oosNetPct!)), medianFullSampleBestPct: median(valid.map((r) => r.fullBestPct!)), medianWalkForwardPct: median(valid.map((r) => r.oosNetPct!)), naiveProfitable: valid.filter((r) => r.fullBestPct! > 0).length, wfProfitable: valid.filter((r) => r.oosNetPct! > 0).length },
    grossVsNet: { grossProfitable: rows.filter((r) => (r.oosGrossPct ?? 0) > 0).length, netProfitable: rows.filter((r) => (r.oosNetPct ?? 0) > 0).length },
    rows,
  };
  wr("study/summary.json", summary);
  return { summary, survivorship };
}
const mean = (x: number[]) => (x.length ? x.reduce((s, v) => s + v, 0) / x.length : null);
function median(x: number[]) { if (!x.length) return null; const s = [...x].sort((a, b) => a - b); const k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; }

if (process.argv[1]?.endsWith("study.ts")) {
  const { summary, survivorship } = runStudy();
  console.log(`[study] ${summary.combos} combos in ${summary.runtimeMs} ms`, JSON.stringify(summary.verdicts), JSON.stringify(summary.causes), JSON.stringify(summary.naiveVsWalkForward), JSON.stringify(summary.grossVsNet));
  for (const s of survivorship) console.log("[study] survivorship", s.launch.strategy, JSON.stringify(s.launch.subsets.map((x) => [x.label.slice(0, 30), x.pools, x.poolsTraded, x.trades, Math.round(x.netPnlUsd), Math.round(x.grossPnlUsd), x.heldIntoDeath])), "EST", JSON.stringify(s.established.subsets[0]));
}
