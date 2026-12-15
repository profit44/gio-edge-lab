import { getRegistry, getPaperState, getLedger, getReportIndex } from "@/lib/data";
import { Pct, utc } from "@/components/Bits";
import { paramKey } from "@/lib/engine/strategies";

export const revalidate = 300;
export default async function Paper() {
  const [reg, st, led, idx] = await Promise.all([getRegistry(), getPaperState(), getLedger(), getReportIndex()]);
  if (!reg || !st) return <div className="notice">Paper-trading data not reachable right now.</div>;
  const first = idx ? [...idx].reverse().find((r) => r.anchor) : null;
  const byId = new Map(st.books.map((b) => [b.id, b] as const));
  return (
    <div>
      <h1>Live paper trading, pre-registered</h1>
      <p className="lead">{reg.books.length} books (6 pools × 3 strategies) trade forward on hourly CoinGecko bars with parameters frozen on {reg.createdAt.slice(0, 16).replace("T", " ")} UTC. Decisions use only bars that opened at or after {utc(reg.startT)}; fills at the next bar's open with the same cost model as the backtests. The registry's SHA-256 was written to Solana devnet in the first evidence report, so the parameters cannot be changed after the fact.</p>
      <div className="grid g4">
        <div className="card"><div className="label">Closed trades</div><div className="stat">{st.totals.trades}</div></div>
        <div className="card"><div className="label">Realised P&amp;L</div><div className="stat">${st.totals.realizedUsd.toFixed(2)}</div><div className="tiny muted">sum over books, $1,000 per position</div></div>
        <div className="card"><div className="label">Open positions · unrealised</div><div className="stat">{st.totals.open} · ${st.totals.unrealizedUsd.toFixed(2)}</div></div>
        <div className="card"><div className="label">Hourly bars since start</div><div className="stat">{st.totals.barsSinceStart}</div><div className="tiny muted">updated {st.updatedAt.slice(0, 16).replace("T", " ")} UTC</div></div>
      </div>
      {st.totals.barsSinceStart < 24 && <div className="notice" style={{ marginTop: 12 }}>Paper trading started recently. Results over a few hours or days are noise; they are shown because hiding them would be worse.</div>}
      <div className="card" style={{ marginTop: 12 }}><div className="small">Registry SHA-256: <span className="mono">{st.registryHash}</span>{first?.anchor && <> · anchored in report <a href={`/reports/${first.id}`}>{first.id}</a> (<a href={`https://explorer.solana.com/tx/${first.anchor.signature}?cluster=devnet`} target="_blank" rel="noreferrer">devnet tx</a>)</>}</div></div>
      <h2>Books</h2>
      <div className="card tablewrap"><table><thead><tr><th>Book</th><th>Frozen params</th><th>Verdict at registration</th><th className="num">Trades</th><th className="num">Realised $</th><th>Open position</th><th className="num">Unrealised $</th></tr></thead><tbody>
        {reg.books.map((b) => { const s = byId.get(b.id); return <tr key={b.id}><td>{b.poolName} · {b.strategy}</td><td className="mono tiny">{paramKey(b.params)}</td><td className="tiny">{b.verdictAtRegistration}</td><td className="num">{s?.trades ?? 0}</td><td className="num"><Pct v={s?.realizedUsd ?? 0} d={2} /></td><td className="tiny">{s?.open ? `since ${utc(s.open.entryT)} @ ${s.open.entryFill.toPrecision(5)}` : "flat"}</td><td className="num">{(s?.unrealizedUsd ?? 0).toFixed(2)}</td></tr>; })}
      </tbody></table></div>
      <h2>Append-only ledger ({led?.length ?? 0} events)</h2>
      <p className="tiny muted">&quot;Bar&quot; is the hourly candle the fill belongs to. &quot;Recorded at&quot; is when a pipeline run first wrote the fill. The workflow is scheduled hourly, but until 15 Dec 2026 GitHub Actions started it only about once a day on this repository, so earlier fills could be recorded many hours after their bar. Since 15 Dec 2026 07:25 UTC the workflow is also started every hour by workflow_dispatch (see the run log on the <a href="/reports">Reports</a> page). Each run replays every closed bar since the start, so no fill is skipped; the delay only affects when it is written down.</p>
      <div className="card tablewrap" style={{ maxHeight: 420, overflowY: "auto" }}>{led && led.length ? <table><thead><tr><th>Recorded at</th><th>Book</th><th>Event</th><th>Bar (UTC)</th><th className="num">Fill</th><th className="num">P&amp;L $</th><th>Note</th></tr></thead><tbody>
        {[...led].reverse().map((e, i) => <tr key={i}><td className="tiny mono">{e.recordedAt.slice(0, 16).replace("T", " ")}</td><td>{e.book}</td><td>{e.type}</td><td className="tiny">{utc(e.barT)}</td><td className="num">{e.price.toPrecision(6)}</td><td className="num">{e.pnlUsd != null ? e.pnlUsd.toFixed(2) : ""}</td><td className="tiny">{e.note ?? ""}</td></tr>)}
      </tbody></table> : <div className="muted small">No fills yet. Each rule waits for its own signal; flat is a valid state.</div>}</div>
    </div>
  );
}
