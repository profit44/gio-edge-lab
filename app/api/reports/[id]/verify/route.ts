import { NextResponse } from "next/server";
import { verifyReport } from "@/lib/verify";

export const revalidate = 0;
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^el-\d{12}$/.test(id)) return NextResponse.json({ error: "invalid report id" }, { status: 400 });
  try { return NextResponse.json(await verifyReport(id), { headers: { "cache-control": "s-maxage=300" } }); }
  catch { return NextResponse.json({ error: "verification failed" }, { status: 502 }); }
}
