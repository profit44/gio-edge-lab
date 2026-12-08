/** Read-only Solana JSON-RPC helpers (mainnet reads, no signing). */
export const MAINNET_RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
export const DEVNET_RPC = process.env.SOLANA_DEVNET_RPC_URL ?? "https://api.devnet.solana.com";

export async function rpc<T = any>(method: string, params: unknown[], url = MAINNET_RPC, fetchImpl: typeof fetch = fetch): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" } as RequestInit);
      if (r.status === 429) { await new Promise((s) => setTimeout(s, 800 * 2 ** i)); continue; }
      const j: any = await r.json();
      if (j.error) throw new Error(`RPC ${method}: ${j.error.message ?? "error"}`);
      return j.result as T;
    } catch (e) { last = e; await new Promise((s) => setTimeout(s, 500 * 2 ** i)); }
  }
  throw last instanceof Error ? last : new Error("RPC failed");
}

/** Known Solana DEX / launchpad program ids (public, from each protocol's docs). */
export const KNOWN_PROGRAMS: Record<string, string> = {
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "Pump.fun bonding curve",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap AMM",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: "Raydium LaunchLab",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora DAMM v1",
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: "Meteora DAMM v2",
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: "Meteora DBC",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpools",
};

export const WSOL = "So11111111111111111111111111111111111111112";

export interface OnchainCheck {
  pool: string; slot: number | null; checkedAt: string; exists: boolean; ownerProgram: string | null; programName: string | null;
  quoteMint: string; onchainQuote: number | null; method: string; coingeckoQuote: number | null; diffPct: number | null; note: string;
}

/**
 * Cross-check the exit (quote) liquidity reported by CoinGecko against Solana state.
 * Works when the pool account itself owns its quote vault (e.g. PumpSwap, Meteora DAMM v2) or holds SOL lamports (Pump.fun curve).
 * Other designs keep vaults under a PDA authority; we then report "not verifiable by this method" instead of guessing.
 */
export async function onchainQuoteCheck(pool: string, quoteMint: string, coingeckoQuote: number | null, url = MAINNET_RPC, fetchImpl: typeof fetch = fetch): Promise<OnchainCheck> {
  const checkedAt = new Date().toISOString();
  const base: OnchainCheck = { pool, slot: null, checkedAt, exists: false, ownerProgram: null, programName: null, quoteMint, onchainQuote: null, method: "none", coingeckoQuote, diffPct: null, note: "" };
  const info: any = await rpc("getAccountInfo", [pool, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" }], url, fetchImpl);
  base.slot = info?.context?.slot ?? null;
  if (!info?.value) return { ...base, note: "Pool account not found on mainnet (closed or never existed)." };
  base.exists = true;
  base.ownerProgram = info.value.owner;
  base.programName = KNOWN_PROGRAMS[info.value.owner] ?? null;
  let amount: number | null = null;
  try {
    const ta: any = await rpc("getTokenAccountsByOwner", [pool, { mint: quoteMint }, { encoding: "jsonParsed", commitment: "confirmed" }], url, fetchImpl);
    const accs: any[] = ta?.value ?? [];
    if (accs.length) { amount = accs.reduce((s, a) => s + Number(a.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0); base.method = "token accounts owned by pool"; }
  } catch { /* fall through */ }
  if (amount == null && quoteMint === WSOL && base.programName === "Pump.fun bonding curve") {
    amount = (info.value.lamports as number) / 1e9; base.method = "SOL lamports held by curve account (includes rent)";
  }
  if (amount == null) return { ...base, note: "Quote vault is held by a PDA authority for this program; not verifiable by owner lookup." };
  const diffPct = coingeckoQuote && coingeckoQuote > 0 ? ((amount - coingeckoQuote) / coingeckoQuote) * 100 : null;
  return { ...base, onchainQuote: amount, diffPct, note: diffPct == null ? "On-chain balance read; CoinGecko composition missing." : Math.abs(diffPct) <= 5 ? "Matches CoinGecko composition within 5%." : "Differs from CoinGecko composition (timing gap between reads, or different reserve accounting)." };
}
