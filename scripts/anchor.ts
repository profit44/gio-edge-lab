/**
 * Anchor the newest report's SHA-256 on Solana DEVNET with the SPL Memo program.
 * Refuses to run against any non-devnet RPC. Needs DEVNET_SECRET_KEY (JSON array of a throwaway devnet keypair).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { reportHash, memoText } from "../lib/report";

const args = process.argv.slice(2);
const STORE = args.includes("--store") ? args[args.indexOf("--store") + 1] : "./store";
const RPC = process.env.SOLANA_DEVNET_RPC_URL ?? "https://api.devnet.solana.com";
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

async function main() {
  if (!/devnet/i.test(RPC)) throw new Error("Refusing: anchor only runs on devnet");
  const secret = process.env.DEVNET_SECRET_KEY;
  if (!secret) { console.log("[anchor] DEVNET_SECRET_KEY not set; skipping"); return; }
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  const conn = new Connection(RPC, "confirmed");
  const idxPath = join(STORE, "reports/index.json");
  const index: any[] = JSON.parse(readFileSync(idxPath, "utf8"));
  const target = index.find((r) => !r.anchor);
  if (!target) { console.log("[anchor] nothing to anchor"); return; }
  const report = JSON.parse(readFileSync(join(STORE, `reports/${target.id}.json`), "utf8"));
  const hash = reportHash(report);
  if (hash !== target.hash) throw new Error("hash mismatch between index and report file");
  const bal = await conn.getBalance(kp.publicKey);
  if (bal < 0.002 * LAMPORTS_PER_SOL) {
    try { const sig = await conn.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL); await conn.confirmTransaction(sig, "confirmed"); } catch (e) { console.log("[anchor] airdrop failed:", (e as Error).message); }
  }
  const memo = memoText(target.id, hash);
  const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }));
  const signature = await sendAndConfirmTransaction(conn, tx, [kp], { commitment: "confirmed" });
  const st = await conn.getSignatureStatus(signature);
  target.anchor = { cluster: "devnet", signature, memo, signer: kp.publicKey.toBase58(), slot: st.value?.slot ?? null, at: new Date().toISOString() };
  writeFileSync(idxPath, JSON.stringify(index, null, 2));
  console.log(`[anchor] ${target.id} -> ${signature}`);
}
main().catch((e) => { console.error("[anchor] failed:", e.message); process.exit(0); });
