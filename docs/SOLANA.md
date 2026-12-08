# Solana integration

1. **Solana markets are the subject.** Every series is a Solana DEX pool (PumpSwap, Orca, Raydium AMM/CLMM, Meteora) from CoinGecko's Solana onchain data. Costs model Solana AMM mechanics: constant-product price impact on the quote reserve and a per-swap network + priority fee.
2. **Devnet anchoring of evidence.** Each pipeline run writes the SHA-256 of its report with the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), memo `gio-edge-lab:v1:<reportId>:<sha256>`, signed by a throwaway devnet key (GitHub secret `DEVNET_SECRET_KEY`). `scripts/anchor.ts` refuses to run against any non-devnet RPC.
3. **Pre-registration of paper trading.** The first report (`el-202612080758`) contains the SHA-256 of `paper/registry.json` (`db315e82…dfe7`), anchored in devnet tx `2wxNDraSjhVGVV58wVTX8xdncF3qVLcyD6LhPnnTpFgU4TQtrBPfafsnhDcB7d1mGUvUqdf9KGreeajsTMd2eq9W` (slot 530755112). Parameters therefore cannot be changed after trading started without breaking the hash.
4. **Verification.** `/api/reports/[id]/verify` fetches the report, recomputes its canonical-JSON SHA-256, reads the transaction from devnet (`getTransaction`) and compares the memo. Verified locally for `el-202612080758` on 8 Dec 2026.

5. **Read-only mainnet checks.** The daily full collection calls getAccountInfo for every established pool and records the owning program (PumpSwap AMM, Orca Whirlpools, Raydium AMM v4 / CLMM, Meteora DLMM); all 18 pools resolved on 8 Dec 2026 and the owner is shown on each autopsy page.

Signer (devnet only): `BhaNoNBzdfNU4wBcAE3SvtR5gw5eDcTY1RmuNSMmZ8nh`. No mainnet writes, no wallet connection, no user funds.
