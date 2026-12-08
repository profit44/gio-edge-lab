import { NextResponse } from "next/server";
import { getSeries } from "@/lib/data";
import { isSolanaAddress } from "@/lib/cg/client";

export const revalidate = 300;
/** Stored OHLCV for a pool in the study universe (collected from CoinGecko by the pipeline). */
export async function GET(_req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return NextResponse.json({ error: "invalid Solana address" }, { status: 400 });
  const s = await getSeries(address);
  return s ? NextResponse.json(s) : NextResponse.json({ error: "pool not in the stored universe" }, { status: 404 });
}
