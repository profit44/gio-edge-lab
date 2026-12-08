export const fmtUsd = (v: number | null | undefined, digits = 1): string => {
  if (v == null || !Number.isFinite(v)) return "n/a";
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e9) return s + "$" + (a / 1e9).toFixed(digits) + "B";
  if (a >= 1e6) return s + "$" + (a / 1e6).toFixed(digits) + "M";
  if (a >= 1e3) return s + "$" + (a / 1e3).toFixed(digits) + "K";
  if (a >= 1) return s + "$" + a.toFixed(2);
  if (a === 0) return "$0";
  return s + "$" + a.toPrecision(3);
};
export const fmtPct = (v: number | null | undefined, digits = 1): string =>
  v == null || !Number.isFinite(v) ? "n/a" : (v > 0 ? "+" : "") + v.toFixed(digits) + "%";
export const fmtNum = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "n/a" : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const pctChange = (now: number | null | undefined, prev: number | null | undefined): number | null =>
  now == null || prev == null || !Number.isFinite(now) || !Number.isFinite(prev) || prev === 0 ? null : ((now - prev) / Math.abs(prev)) * 100;
export const minutesBetween = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / 60000;
export const fmtUtc = (iso: string): string => iso.replace("T", " ").replace(/\.\d+Z$|Z$/, " UTC");
export const shortAddr = (a: string): string => (a.length > 12 ? a.slice(0, 4) + "…" + a.slice(-4) : a);
