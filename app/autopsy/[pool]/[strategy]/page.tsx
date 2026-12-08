import Link from "next/link";
import { notFound } from "next/navigation";
import { getCombos } from "@/lib/data";
import { ComboView } from "@/components/ComboView";

export const revalidate = 300;
export default async function AutopsyPage({ params }: { params: Promise<{ pool: string; strategy: string }> }) {
  const { pool, strategy } = await params;
  const f = await getCombos(pool);
  const c = f?.combos.find((x) => x.strategy === strategy);
  if (!f || !c) notFound();
  return (
    <div>
      <div className="small"><Link href="/autopsy">← All autopsies</Link> · other strategies on this pool: {f.combos.filter((x) => x.strategy !== strategy).map((x) => <Link key={x.strategy} href={`/autopsy/${pool}/${x.strategy}`} style={{ marginRight: 8 }}>{x.strategy}</Link>)} · <Link href={`/lab?pool=${pool}&strategy=${strategy}`}>Re-run in the Lab</Link></div>
      <h1>Strategy Autopsy</h1>
      <div className="tiny muted mono">pool {pool} · {f.pool.dex} · liquidity at collection ${Math.round(f.pool.reserveUsd ?? 0).toLocaleString("en-US")}{f.pool.onchain ? <> · Solana mainnet: {f.pool.onchain.exists ? <>account owned by <b>{f.pool.onchain.program ?? f.pool.onchain.owner}</b> (slot {f.pool.onchain.slot})</> : "account not found"}</> : null}</div>
      <ComboView c={c} />
    </div>
  );
}
