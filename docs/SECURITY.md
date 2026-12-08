# Security review (8 Dec 2026)

| Area | Status |
|---|---|
| Secrets | CoinGecko key only in server env / GitHub Actions secret; never sent to the browser, never logged (unit test asserts the source log has no key). `.env*` git-ignored. `scripts/security-scan.ts` scans tracked files on `main` and the data branch for key-like strings, PEM keys, 64-byte key arrays and the configured secret values: **clean** (2 live values checked). |
| Devnet key | Throwaway devnet keypair in a GitHub secret; anchor script refuses non-devnet RPC. No mainnet keys anywhere. |
| Input validation | Pool addresses validated with a base58 32–44 char regex before any upstream URL or data path; report ids `^el-\d{12}$`; strategy whitelist; size clamped 10–1,000,000; fee clamped 0–5%. Invalid input → 400. |
| SSRF / path traversal | Upstream host fixed (CoinGecko, raw.githubusercontent.com, Solana devnet); user input only ever appears as a validated address. |
| Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`; `poweredByHeader` off. |
| Rate limits / credits | Live proxy cached 10 min per pool; client retries are bounded; hourly pipeline ≤ 7 calls. |
| Financial safety | No wallet connection, no signing for users, no mainnet transactions. Results labelled as simulations; not advice. |
| Dependencies | `npm audit --omit=dev`: 1 high (postcss ≤ 8.5.22, pulled in by Next.js 15 at build time; the app does not process untrusted CSS), 1 moderate. Fix requires Next 16 (breaking); tracked. |
