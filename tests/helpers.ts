import type { Bar, PoolMeta } from "../lib/types";
/** Deterministic pseudo-random walk (mulberry32) so tests never depend on the network. */
export function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function walk(n: number, seed = 1, drift = 0, vol = 0.01, start = 100, volume = 50_000): Bar[] {
  const r = rng(seed); const out: Bar[] = []; let p = start;
  for (let i = 0; i < n; i++) { const o = p; const c = o * Math.exp(drift + vol * (r() * 2 - 1) * 1.7); const h = Math.max(o, c) * (1 + r() * vol * 0.5); const l = Math.min(o, c) * (1 - r() * vol * 0.5); out.push({ t: 1_700_000_000 + i * 3600, o, h, l, c, v: volume * (0.5 + r()) }); p = c; }
  return out;
}
export const flat = (n: number, px = 1, v = 10_000): Bar[] => Array.from({ length: n }, (_, i) => ({ t: 1_700_000_000 + i * 3600, o: px, h: px, l: px, c: px, v }));
export const meta = (o: Partial<PoolMeta> = {}): PoolMeta => ({ address: "PooL1111111111111111111111111111111111111111", name: "TEST / USDC", dex: "orca", base: "B", baseSymbol: "TEST", quote: "Q", quoteSymbol: "USDC", createdAt: null, reserveUsd: 2_000_000, quoteReserveUsd: 1_000_000, feePct: null, volume24hUsd: 1e6, cohort: "established", status: "alive", reserveAt: "2026-12-08T00:00:00Z", ...o });
