import Link from "next/link";
import { getSummary, getSurvivorship, getPaperState, getReportIndex } from "@/lib/data";
import { VerdictBadge, Pct, num, CAUSE_LABEL } from "@/components/Bits";
import { Bars } from "@/components/Charts";

export const revalidate = 300;
export default async function Home() {
  const [s, sv, paper, idx] = await Promise.all([getSummary(), getSurvivorship(), getPaperState(), getReportIndex()]);
  if (!s) return <div className="notice">Study data is not reachable right now (data branch on GitHub). Try again in a minute.</div>;
  const nv = s.naiveVsWalkForward;
  const mom = sv?.results.find((r) => r.launch.strategy === "momentum");
  const best = [...s.rows].filter((r) => r.oosNetPct != null && r.oosTrades > 0).sort((a, b) => (b.oosNetPct ?? 0) - (a.oosNetPct ?? 0)).slice(0, 6);
  const lies = [...s.rows].filter((r) => r.fullBestPct != null && r.oosNetPct != null).sort((a, b) => (b.fullBestPct! - b.oosNetPct!) - (a.fullBestPct! - a.oosNetPct!)).slice(0, 6);
  return (
    <div>
      <div className="label">Trading &amp; financial markets · Solana · CoinGecko onchain OHLCV</div>
      <h1 className="hero">Most strategies die out of sample.<br /><span style={{ color: "var(--teal)" }}>Edge Lab shows which ones, and why.</span></h1>
      <p className="lead">A strategy validation engine for Solana pools. Every rule is tested walk-forward (parameters chosen only on past data), pays modelled AMM price impact and fees, runs on a launch cohort that keeps the dead pools, and gets a <b>Strategy Autopsy</b>: overfitting, regime dependence, costs eating the edge, too few trades, fragile parameters. Bad results are shown as they are.</p>
      <div className="row" style={{ margin: "14px 0 6px" }}><Link className="btn" href="/lab">Open the Lab</Link><Link className="btn ghost" href="/autopsy">Read the autopsies</Link><Link className="btn ghost" href="/paper">Live paper trading</Link></div>
      <div className="grid g4" style={{ marginTop: 18 }}>
        <div className="card hl"><div className="label">Naive backtest says profitable</div><div className="big">{nv.naiveProfitable}<span className="muted" style={{ fontSize: 18 }}>/{nv.combos}</span></div><div className="small muted">best of 12–18 parameter sets, chosen on the full history</div></div>
        <div className="card hl"><div className="label">Walk-forward, after costs</div><div className="big" style={{ color: "var(--red)" }}>{nv.wfProfitable}<span className="muted" style={{ fontSize: 18 }}>/{nv.combos}</span></div><div className="small muted">same rules, parameters picked only on the past</div></div>
        <div className="card"><div className="label">Average result per $1,000</div><div className="stat"><Pct v={nv.meanFullSampleBestPct} /> → <Pct v={nv.meanWalkForwardPct} /></div><div className="small muted">naive → walk-forward net (median <Pct v={nv.medianFullSampleBestPct} /> → <Pct v={nv.medianWalkForwardPct} />)</div></div>
        <div className="card"><div className="label">Profitable before vs after costs</div><div className="stat">{s.grossVsNet.grossProfitable} → {s.grossVsNet.netProfitable}</div><div className="small muted">out-of-sample, fees + impact + network</div></div>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><h3>Verdicts ({s.combos} pool × strategy tests)</h3>{s.verdicts.map((v) => <div key={v.verdict} className="row spread small" style={{ margin: "6px 0" }}><VerdictBadge v={v.verdict} /><b>{v.n}</b></div>)}</div>
        <div className="card"><h3>Why they failed (primary cause)</h3><Bars fmt={(v) => String(v)} rows={s.causes.filter((c) => c.cause !== "none").map((c) => ({ label: CAUSE_LABEL[c.cause] ?? c.cause, value: c.n }))} /></div>
      </div>
      {mom && <div className="card" style={{ marginTop: 14 }}><h3>Survivorship check: {sv!.launchCohort.size} PumpSwap launches, {sv!.launchCohort.dead} dead a week later</h3>
        <div className="small">Momentum with fixed default parameters, $100 per trade. {mom.launch.subsets.map((x) => <div key={x.label}>{x.label}: <b>{x.trades}</b> trades, net <Pct v={x.netPerTradePct} /> per trade (gross <Pct v={x.grossPerTradePct} />)</div>)}</div>
        <div className="tiny muted" style={{ marginTop: 6 }}>Median pool life: {num(sv!.launchCohort.lifeHoursMedian, 1)} hours of trading. <Link href="/survivorship">Full survivorship study →</Link></div></div>}
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card tablewrap"><h3>Where the naive backtest lied most</h3><table><thead><tr><th>Pool · strategy</th><th className="num">Naive</th><th className="num">Walk-forward</th></tr></thead><tbody>{lies.map((r) => <tr key={r.pool + r.strategy}><td><Link href={`/autopsy/${r.pool}/${r.strategy}`}>{r.name} · {r.strategy}</Link></td><td className="num"><Pct v={r.fullBestPct} /></td><td className="num"><Pct v={r.oosNetPct} /></td></tr>)}</tbody></table></div>
        <div className="card tablewrap"><h3>Best out-of-sample results (still read the autopsy)</h3><table><thead><tr><th>Pool · strategy</th><th>Verdict</th><th className="num">OOS net</th><th className="num">Trades</th></tr></thead><tbody>{best.map((r) => <tr key={r.pool + r.strategy}><td><Link href={`/autopsy/${r.pool}/${r.strategy}`}>{r.name} · {r.strategy}</Link></td><td><VerdictBadge v={r.verdict} /></td><td className="num"><Pct v={r.oosNetPct} /></td><td className="num">{r.oosTrades}</td></tr>)}</tbody></table></div>
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card"><div className="label">Data</div><div className="small">{s.universe.established} established pools (≈3,000 hourly bars each) + {s.universe.launch} launch pools (5-minute bars), CoinGecko onchain OHLCV. Study computed {s.computedAt.slice(0, 16).replace("T", " ")} UTC in {num(s.runtimeMs / 1000, 1)} s.</div></div>
        <div className="card"><div className="label">Paper trading (frozen parameters)</div><div className="small">{paper ? <>{paper.totals.trades} closed trades · realised ${paper.totals.realizedUsd.toFixed(2)} · unrealised ${paper.totals.unrealizedUsd.toFixed(2)} · {paper.totals.open} open · {paper.totals.barsSinceStart} hourly bars since start</> : "n/a"} <Link href="/paper">Ledger →</Link></div></div>
        <div className="card"><div className="label">Evidence reports</div><div className="small">{idx?.length ?? 0} reports, {idx?.filter((r) => r.anchor).length ?? 0} anchored on Solana devnet. <Link href="/reports">Verify →</Link></div></div>
      </div>
    </div>
  );
}
