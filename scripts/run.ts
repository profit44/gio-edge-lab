/**
 * Hourly pipeline after collect.ts: study → paper trading → evidence report (anchored next by anchor.ts).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runStudy } from "./study";
import { stepBook, appendLedger, type Registry, type LedgerEvent, type BookState, type PaperBook } from "../lib/engine/paper";
import { fromTuples, closedBars } from "../lib/engine/ohlcv";
import { DEFAULT_COSTS } from "../lib/engine/costs";
import { reportHash, canonicalJson, sha256Hex, METHOD_VERSION, type Report, type Claim } from "../lib/report";
import type { SeriesFile } from "../lib/types";
import type { Universe } from "./collect";

const args = process.argv.slice(2);
const STORE = args.includes("--store") ? args[args.indexOf("--store") + 1] : "./store";
const rd = <T>(p: string, d?: T): T => (existsSync(join(STORE, p)) ? JSON.parse(readFileSync(join(STORE, p), "utf8")) : (d as T));
const wr = (p: string, v: unknown, pretty = false) => { mkdirSync(join(STORE, p, ".."), { recursive: true }); writeFileSync(join(STORE, p), pretty ? JSON.stringify(v, null, 2) : JSON.stringify(v)); };
const nowD = new Date(); const now = nowD.toISOString(); const nowSec = Math.floor(nowD.getTime() / 1000);
const f1 = (x: number | null | undefined) => (x == null ? "n/a" : x.toFixed(1));

const { summary, survivorship } = runStudy();
const uni = rd<Universe>("universe.json");

// Paper registry: created ONCE from the study, then frozen. Its SHA-256 goes into the first report and onto devnet.
let registry = rd<Registry | null>("paper/registry.json", null);
if (!registry) {
  const pools = uni.established.pools.filter((p) => p.status === "alive").sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0)).slice(0, 6);
  const books: PaperBook[] = [];
  for (const pool of pools) {
    const file = rd<{ combos: any[] }>(`study/combos/${pool.address}.json`);
    for (const c of file.combos) {
      const last = c.folds.at(-1);
      if (!last) continue;
      books.push({ id: `${pool.baseSymbol}-${pool.quoteSymbol}-${c.strategy}`.replace(/[^\w-]/g, ""), pool: pool.address, poolName: pool.name, strategy: c.strategy, params: last.params, sizeUsd: 1000, costs: { ...DEFAULT_COSTS, ...(pool.feePct != null ? { feePct: pool.feePct } : {}) }, verdictAtRegistration: c.autopsy.verdict, quoteReserveUsd: pool.quoteReserveUsd ?? (pool.reserveUsd ? pool.reserveUsd / 2 : null) });
    }
  }
  const startT = Math.ceil(nowSec / 3600) * 3600;
  registry = { v: 1, createdAt: now, startT, note: "Parameters are each strategy's walk-forward choice from its last in-sample window, all chosen on data before startT. Frozen: never edited after creation.", books };
  wr("paper/registry.json", registry, true);
}
const registryHash = sha256Hex(canonicalJson(registry));

let ledger = rd<LedgerEvent[]>("paper/ledger.json", []);
const states: BookState[] = []; const added: LedgerEvent[] = [];
for (const book of registry.books) {
  const s = rd<SeriesFile>(`series/${book.pool}.json`);
  const bars = closedBars(fromTuples(s.bars), 3600, nowSec);
  const { state, events } = stepBook(book, bars, registry.startT);
  const r = appendLedger(ledger, events, now); ledger = r.ledger; added.push(...r.added);
  states.push(state);
}
const totals = { realizedUsd: states.reduce((s, b) => s + b.realizedUsd, 0), unrealizedUsd: states.reduce((s, b) => s + b.unrealizedUsd, 0), trades: states.reduce((s, b) => s + b.trades, 0), open: states.filter((b) => b.open).length, barsSinceStart: Math.max(0, ...states.map((b) => b.bars)) };
wr("paper/ledger.json", ledger);
wr("paper/state.json", { v: 1, updatedAt: now, registryHash, startT: registry.startT, totals, books: states });

// Evidence report
const runs = rd<any[]>("state/runs.json", []);
const lastRun = runs.at(-1);
const id = "el-" + now.slice(0, 16).replace(/[-:T]/g, "");
const mom = survivorship.find((s) => s.launch.strategy === "momentum")!;
const nv = summary.naiveVsWalkForward;
const claims: Claim[] = [
  { id: "coverage", kind: "coverage", text: `${summary.universe.established} established Solana pools (≈3,000 hourly bars each) and a frozen launch cohort of ${summary.universe.launch} PumpSwap pools (5-minute bars) from CoinGecko onchain OHLCV.`, evidence: { established: summary.universe.established, launch: summary.universe.launch, universeUpdatedAt: summary.universe.updatedAt } },
  { id: "study", kind: "study", text: `Of ${summary.combos} pool×strategy tests, a naive full-history optimisation looks profitable in ${nv.naiveProfitable}; walk-forward (parameters chosen only on past data) is profitable after costs in ${nv.wfProfitable}. Mean result per $1,000: naive ${f1(nv.meanFullSampleBestPct)}% vs walk-forward ${f1(nv.meanWalkForwardPct)}%.`, evidence: { verdicts: summary.verdicts, causes: summary.causes, naiveVsWalkForward: nv, grossVsNet: summary.grossVsNet } },
  { id: "survivorship", kind: "survivorship", text: `Momentum (default parameters) on the launch cohort: ${mom.launch.subsets.map((s) => `${s.label}: ${s.trades} trades, net ${f1(s.netPerTradePct)}% per trade`).join("; ")}.`, evidence: { subsets: mom.launch.subsets, sizeUsd: mom.launch.sizeUsd } },
  { id: "registry", kind: "registry", text: `Paper-trading registry (${registry.books.length} books, parameters frozen ${registry.createdAt}, trading from ${new Date(registry.startT * 1000).toISOString()}) has SHA-256 ${registryHash}.`, evidence: { registryHash, createdAt: registry.createdAt, startT: registry.startT, books: registry.books.length } },
  { id: "paper", kind: "paper", text: `Paper book: ${totals.trades} closed trades, realised ${totals.realizedUsd.toFixed(2)} USD, unrealised ${totals.unrealizedUsd.toFixed(2)} USD, ${totals.open} open position(s); ${added.length} new ledger event(s) this run.`, evidence: { totals, newEvents: added } },
];
const report: Report = { id, t: now, title: `Edge Lab evidence report ${now.slice(0, 16).replace("T", " ")} UTC`, methodVersion: METHOD_VERSION, claims, sources: (lastRun?.endpoints ?? []).map((e: string) => ({ endpoint: e, fetchedAt: lastRun.at, status: 200 })), disclaimer: "Research output. Backtests and paper trades are simulations with modelled costs; they are not financial advice and do not predict future returns." };
const hash = reportHash(report);
wr(`reports/${id}.json`, report, true);
const index = rd<any[]>("reports/index.json", []).filter((r) => r.id !== id);
index.unshift({ id, t: now, title: report.title, hash, claims: claims.length, anchor: null });
wr("reports/index.json", index.slice(0, 2000), true);
console.log(`[run] study ${summary.combos} combos; paper ${registry.books.length} books, +${added.length} events; report ${id} ${hash.slice(0, 12)}…`);
