import Link from "next/link";
import { getSummary } from "@/lib/data";
import { VerdictBadge, Pct, num, CAUSE_LABEL } from "@/components/Bits";

export const revalidate = 300;
export default async function Autopsies() {
  const s = await getSummary();
  if (!s) return <div className="notice">Study data not reachable right now.</div>;
  const order: Record<string, number> = { "SURVIVES (PROVISIONAL)": 0, "FRAGILE EDGE": 1, "NO EDGE": 2, "INSUFFICIENT EVIDENCE": 3 };
  const rows = [...s.rows].sort((a, b) => order[a.verdict] - order[b.verdict] || (b.oosNetPct ?? -1e9) - (a.oosNetPct ?? -1e9));
  return (
    <div>
      <h1>Strategy Autopsies</h1>
      <p className="lead">Every established pool × strategy, tested walk-forward with costs. Each row links to its full autopsy: the findings, the numbers that triggered them, folds, capacity, regimes, the parameter surface and every out-of-sample trade.</p>
      <div className="card tablewrap"><table><thead><tr><th>Pool</th><th>Strategy</th><th>Verdict</th><th>Primary cause</th><th className="num">Naive best</th><th className="num">OOS gross</th><th className="num">OOS net</th><th className="num">Trades</th><th className="num">Sharpe</th><th className="num">Max DD</th><th className="num">Buy&amp;hold</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.pool + r.strategy}><td><Link href={`/autopsy/${r.pool}/${r.strategy}`}>{r.name}</Link> <span className="tiny muted">{r.dex}</span></td><td>{r.strategy}</td><td><VerdictBadge v={r.verdict} /></td><td className="small">{CAUSE_LABEL[r.cause] ?? r.cause}</td><td className="num"><Pct v={r.fullBestPct} /></td><td className="num"><Pct v={r.oosGrossPct} /></td><td className="num"><Pct v={r.oosNetPct} /></td><td className="num">{r.oosTrades}</td><td className="num">{num(r.oosSharpe)}</td><td className="num">{num(r.maxDdPct, 1)}%</td><td className="num"><Pct v={r.buyHoldPct} /></td></tr>)}
      </tbody></table></div>
      <p className="tiny muted">Per $1,000 position, fixed notional, out-of-sample windows only (except "Naive best", which is the full-history optimum an ordinary backtester would report). Computed {s.computedAt.slice(0, 16).replace("T", " ")} UTC.</p>
    </div>
  );
}
