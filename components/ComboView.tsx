import type { ComboResult } from "@/lib/engine/analyze";
import { STRATEGIES, paramKey } from "@/lib/engine/strategies";
import { COHORT_LABEL } from "@/lib/types";
import { EquityChart, EquityLegend, Bars } from "./Charts";
import { VerdictBadge, Pct, num, utc, CAUSE_LABEL } from "./Bits";

/** Full Strategy Autopsy view. Pure presentational: used by the server-rendered autopsy pages and by the client-side Lab. */
export function ComboView({ c }: { c: ComboResult }) {
  const m = c.oos; const s = STRATEGIES[c.strategy];
  return (
    <div>
      <div className="card hl">
        <div className="row spread"><div className="row"><VerdictBadge v={c.autopsy.verdict} /><span className="pill">{s.name}</span><span className="pill">{c.poolName}</span><span className="pill">{c.timeframe === "hour" ? "1h bars" : c.timeframe === "minute5" ? "5m bars" : "15m bars"}</span><span className="pill">{COHORT_LABEL[c.cohort] ?? c.cohort} · {c.status}</span></div>
          {c.autopsy.cause !== "none" && <span className="small muted">Primary cause: <b style={{ color: "#e6edf3" }}>{CAUSE_LABEL[c.autopsy.cause] ?? c.autopsy.cause}</b></span>}</div>
        <h2 style={{ marginTop: 10 }}>{c.autopsy.headline}</h2>
        <div className="tiny muted">{c.bars} bars, {utc(c.firstT)} to {utc(c.lastT)} · position ${c.sizeUsd.toLocaleString("en-US")} · pool fee {c.costs.feePct}% + network ${c.costs.networkFeeUsd} per swap + modelled price impact · {c.nTrials} parameter sets tried</div>
      </div>
      {m && <div className="grid g4" style={{ marginTop: 14 }}>
        <div className="card"><div className="label">Out-of-sample net</div><div className="stat"><Pct v={m.netReturnPct} /></div><div className="tiny muted">gross <Pct v={m.grossReturnPct} /> · buy&amp;hold <Pct v={m.buyHoldPct} /></div></div>
        <div className="card"><div className="label">Trades · win rate</div><div className="stat">{m.trades}</div><div className="tiny muted">win {num(m.winRatePct, 0)}% · PF {num(m.profitFactor)} · t {num(m.tStat)}</div></div>
        <div className="card"><div className="label">Sharpe · Sortino (ann.)</div><div className="stat">{num(m.sharpe)}</div><div className="tiny muted">Sortino {num(m.sortino)} · exposure {num(m.exposurePct, 0)}%</div></div>
        <div className="card"><div className="label">Max drawdown · costs</div><div className="stat down">{num(m.maxDrawdownPct, 1)}%</div><div className="tiny muted">costs ${num(m.costUsd)} · avg trade <Pct v={m.avgTradePct} d={2} /></div></div>
      </div>}
      <h2>Autopsy findings</h2>
      {c.autopsy.findings.map((f) => <div key={f.id} className={`finding sev-${f.severity}`}><div className="row spread"><b>{f.title}</b><span className="tiny muted">{f.severity}</span></div><div className="small">{f.detail}</div></div>)}
      {c.ok && <>
        <h2>Walk-forward equity (out-of-sample windows only)</h2>
        <div className="card"><EquityChart points={c.equity} marks={c.folds.map((f) => ({ t: f.oosFrom, label: `fold ${f.k + 1}` }))} /><EquityLegend /></div>
        <div className="grid g2" style={{ marginTop: 14 }}>
          <div className="card"><h3>Folds: chosen on the past, traded on the unseen next window</h3><div className="tablewrap"><table><thead><tr><th>#</th><th>In-sample</th><th>Out-of-sample</th><th>Params chosen</th><th className="num">IS net</th><th className="num">OOS net</th><th className="num">OOS trades</th></tr></thead><tbody>
            {c.folds.map((f) => <tr key={f.k}><td>{f.k + 1}</td><td className="tiny">{utc(f.isFrom).slice(5, 10)}→{utc(f.isTo).slice(5, 10)}</td><td className="tiny">{utc(f.oosFrom).slice(5, 10)}→{utc(f.oosTo).slice(5, 10)}</td><td className="mono tiny">{paramKey(f.params)}</td><td className="num"><Pct v={f.isNet} /></td><td className="num"><Pct v={f.oosNet} /></td><td className="num">{f.oosTrades}</td></tr>)}
          </tbody></table></div>
          <div className="tiny muted" style={{ marginTop: 6 }}>Naive full-history optimum: {c.fullBest ? <><span className="mono">{paramKey(c.fullBest.params)}</span> → <Pct v={c.fullBest.netReturnPct} /> ({c.fullBest.trades} trades). That is the number an ordinary backtester shows.</> : "n/a"} Walk-forward efficiency {num(c.wfe)}.</div></div>
          <div className="card"><h3>Capacity: same trades, bigger positions</h3><Bars rows={c.capacity.map((r) => ({ label: `$${r.sizeUsd.toLocaleString("en-US")} per trade`, value: r.netReturnPct }))} />
            <h3 style={{ marginTop: 14 }}>P&amp;L by regime at entry</h3>
            <Bars fmt={(v) => "$" + v.toFixed(0)} rows={[...c.trendTable.map((r) => ({ label: `${r.regime} (${r.trades})`, value: r.netPnlUsd })), ...c.solTable.map((r) => ({ label: `${r.regime} (${r.trades})`, value: r.netPnlUsd }))]} /></div>
        </div>
        <h2>Parameter surface (whole history, every setting tried)</h2>
        <div className="card tablewrap"><table className="heat"><thead><tr>{Object.keys(s.grid).map((k) => <th key={k}>{k}</th>)}<th>trades</th><th>net</th><th>Sharpe</th></tr></thead><tbody>
          {c.fullGrid.map((g) => { const best = c.fullBest && paramKey(c.fullBest.params) === paramKey(g.params); const a = Math.min(1, Math.abs(g.netReturnPct) / 50); return <tr key={paramKey(g.params)} style={{ background: g.netReturnPct >= 0 ? `rgba(74,222,128,${0.08 + a * 0.3})` : `rgba(248,113,113,${0.08 + a * 0.3})`, outline: best ? "1px solid #2dd4bf" : undefined }}>{Object.keys(s.grid).map((k) => <td key={k}>{g.params[k]}</td>)}<td>{g.trades}</td><td><Pct v={g.netReturnPct} /></td><td>{num(g.sharpe)}</td></tr>; })}
        </tbody></table><div className="tiny muted">Outlined: the naive optimum. An isolated green row among red neighbours is parameter fragility.</div></div>
        <h2>Out-of-sample trades ({c.trades.length}{m && m.trades > c.trades.length ? ` of ${m.trades}, latest shown` : ""})</h2>
        <div className="card tablewrap" style={{ maxHeight: 360, overflowY: "auto" }}><table><thead><tr><th>Entry (next-bar open)</th><th>Exit</th><th className="num">Entry fill</th><th className="num">Exit fill</th><th className="num">Gross</th><th className="num">Net</th><th className="num">Cost $</th><th>Exit</th><th>Regime</th></tr></thead><tbody>
          {[...c.trades].reverse().map((t, i) => <tr key={i}><td className="tiny">{utc(t.e)}</td><td className="tiny">{utc(t.x)}</td><td className="num">{t.ep.toPrecision(5)}</td><td className="num">{t.xp.toPrecision(5)}</td><td className="num"><Pct v={t.g} d={2} /></td><td className="num"><Pct v={t.r} d={2} /></td><td className="num">{t.c.toFixed(2)}</td><td className="tiny">{t.why}</td><td className="tiny">{t.reg?.replace("|", " · ")}</td></tr>)}
        </tbody></table></div>
      </>}
    </div>
  );
}
