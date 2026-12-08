/**
 * Execution cost model. Every fill pays:
 *  - the pool's swap fee (CoinGecko pool_fee_percentage when present, else a 0.25% default),
 *  - a flat Solana network + priority fee per swap (default $0.01),
 *  - price impact, taken as the LARGER of two estimates (conservative):
 *      a) constant-product impact on the quote reserve: buy  Δ/y,  sell 1 - 1/(1 + Δ/y)
 *         where y is the quote-side reserve in USD estimated for that bar (see reserveAt),
 *      b) square-root market impact on bar volume: k · σ_bar · sqrt(Δ / V_bar)  (Almgren-style empirical law).
 *  If neither estimate is available (unknown reserve AND zero bar volume) the order does NOT fill.
 */
export interface CostModel { feePct: number; networkFeeUsd: number; sqrtK: number; maxImpact: number }
export const DEFAULT_COSTS: CostModel = { feePct: 0.25, networkFeeUsd: 0.01, sqrtK: 1, maxImpact: 0.95 };

export function cpmmImpact(side: "buy" | "sell", sizeUsd: number, quoteReserveUsd: number): number {
  if (!(quoteReserveUsd > 0)) return NaN;
  const q = sizeUsd / quoteReserveUsd;
  return side === "buy" ? q : 1 - 1 / (1 + q);
}
export function sqrtImpact(sizeUsd: number, barVolumeUsd: number, barVol: number, k = 1): number {
  if (!(barVolumeUsd > 0) || !Number.isFinite(barVol)) return NaN;
  return k * Math.max(barVol, 0.002) * Math.sqrt(sizeUsd / barVolumeUsd);
}
/** Combined impact as a fraction of price, or null when the order cannot be filled. */
export function impact(side: "buy" | "sell", sizeUsd: number, quoteReserveUsd: number | null, barVolumeUsd: number, barVol: number, m: CostModel = DEFAULT_COSTS): number | null {
  const a = quoteReserveUsd != null ? cpmmImpact(side, sizeUsd, quoteReserveUsd) : NaN;
  const b = sqrtImpact(sizeUsd, barVolumeUsd, barVol, m.sqrtK);
  const cands = [a, b].filter(Number.isFinite);
  if (!cands.length) return null; // neither a reserve nor decision-bar volume: cost cannot be estimated, so no fill
  return Math.min(Math.max(...cands), m.maxImpact);
}
/**
 * Quote reserve at a past bar for a constant-product pool whose invariant k did not change:
 * y = sqrt(k·p) ⇒ y_t = y_now · sqrt(p_t / p_now). Only used while the pool is alive now; for dead or thin pools
 * (where today's reserve says nothing about the past) we return null and rely on the volume-based estimate.
 */
export function reserveAt(quoteReserveNowUsd: number | null, priceNow: number, priceT: number): number | null {
  if (quoteReserveNowUsd == null || !(quoteReserveNowUsd > 0) || !(priceNow > 0) || !(priceT > 0)) return null;
  return quoteReserveNowUsd * Math.sqrt(priceT / priceNow);
}
