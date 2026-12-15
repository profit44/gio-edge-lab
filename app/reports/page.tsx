import Link from "next/link";
import { getReportIndex, getRuns } from "@/lib/data";

export const revalidate = 300;
export default async function Reports() {
  const [idx, runs] = await Promise.all([getReportIndex(), getRuns()]);
  const recent = runs ? [...runs].reverse() : [];
  const since = runs ? runs.filter((r) => r.at >= "2026-12-15T07:00:00Z") : [];
  const gaps = since.slice(1).map((r, i) => (Date.parse(r.at) - Date.parse(since[i].at)) / 60000);
  const medianGap = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
  return (
    <div>
      <h1>Evidence reports</h1>
      <p className="lead">Each pipeline run publishes a report with exact numbers (study verdicts, survivorship test, paper-trading ledger, registry hash). Its SHA-256 is written to Solana devnet with the Memo program; anyone can recompute it.</p>
      <div className="card tablewrap"><table><thead><tr><th>Report</th><th>Time (UTC)</th><th>SHA-256</th><th>Devnet</th></tr></thead><tbody>
        {(idx ?? []).map((r) => <tr key={r.id}><td><Link href={`/reports/${r.id}`}>{r.id}</Link></td><td className="tiny">{r.t.slice(0, 16).replace("T", " ")}</td><td className="mono tiny">{r.hash.slice(0, 16)}…</td><td>{r.anchor ? <a href={`https://explorer.solana.com/tx/${r.anchor.signature}?cluster=devnet`} target="_blank" rel="noreferrer">tx {r.anchor.signature.slice(0, 8)}…</a> : <span className="muted tiny">pending</span>}</td></tr>)}
      </tbody></table></div>
      {runs && runs.length > 0 && <>
        <h2>Pipeline runs ({runs.length})</h2>
        <p className="tiny muted">Every collection run is logged on the data branch (<a href="https://github.com/profit44/gio-edge-lab/blob/data/state/runs.json" target="_blank" rel="noreferrer">state/runs.json</a>) with its CoinGecko call count. The workflow is scheduled hourly, but until 15 Dec 2026 GitHub Actions started it only about once a day on this repository. Since 15 Dec 2026 07:25 UTC it is also started every hour by workflow_dispatch (an external hourly trigger plus extra schedule slots), so new runs and reports should appear about once an hour.{since.length > 1 && medianGap != null && <> Runs since then: <b>{since.length}</b>, median gap <b>{Math.round(medianGap)} min</b>.</>}</p>
        <div className="card tablewrap" style={{ maxHeight: 360, overflowY: "auto" }}><table><thead><tr><th>Run (UTC)</th><th>Mode</th><th className="num">CoinGecko calls</th><th className="num">Failed</th></tr></thead><tbody>
          {recent.map((r) => <tr key={r.at}><td className="tiny mono">{r.at.slice(0, 16).replace("T", " ")}</td><td className="tiny">{r.mode}</td><td className="num">{r.calls}</td><td className="num">{r.failed}</td></tr>)}
        </tbody></table></div>
      </>}
    </div>
  );
}
