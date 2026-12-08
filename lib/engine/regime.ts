import type { Bar } from "../types";
import { sma, trailingVol } from "./indicators";

export type Trend = "uptrend" | "downtrend" | "range";
/**
 * Causal per-bar regime of the traded pool itself: close vs its 48-bar mean and that mean's 12-bar slope.
 * Label at i uses bars[0..i] only; used to tag the regime at each trade's decision bar.
 */
export function trendRegimes(bars: Bar[], n = 48, slopeN = 12): Trend[] {
  const c = bars.map((b) => b.c); const m = sma(c, n);
  return c.map((x, i) => {
    if (!Number.isFinite(m[i]) || i < slopeN || !Number.isFinite(m[i - slopeN])) return "range";
    const slope = m[i] / m[i - slopeN] - 1;
    if (x > m[i] && slope > 0.01) return "uptrend";
    if (x < m[i] && slope < -0.01) return "downtrend";
    return "range";
  });
}
/** Volatility state: trailing 24-bar vol above / below the median of the previous 240 bars' vol. */
export function volRegimes(bars: Bar[]): ("hot" | "calm")[] {
  const v = trailingVol(bars.map((b) => b.c), 24);
  return v.map((x, i) => {
    const w = v.slice(Math.max(0, i - 240), i).filter(Number.isFinite).sort((a, b) => a - b);
    if (!Number.isFinite(x) || w.length < 24) return "calm";
    return x > w[w.length >> 1] ? "hot" : "calm";
  });
}
/**
 * Market regime from CoinGecko's SOL hourly price (/coins/solana/market_chart): "SOL risk-on" when SOL is above its
 * trailing 48-point mean at the decision time. Aligned causally (last SOL point at or before the bar close).
 */
export function solRegimes(bars: Bar[], barSeconds: number, sol: [number, number][] | null): string[] {
  if (!sol?.length) return bars.map(() => "SOL n/a");
  const pts = [...sol].sort((a, b) => a[0] - b[0]);
  const px = pts.map((p) => p[1]); const m = sma(px, 48);
  let j = -1;
  return bars.map((b) => {
    const tClose = (b.t + barSeconds) * 1000;
    while (j + 1 < pts.length && pts[j + 1][0] <= tClose) j++;
    if (j < 0 || !Number.isFinite(m[j])) return "SOL n/a";
    return px[j] >= m[j] ? "SOL risk-on" : "SOL risk-off";
  });
}
