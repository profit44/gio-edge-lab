type P = [number, number, number, number];
/** Equity curves in % of position size: net (after costs), gross (before costs) and buy-and-hold. */
export function EquityChart({ points, height = 220, marks = [] }: { points: P[]; height?: number; marks?: { t: number; label: string }[] }) {
  const W = 760, H = height, L = 52, R = 10, T = 10, B = 24;
  if (points.length < 2) return <div className="muted small">No out-of-sample equity to draw.</div>;
  const xs = points.map((p) => p[0]); const ys = points.flatMap((p) => [p[1], p[2], p[3]]).filter(Number.isFinite);
  const x0 = Math.min(...xs), x1 = Math.max(...xs); let y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys); if (y1 - y0 < 1) { y1 += 0.5; y0 -= 0.5; }
  const sx = (x: number) => L + ((x - x0) / Math.max(x1 - x0, 1)) * (W - L - R);
  const sy = (y: number) => H - B - ((y - y0) / (y1 - y0)) * (H - T - B);
  const line = (k: 1 | 2 | 3) => points.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[k]).toFixed(1)}`).join(" ");
  const d = (s: number) => new Date(s * 1000).toISOString().slice(5, 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="equity curve">
      {[y0, (y0 + y1) / 2, y1, 0].map((y, i) => <g key={i}><line x1={L} x2={W - R} y1={sy(y)} y2={sy(y)} stroke={y === 0 ? "#475569" : "#243040"} strokeDasharray={y === 0 ? "4 3" : undefined} /><text x={L - 6} y={sy(y) + 4} fill="#8b98a8" fontSize="10" textAnchor="end">{y.toFixed(0)}%</text></g>)}
      {marks.map((m, i) => <g key={i}><line x1={sx(m.t)} x2={sx(m.t)} y1={T} y2={H - B} stroke="#334155" strokeDasharray="2 3" /><text x={sx(m.t) + 3} y={T + 10} fill="#64748b" fontSize="9">{m.label}</text></g>)}
      <polyline fill="none" stroke="#64748b" strokeWidth="1.5" points={line(3)} />
      <polyline fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="5 3" points={line(2)} />
      <polyline fill="none" stroke="#2dd4bf" strokeWidth="2.2" points={line(1)} />
      <text x={L} y={H - 6} fill="#8b98a8" fontSize="10">{d(x0)}</text><text x={W - R} y={H - 6} fill="#8b98a8" fontSize="10" textAnchor="end">{d(x1)} (UTC)</text>
    </svg>
  );
}
export const EquityLegend = () => (
  <div className="row tiny muted"><span><b style={{ color: "#2dd4bf" }}>━</b> net (after fees, impact, network)</span><span><b style={{ color: "#fbbf24" }}>╍</b> gross (before costs)</span><span><b style={{ color: "#64748b" }}>━</b> buy &amp; hold</span></div>
);
export function Bars({ rows, fmt = (v: number) => v.toFixed(1) + "%" }: { rows: { label: string; value: number }[]; fmt?: (v: number) => string }) {
  const m = Math.max(1e-9, ...rows.map((r) => Math.abs(r.value)));
  return <div>{rows.map((r) => <div key={r.label} className="row small" style={{ flexWrap: "nowrap", margin: "3px 0" }}><div style={{ width: 210, flexShrink: 0 }} className="muted">{r.label}</div><div style={{ flex: 1, position: "relative", height: 12, background: "#18202b", borderRadius: 4 }}><div style={{ position: "absolute", left: r.value >= 0 ? "50%" : `${50 - (Math.abs(r.value) / m) * 50}%`, width: `${(Math.abs(r.value) / m) * 50}%`, height: "100%", background: r.value >= 0 ? "#4ade80" : "#f87171", borderRadius: 4 }} /><div style={{ position: "absolute", left: "50%", top: -2, bottom: -2, width: 1, background: "#475569" }} /></div><div style={{ width: 80, textAlign: "right" }} className={r.value >= 0 ? "up" : "down"}>{fmt(r.value)}</div></div>)}</div>;
}
