/**
 * Collector. Modes:
 *  --mode full   build/refresh the universe and OHLCV (≈85 CoinGecko calls). The launch cohort is FROZEN on first run.
 *  --mode paper  append the latest hourly bars for the pre-registered paper-trading pools (≤10 calls).
 * Writes JSON into --store (a checkout of the public "data" branch). Never prints the API key.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { cg, sourceLog } from "../lib/cg/client";
import { toPoolMeta, pickEstablished, classifyStatus } from "../lib/universe";
import { parseOhlcv, mergeBars, toTuples, fromTuples } from "../lib/engine/ohlcv";
import { rpc, KNOWN_PROGRAMS } from "../lib/solana/rpc";
import { BAR_SECONDS, type PoolMeta, type SeriesFile, type Timeframe } from "../lib/types";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const STORE = arg("--store", "./store");
const MODE = arg("--mode", "paper");
const now = new Date().toISOString();
const rd = <T>(p: string, d: T): T => (existsSync(join(STORE, p)) ? JSON.parse(readFileSync(join(STORE, p), "utf8")) : d);
const wr = (p: string, v: unknown) => { mkdirSync(join(STORE, p, ".."), { recursive: true }); writeFileSync(join(STORE, p), JSON.stringify(v)); };

export interface Universe { v: 1; updatedAt: string; launchCohort: { frozenAt: string; selection: string; createdFrom: string | null; createdTo: string | null; pools: PoolMeta[] }; established: { selection: string; pools: PoolMeta[] } }

async function fetchSeries(pool: PoolMeta, tf: Timeframe, limit: number, before?: number, pages = 1): Promise<SeriesFile> {
  const agg = tf === "hour" ? "hour?aggregate=1" : tf === "minute15" ? "minute?aggregate=15" : "minute?aggregate=5";
  const path = `/onchain/networks/solana/pools/${pool.address}/ohlcv/${agg}&limit=${limit}&currency=usd${before ? `&before_timestamp=${before}` : ""}`;
  const file = `series/${pool.address}.json`;
  const old = rd<SeriesFile | null>(file, null);
  // Page backwards with before_timestamp when more than one page of history is requested.
  let bars: ReturnType<typeof parseOhlcv>["bars"] = []; let quality = parseOhlcv(null, BAR_SECONDS[tf]).quality; let p = path;
  for (let page = 0; page < pages; page++) {
    let json: any = null;
    try { json = await cg(p, { ttlSeconds: 300 }); } catch (e) { console.log("[collect] ohlcv failed", pool.name, (e as Error).message); break; }
    const r = parseOhlcv(json, BAR_SECONDS[tf]);
    if (!r.bars.length) break;
    bars = mergeBars(r.bars, bars); quality = { ...r.quality, clampedWicks: quality.clampedWicks + r.quality.clampedWicks, droppedBars: quality.droppedBars + r.quality.droppedBars };
    if (r.bars.length < limit) break;
    p = path.replace(/&before_timestamp=\d+/, "") + "&before_timestamp=" + r.bars[0].t;
  }
  const merged = old ? mergeBars(fromTuples(old.bars), bars) : bars;
  const s: SeriesFile = { v: 1, pool, timeframe: tf, bars: toTuples(merged), fetchedAt: now, endpoint: path.split("?")[0], quality: { ...quality, gaps: merged.reduce((g, b, i) => g + (i && b.t - merged[i - 1].t > BAR_SECONDS[tf] ? 1 : 0), 0), bars: merged.length, firstT: merged[0]?.t ?? null, lastT: merged.at(-1)?.t ?? null, clampedWicks: (old?.quality.clampedWicks ?? 0) + quality.clampedWicks } };
  wr(file, s);
  return s;
}

async function refreshSol(days: number) {
  const j: any = await cg(`/coins/solana/market_chart?vs_currency=usd&days=${days}`, { ttlSeconds: 600 }).catch(() => null);
  if (!j?.prices) return;
  const old = rd<{ prices: [number, number][] }>("sol.json", { prices: [] });
  const m = new Map<number, number>(old.prices); for (const [t, p] of j.prices) m.set(t, p);
  wr("sol.json", { updatedAt: now, endpoint: "/coins/solana/market_chart", prices: [...m.entries()].sort((a, b) => a[0] - b[0]) });
}

async function full() {
  let uni = rd<Universe | null>("universe.json", null);
  // Launch cohort: every PumpSwap pool (graduated pump.fun token) created in four 1-hour slices 7-8 days before the first run,
  // dead or alive, with no liquidity/volume filter. Frozen once chosen; each pool is studied over its first ~83 hours of life.
  if (!uni?.launchCohort?.pools?.length) {
    const slices = [[168, 169], [174, 175], [180, 181], [186, 187]];
    const sel = "/onchain/pools/megafilter?networks=solana&dexes=pumpswap&sort=pool_created_at_desc";
    const pools: PoolMeta[] = []; const seen = new Set<string>();
    for (const [lo, hi] of slices) for (let page = 1; page <= 2; page++) {
      const j: any = await cg(`${sel}&pool_created_hour_min=${lo}&pool_created_hour_max=${hi}&page=${page}`, { ttlSeconds: 3600 });
      for (const p of j?.data ?? []) { const m = toPoolMeta(p, "launch", now); if (m && !seen.has(m.address)) { seen.add(m.address); pools.push(m); } }
    }
    const created = pools.map((p) => p.createdAt).filter(Boolean).sort() as string[];
    uni = { v: 1, updatedAt: now, launchCohort: { frozenAt: now, selection: sel + " with pool_created_hour windows 168-169, 174-175, 180-181, 186-187 (pages 1-2 each, no liquidity or volume filter)", createdFrom: created[0] ?? null, createdTo: created.at(-1) ?? null, pools }, established: { selection: "", pools: [] } };
  }
  // Established cohort: today's largest, older Solana pools (survivors by construction; labelled as such everywhere).
  const estSel = "/onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&reserve_in_usd_min=500000&pool_created_hour_min=1500";
  const cands: PoolMeta[] = [];
  for (let page = 1; page <= 3; page++) { const j: any = await cg(`${estSel}&page=${page}`, { ttlSeconds: 3600 }); for (const p of j?.data ?? []) { const m = toPoolMeta(p, "established", now); if (m) cands.push(m); } }
  let est = pickEstablished(cands, 18);
  // Enrich with composition (quote-side reserve) and fee, one multi call.
  const multi: any = await cg(`/onchain/networks/solana/pools/multi/${est.map((p) => p.address).join(",")}?include_composition=true`, { ttlSeconds: 600 }).catch(() => null);
  const byA = new Map<string, any>((multi?.data ?? []).map((p: any) => [p.attributes?.address, p]));
  est = est.map((p) => { const m = byA.get(p.address); const x = m ? toPoolMeta(m, "established", now) : null; return x ? { ...p, quoteReserveUsd: x.quoteReserveUsd ?? p.quoteReserveUsd, feePct: x.feePct ?? p.feePct, reserveUsd: x.reserveUsd ?? p.reserveUsd } : p; });
  uni.established = { selection: estSel + " (pages 1-3, one pool per base token, pools whose base token is a stablecoin skipped)", pools: est };
  // Refresh liveness of the frozen launch cohort (status only; membership never changes).
  const lc = uni.launchCohort.pools;
  for (let i = 0; i < lc.length; i += 30) {
    const chunk = lc.slice(i, i + 30);
    const j: any = await cg(`/onchain/networks/solana/pools/multi/${chunk.map((p) => p.address).join(",")}`, { ttlSeconds: 600 }).catch(() => null);
    const m = new Map<string, any>((j?.data ?? []).map((p: any) => [p.attributes?.address, p.attributes]));
    for (const p of chunk) { const a = m.get(p.address); const r = a ? Number(a.reserve_in_usd) : null; const v = a ? Number(a.volume_usd?.h24) : null; p.reserveUsd = r; p.volume24hUsd = v; p.status = classifyStatus(r, v); p.reserveAt = now; }
  }
  uni.updatedAt = now;
  wr("universe.json", uni);
  for (const p of est) { const old = existsSync(join(STORE, `series/${p.address}.json`)); await fetchSeries(p, "hour", 1000, undefined, old ? 1 : 3); }
  for (const p of lc) if (!existsSync(join(STORE, `series/${p.address}.json`))) await fetchSeries(p, "minute5", 1000, p.createdAt ? Math.floor(Date.parse(p.createdAt) / 1000) + 1000 * 300 : undefined);
  await refreshSol(45);
  // Read-only Solana mainnet check: does each established pool account exist, and which DEX program owns it?
  for (const p of est) {
    try {
      const info: any = await rpc("getAccountInfo", [p.address, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" }]);
      const owner = info?.value?.owner ?? null;
      p.onchain = { owner, program: owner ? KNOWN_PROGRAMS[owner] ?? null : null, exists: !!info?.value, slot: info?.context?.slot ?? null, checkedAt: new Date().toISOString() };
    } catch { p.onchain = { owner: null, program: null, exists: false, slot: null, checkedAt: new Date().toISOString() }; }
  }
  wr("universe.json", uni);
}

async function paper() {
  const reg = rd<{ books: { pool: string }[] } | null>("paper/registry.json", null);
  const uni = rd<Universe | null>("universe.json", null);
  if (!reg || !uni) { console.log("[collect] no paper registry yet"); return; }
  // Registry pools stay tracked even if they later drop out of the established cohort (fallback: metadata stored with the series).
  const pools = [...new Set(reg.books.map((b) => b.pool))].map((a) => uni.established.pools.find((p) => p.address === a) ?? rd<SeriesFile | null>(`series/${a}.json`, null)?.pool).filter(Boolean) as PoolMeta[];
  for (const p of pools) await fetchSeries(p, "hour", 30);
  await refreshSol(2);
}

(MODE === "full" ? full().then(paper) : paper()).then(() => {
  const calls = sourceLog.filter((s) => !s.cached);
  const log = rd<any[]>("state/runs.json", []);
  log.push({ at: now, mode: MODE, calls: calls.length, failed: calls.filter((c) => c.status !== 200).length, endpoints: [...new Set(calls.map((c) => c.endpoint.split("?")[0].replace(/[1-9A-HJ-NP-Za-km-z]{32,44}(,[1-9A-HJ-NP-Za-km-z]{32,44})*/g, "{address}")))] });
  wr("state/runs.json", log.slice(-500));
  console.log(`[collect] mode=${MODE} calls=${calls.length} failed=${calls.filter((c) => c.status !== 200).length}`);
}).catch((e) => { console.error("[collect] failed:", e.message); process.exit(1); });
