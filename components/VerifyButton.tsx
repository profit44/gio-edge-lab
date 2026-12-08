"use client";
import { useState } from "react";

export function VerifyButton({ id }: { id: string }) {
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <button disabled={busy} onClick={async () => { setBusy(true); try { const r = await fetch(`/api/reports/${id}/verify`); setRes(await r.json()); } catch { setRes({ note: "Verification request failed" }); } setBusy(false); }}>{busy ? "Verifying…" : "Verify against Solana devnet"}</button>
      {res && <div className={res.verified ? "ok" : "notice"} style={{ marginTop: 10 }}><b>{res.verified ? "Verified" : "Not verified"}:</b> {res.note}{res.memoOnChain ? <div className="mono tiny">on-chain memo: {res.memoOnChain}</div> : null}{res.recomputedHash ? <div className="mono tiny">recomputed sha256: {res.recomputedHash}</div> : null}</div>}
    </div>
  );
}
