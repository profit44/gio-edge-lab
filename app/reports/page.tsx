import Link from "next/link";
import { getReportIndex } from "@/lib/data";

export const revalidate = 300;
export default async function Reports() {
  const idx = await getReportIndex();
  return (
    <div>
      <h1>Evidence reports</h1>
      <p className="lead">Each pipeline run publishes a report with exact numbers (study verdicts, survivorship test, paper-trading ledger, registry hash). Its SHA-256 is written to Solana devnet with the Memo program; anyone can recompute it.</p>
      <div className="card tablewrap"><table><thead><tr><th>Report</th><th>Time (UTC)</th><th>SHA-256</th><th>Devnet</th></tr></thead><tbody>
        {(idx ?? []).map((r) => <tr key={r.id}><td><Link href={`/reports/${r.id}`}>{r.id}</Link></td><td className="tiny">{r.t.slice(0, 16).replace("T", " ")}</td><td className="mono tiny">{r.hash.slice(0, 16)}…</td><td>{r.anchor ? <a href={`https://explorer.solana.com/tx/${r.anchor.signature}?cluster=devnet`} target="_blank" rel="noreferrer">tx {r.anchor.signature.slice(0, 8)}…</a> : <span className="muted tiny">pending</span>}</td></tr>)}
      </tbody></table></div>
    </div>
  );
}
