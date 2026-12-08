import "server-only";
import { getReport, getReportIndex } from "./data";
import { reportHash, memoText } from "./report";
import { rpc, DEVNET_RPC } from "./solana/rpc";

export interface VerifyResult { id: string; recomputedHash: string | null; indexedHash: string | null; signature: string | null; memoOnChain: string | null; expectedMemo: string | null; slot: number | null; blockTime: number | null; verified: boolean; note: string }

export async function verifyReport(id: string): Promise<VerifyResult> {
  const [rep, idx] = await Promise.all([getReport(id), getReportIndex()]);
  const row = idx?.find((r) => r.id === id) ?? null;
  const base: VerifyResult = { id, recomputedHash: null, indexedHash: row?.hash ?? null, signature: row?.anchor?.signature ?? null, memoOnChain: null, expectedMemo: null, slot: null, blockTime: null, verified: false, note: "" };
  if (!rep) return { ...base, note: "Report not found in the data log." };
  base.recomputedHash = reportHash(rep);
  base.expectedMemo = memoText(id, base.recomputedHash);
  if (!row?.anchor) return { ...base, note: "Report exists but has not been anchored on devnet yet." };
  const tx: any = await rpc("getTransaction", [row.anchor.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }], DEVNET_RPC).catch(() => null);
  if (!tx) return { ...base, note: "Devnet transaction not retrievable right now (RPC unavailable or pruned)." };
  const log: string | undefined = (tx.meta?.logMessages ?? []).find((l: string) => l.includes("gio-edge-lab:v1:"));
  const m = log?.match(/gio-edge-lab:v1:[\w-]+:[0-9a-f]{64}/);
  base.memoOnChain = m?.[0] ?? null; base.slot = tx.slot ?? null; base.blockTime = tx.blockTime ?? null;
  base.verified = base.memoOnChain === base.expectedMemo;
  base.note = base.verified ? "Recomputed SHA-256 of the report matches the memo written on Solana devnet." : "Mismatch: the report content differs from what was anchored.";
  return base;
}
