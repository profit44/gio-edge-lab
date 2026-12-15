import type { PoolMeta, Cohort, PoolStatus } from "./types";

const num = (x: unknown): number | null => { const n = Number(x); return x == null || x === "" || !Number.isFinite(n) ? null : n; };
const idAddr = (id?: string) => (id ?? "").replace(/^solana_/, "");

/** Fee tier that CoinGecko appends to some pool names, e.g. "SOL / USDC 0.04%". */
export function feeFromName(name: unknown): number | null { const m = String(name ?? "").match(/\s(\d+(?:\.\d+)?)%$/); return m ? Number(m[1]) : null; }

/** Liveness from CoinGecko's current numbers: dead = no meaningful liquidity or trading left. */
export function classifyStatus(reserveUsd: number | null, vol24: number | null): PoolStatus {
  if (reserveUsd == null || reserveUsd < 1000 || (vol24 ?? 0) < 100) return "dead";
  if (reserveUsd < 50000) return "thin";
  return "alive";
}

/** Normalise a CoinGecko onchain pool object (JSON:API) into PoolMeta. */
export function toPoolMeta(p: any, cohort: Cohort, at: string): PoolMeta | null {
  const a = p?.attributes; if (!a?.address) return null;
  const [bs, qs] = String(a.name ?? "").split(" / ");
  const reserveUsd = num(a.reserve_in_usd);
  const vol = num(a.volume_usd?.h24);
  return {
    address: a.address, name: a.name ?? a.address, dex: p.relationships?.dex?.data?.id ?? "unknown",
    base: idAddr(p.relationships?.base_token?.data?.id), baseSymbol: (bs ?? "?").trim(),
    quote: idAddr(p.relationships?.quote_token?.data?.id), quoteSymbol: (qs ?? "?").trim().replace(/\s+\d+(\.\d+)?%$/, ""),
    createdAt: a.pool_created_at ?? null, reserveUsd, quoteReserveUsd: num(a.quote_token_liquidity_usd), feePct: num(a.pool_fee_percentage) ?? feeFromName(a.name),
    volume24hUsd: vol, cohort, status: classifyStatus(reserveUsd, vol), reserveAt: at,
  };
}

const STABLES = new Set(["USDC", "USDT", "PYUSD", "USDS", "USDG", "USD1", "UXD", "USDe", "OUSD", "JupUSD", "USDH", "FDUSD", "AUSD", "USX", "EURC", "CASH", "PRIME"]);
/** Established cohort: one pool per base token (largest reserve), skipping stable/stable pairs. */
export function pickEstablished(pools: PoolMeta[], max: number): PoolMeta[] {
  const best = new Map<string, PoolMeta>();
  for (const p of pools) {
    if (STABLES.has(p.baseSymbol)) continue; // stable/stable, or a stable priced in SOL (just inverse SOL)
    const prev = best.get(p.base);
    if (!prev || (p.reserveUsd ?? 0) > (prev.reserveUsd ?? 0)) best.set(p.base, p);
  }
  return [...best.values()].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0)).slice(0, max);
}

/**
 * Cohort label for a pool looked up live by address: the stored cohort if the pool is in the study universe,
 * otherwise "custom". A pasted pool is never called "established" just because it was looked up live
 * (a dead launch pool would otherwise read "established · dead").
 */
export function liveCohort(address: string, uni: { established: { pools: { address: string }[] }; launchCohort: { pools: { address: string }[] } } | null | undefined): Cohort {
  if (uni?.established.pools.some((p) => p.address === address)) return "established";
  if (uni?.launchCohort.pools.some((p) => p.address === address)) return "launch";
  return "custom";
}
