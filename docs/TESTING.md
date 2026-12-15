# Test results

## Unit tests (Vitest), 8 Dec 2026 ~15:40 WIB
`npm test` → **6 files, 34 tests, all passed** (no network; real CoinGecko responses recorded 8 Dec 2026 in `tests/fixtures`). `tsc --noEmit`: clean. `next build`: success (16 routes).

| File | Tests | What it proves |
|---|---|---|
| bias.test.ts | 6 | Indicators, strategy decisions, backtest trades/equity and walk-forward parameter choice are unchanged when every bar after i is replaced with garbage; fills are at the next bar's open and the signal was visible at the previous close; regime labels (pool trend, volatility, SOL) are causal |
| costs.test.ts | 6 | Constant-product impact equals exact x·y=k math for buys and sells; square-root law scales with √size; the larger estimate is used; unknowable fills are refused; reserve history ∝ √price; on a flat market every round trip loses exactly fees + impact + network fee; bigger positions pay more impact |
| metrics.test.ts | 5 | Max drawdown, win rate, profit factor, exposure, annualised Sharpe; profit factor null (not ∞) without losses; normal CDF/inverse; Deflated Sharpe falls as trials grow |
| autopsy.test.ts | 5 | Too-short history → INSUFFICIENT EVIDENCE; on 18 driftless random-walk runs nothing is certified and every lucky profit carries a warning; net never exceeds gross; cost attribution; capacity curve monotone; dead-pool and survivorship findings |
| data.test.ts | 8 | Real OHLCV parsed ascending; the real QRL/SOL bad wick (high 188 on a $0.000176 bar) clamped; malformed rows dropped, gaps never interpolated; merge/closed-bar handling; real megafilter response incl. dead pools; cohort test keeps dead pools; paper books ignore pre-start bars; ledger append-only with revision events; canonical JSON + memo format |
| clients.test.ts | 4 | 429 retry with Retry-After then cache; 404 fails fast; refuses without a key; key never in the source log; address validation |

## Production build, end-to-end (local `next start`, commit of 8 Dec, reading the live data branch)
All pages 200: `/`, `/lab`, `/autopsy`, `/autopsy/{pool}/{strategy}`, `/survivorship`, `/paper`, `/reports`, `/reports/{id}`, `/method`; unknown path 404.
- `/api/backtest?pool=…&strategy=momentum` 200 in 0.23 s (server-side walk-forward + autopsy); bad pool or strategy → 400.
- `/api/ohlcv/{address}` live CoinGecko → 200 in 0.37 s with the key set; `/api/ohlcv/bad` → 400; without a key → 503 with an explanation.
- `/api/reports/el-202612080758/verify` → **verified: true** (recomputed SHA-256 equals the memo read back from Solana devnet); bad id → 400.
- Lab in a real browser (Playwright): walk-forward + autopsy for PUMP/USDC renders in the browser in about a second.
- Headers: X-Frame-Options DENY, nosniff, Referrer-Policy.

## Pipeline (GitHub Actions)
| Run | Mode | Result | Report | Devnet anchor |
|---|---|---|---|---|
| local, 07:58 UTC | full + run | 54 combos, registry created | el-202612080758 | ✓ 2wxNDraS…eq9W |
| 48015378522 (07:59 UTC) | paper | success, 32 s | el-202612080759 | ✓ |
| 48019762475 (08:27 UTC) | paper | success, 28 s | el-202612080827 | ✓ 3bz4RuAH…ZUk7 |

CoinGecko calls: first full collection 178 + 64 (3-page history) + 28 (refresh); paper runs 7 each. 0 failed calls.

## Security
`npx tsx scripts/security-scan.ts` → clean (tracked files on main + data branch, 2 live secret values checked). See SECURITY.md.

## Status as of 8 Dec 2026 (historical)
- **No Vercel deployment yet** at the time of writing: two production deploy approval cards expired unanswered on 8 Dec. All live checks above are on a local production build of the same commit.
- Scheduled hourly cron had not fired yet (new repository; runs so far were manual dispatches). Paper trading therefore had 0 closed bars/trades.
- Live custom pools on Vercel need `COINGECKO_API_KEY` set in the Vercel project.

## Status as of 15 Dec 2026, ~13:15 WIB
- The app is deployed at https://gio-edge-lab.vercel.app and auto-deploys from `main`.
- `/api/health` returned `ok: true`, data branch reachable, `coingeckoKeyConfigured: true`, `liveCustomPoolsAvailable: true`; study computed 2026-12-15 05:16 UTC; 15 reports.
- Scheduled runs do happen, but far less often than hourly: 14 pipeline runs between 8 Dec and 15 Dec 2026, none of them in full mode after 8 Dec 09:01 UTC, about one a day recently. Each run replays every closed hourly bar since the paper-trading start, so bars are not skipped, but ledger entries are written late (see the note on /paper).
- `npm test`: 6 files, 36 tests passed (the 34 above plus 2 for the live-pool cohort label).
