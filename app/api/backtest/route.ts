import { NextResponse } from "next/server";
import { getSeries, getSol } from "@/lib/data";
import { isSolanaAddress } from "@/lib/cg/client";
import { analyze } from "@/lib/engine/analyze";
import { STRATEGIES, type StrategyId } from "@/lib/engine/strategies";
import { fromTuples } from "@/lib/engine/ohlcv";

export const revalidate = 300;
/** Programmatic walk-forward + autopsy on a stored pool: /api/backtest?pool=<address>&strategy=momentum&size=1000&fee=0.25 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const pool = u.searchParams.get("pool") ?? ""; const strategy = (u.searchParams.get("strategy") ?? "momentum") as StrategyId;
  const size = Math.min(Math.max(Number(u.searchParams.get("size") ?? 1000), 10), 1_000_000);
  const fee = u.searchParams.get("fee");
  if (!isSolanaAddress(pool)) return NextResponse.json({ error: "invalid pool address" }, { status: 400 });
  if (!(strategy in STRATEGIES)) return NextResponse.json({ error: "strategy must be momentum, breakout or meanrev" }, { status: 400 });
  const [s, sol] = await Promise.all([getSeries(pool), getSol()]);
  if (!s) return NextResponse.json({ error: "pool not in the stored universe" }, { status: 404 });
  const r = analyze({ bars: fromTuples(s.bars), pool: s.pool, timeframe: s.timeframe, quality: s.quality, strategy, sizeUsd: size, sol: sol?.prices ?? null, costs: fee != null && Number.isFinite(Number(fee)) ? { feePct: Math.min(Math.max(Number(fee), 0), 5), networkFeeUsd: 0.01, sqrtK: 1, maxImpact: 0.95 } : undefined });
  return NextResponse.json({ ...r, fullGrid: undefined, trades: r.trades.slice(-50) });
}
