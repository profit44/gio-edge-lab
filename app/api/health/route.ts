import { NextResponse } from "next/server";
import { getSummary, getPaperState, getReportIndex } from "@/lib/data";
import { cg } from "@/lib/cg/client";

export const dynamic = "force-dynamic";
export async function GET() {
  const [s, p, idx] = await Promise.all([getSummary(), getPaperState(), getReportIndex()]);
  const coingeckoReachable = process.env.COINGECKO_API_KEY ? await cg("/ping", { ttlSeconds: 600, retries: 0 }).then(() => true).catch(() => false) : false;
  return NextResponse.json({ ok: !!s, dataBranchReachable: !!s, studyComputedAt: s?.computedAt ?? null, paperUpdatedAt: p?.updatedAt ?? null, reports: idx?.length ?? 0, coingeckoKeyConfigured: Boolean(process.env.COINGECKO_API_KEY), coingeckoReachable, liveCustomPoolsAvailable: coingeckoReachable });
}
