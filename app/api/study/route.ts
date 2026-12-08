import { NextResponse } from "next/server";
import { getSummary } from "@/lib/data";
export const revalidate = 300;
export async function GET() { const s = await getSummary(); return s ? NextResponse.json(s) : NextResponse.json({ error: "study data unavailable" }, { status: 503 }); }
