import { fmtPct } from "@/lib/format";
export const VerdictBadge = ({ v }: { v: string }) => <span className={`badge v-${v.split(/[\s(]/)[0]}`}>{v}</span>;
export const Pct = ({ v, d = 1 }: { v: number | null | undefined; d?: number }) => <span className={v == null ? "muted" : v > 0 ? "up" : v < 0 ? "down" : ""}>{fmtPct(v ?? null, d)}</span>;
export const num = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "n/a" : v.toFixed(d));
export const utc = (sec: number | null | undefined) => (sec == null ? "n/a" : new Date(sec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC");
export const CAUSE_LABEL: Record<string, string> = { "too-few-trades": "Too few trades", costs: "Costs ate the edge", overfitting: "Overfitting", regime: "Regime dependent", "no-signal": "No signal", fragility: "Parameter fragile", concentration: "One trade carries it", "not-significant": "Not significant after deflation", none: "None" };
