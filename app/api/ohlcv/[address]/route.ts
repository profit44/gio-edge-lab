import { NextResponse } from "next/server";
import { cg, isSolanaAddress, CoinGeckoError } from "@/lib/cg/client";
import { parseOhlcv } from "@/lib/engine/ohlcv";
import { toPoolMeta, liveCohort } from "@/lib/universe";
import { getUniverse } from "@/lib/data";
import { toTuples } from "@/lib/engine/ohlcv";

export const revalidate = 0;
/**
 * Live: any Solana pool address → pool metadata + up to 1,000 hourly bars from the CoinGecko onchain API (2 calls, cached 10 min).
 * The API key stays on the server. Without COINGECKO_API_KEY configured this returns 503 and the Lab falls back to stored pools.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return NextResponse.json({ error: "invalid Solana address" }, { status: 400 });
  if (!process.env.COINGECKO_API_KEY) return NextResponse.json({ error: "Live CoinGecko access is not configured on this deployment (COINGECKO_API_KEY missing). Pools from the stored universe still work." }, { status: 503 });
  try {
    const [poolJ, ohlcvJ] = await Promise.all([
      cg<any>(`/onchain/networks/solana/pools/${address}?include_composition=true`, { ttlSeconds: 600 }),
      cg<any>(`/onchain/networks/solana/pools/${address}/ohlcv/hour?aggregate=1&limit=1000&currency=usd`, { ttlSeconds: 600 }),
    ]);
    const uni = await getUniverse().catch(() => null);
    const meta = toPoolMeta(poolJ?.data, liveCohort(address, uni), new Date().toISOString());
    if (!meta) return NextResponse.json({ error: "Pool not found on CoinGecko" }, { status: 404 });
    const { bars, quality } = parseOhlcv(ohlcvJ, 3600);
    return NextResponse.json({ v: 1, pool: meta, timeframe: "hour", bars: toTuples(bars), fetchedAt: new Date().toISOString(), endpoint: "/onchain/networks/solana/pools/{address}/ohlcv/hour", quality }, { headers: { "cache-control": "s-maxage=600" } });
  } catch (e) {
    const st = e instanceof CoinGeckoError ? e.status : 502;
    return NextResponse.json({ error: st === 404 ? "Pool not found on CoinGecko" : "CoinGecko request failed" }, { status: st === 404 ? 404 : 502 });
  }
}
