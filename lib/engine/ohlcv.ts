import type { Bar, DataQuality } from "../types";

/** A wick more than WICK_LIMIT x beyond the body is treated as a bad print and clamped to the body. */
export const WICK_LIMIT = 5;

/**
 * Parse a CoinGecko onchain OHLCV response (GeckoTerminal format, newest first:
 * [timestamp, open, high, low, close, volume_usd]) into ascending, de-duplicated bars.
 * No interpolation: missing intervals stay missing and are counted as gaps.
 */
export function parseOhlcv(json: any, barSeconds: number): { bars: Bar[]; quality: DataQuality } {
  const list: unknown[] = json?.data?.attributes?.ohlcv_list ?? [];
  const byT = new Map<number, Bar>();
  let dropped = 0, clamped = 0;
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) { dropped++; continue; }
    const [t, o, h, l, c, v] = row.map(Number);
    if (![t, o, h, l, c, v].every(Number.isFinite) || o <= 0 || c <= 0 || v < 0) { dropped++; continue; }
    const top = Math.max(o, c), bot = Math.min(o, c);
    let hh = Math.max(h, top), ll = Math.min(l > 0 ? l : bot, bot);
    if (hh > top * WICK_LIMIT) { hh = top; clamped++; }
    if (ll < bot / WICK_LIMIT) { ll = bot; clamped++; }
    byT.set(t, { t, o, h: hh, l: ll, c, v });
  }
  const bars = [...byT.values()].sort((a, b) => a.t - b.t);
  let gaps = 0;
  for (let i = 1; i < bars.length; i++) if (bars[i].t - bars[i - 1].t > barSeconds) gaps++;
  return { bars, quality: { bars: bars.length, clampedWicks: clamped, droppedBars: dropped + (list.length - dropped - byT.size), gaps, firstT: bars[0]?.t ?? null, lastT: bars.at(-1)?.t ?? null } };
}

/** Merge new bars into stored bars. A re-fetched bar replaces the stored one (CoinGecko finalises the last bar). */
export function mergeBars(stored: Bar[], fresh: Bar[]): Bar[] {
  const m = new Map(stored.map((b) => [b.t, b] as const));
  for (const b of fresh) m.set(b.t, b);
  return [...m.values()].sort((a, b) => a.t - b.t);
}

export const toTuples = (bars: Bar[]) => bars.map((b) => [b.t, b.o, b.h, b.l, b.c, b.v] as [number, number, number, number, number, number]);
export const fromTuples = (rows: [number, number, number, number, number, number][]): Bar[] => rows.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }));

/** Only bars whose interval has fully ended by nowSec are usable for decisions. */
export const closedBars = (bars: Bar[], barSeconds: number, nowSec: number) => bars.filter((b) => b.t + barSeconds <= nowSec);
