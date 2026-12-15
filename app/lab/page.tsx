import { getUniverse, getSol } from "@/lib/data";
import { LabClient } from "@/components/LabClient";

export const revalidate = 300;
export default async function Lab({ searchParams }: { searchParams: Promise<{ pool?: string; strategy?: string }> }) {
  const [u, sol, sp] = await Promise.all([getUniverse(), getSol(), searchParams]);
  const pools = [
    ...(u?.established.pools ?? []).map((p) => ({ address: p.address, label: `${p.name} · ${p.dex} (established${p.status !== "alive" ? `, ${p.status}` : ""}, 1h)` })),
    ...(u?.launchCohort.pools ?? []).filter((p) => p.status !== "dead" || (p.volume24hUsd ?? 0) > 0).map((p) => ({ address: p.address, label: `${p.name} · launch cohort (${p.status}, 5m)` })),
  ];
  return (
    <div>
      <h1>Lab</h1>
      <p className="lead">Pick a pool and a rule. The engine runs in your browser on CoinGecko OHLCV: walk-forward over 4 folds, every fill at the next bar's open with fees and modelled price impact, then the Strategy Autopsy. Change size or fees and watch the edge move.</p>
      <LabClient key={`${sp.pool ?? ""}|${sp.strategy ?? ""}`} pools={pools} sol={sol?.prices ?? null} initialPool={sp.pool} initialStrategy={sp.strategy} />
    </div>
  );
}
