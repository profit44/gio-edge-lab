import { notFound } from "next/navigation";
import { getReport, getReportIndex } from "@/lib/data";
import { VerifyButton } from "@/components/VerifyButton";

export const revalidate = 3600;
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, idx] = await Promise.all([getReport(id), getReportIndex()]);
  if (!r) notFound();
  const row = idx?.find((x) => x.id === id);
  return (
    <div>
      <h1>{r.title}</h1>
      <div className="tiny muted">method {r.methodVersion} · SHA-256 <span className="mono">{row?.hash}</span></div>
      {r.claims.map((c) => <div key={c.id} className="card" style={{ marginTop: 12 }}><div className="label">{c.kind}</div><div>{c.text}</div><details><summary>Evidence (exact values used)</summary><pre>{JSON.stringify(c.evidence, null, 2)}</pre></details></div>)}
      <div className="card" style={{ marginTop: 12 }}><h3>Sources</h3><ul className="small mono">{r.sources.map((s, i) => <li key={i}>{s.endpoint} · {s.fetchedAt}</li>)}</ul><div className="tiny muted">{r.disclaimer}</div></div>
      <div className="card" style={{ marginTop: 12 }}>{row?.anchor ? <><div className="small">Anchored on Solana devnet: <a href={`https://explorer.solana.com/tx/${row.anchor.signature}?cluster=devnet`} target="_blank" rel="noreferrer" className="mono">{row.anchor.signature}</a></div><div style={{ marginTop: 10 }}><VerifyButton id={id} /></div></> : <div className="muted small">Not anchored yet.</div>}</div>
    </div>
  );
}
