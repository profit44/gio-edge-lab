# GIO Edge Lab

**Most trading strategies die out of sample. Edge Lab shows which ones, and why.**

GIO Edge Lab is a quantitative strategy validation engine for Solana tokens and pools, built for the CoinGecko × Superteam *Long Tail* hackathon, track **Trading & Financial Markets**. It runs momentum, breakout and mean-reversion rules on CoinGecko onchain (GeckoTerminal) OHLCV with walk-forward testing, AMM-aware slippage and fees, a launch cohort that keeps the dead pools, live paper trading with pre-registered parameters, and the **Strategy Autopsy**: a rule-by-rule explanation of why a strategy failed or held up.

- Live app: https://gio-edge-lab.vercel.app (production, `main` auto-deploys via Vercel). Screenshots in [docs/screenshots](docs/screenshots) are from 8 Dec 2026; the study numbers on the site have been recomputed since then.

## How to test in 60 seconds
1. Open https://gio-edge-lab.vercel.app — the overview shows how many of 54 pool × strategy tests look profitable in a naive backtest vs walk-forward after costs.
2. **Lab** (/lab): keep the first stored pool (PUMP / USDC) and click **Run walk-forward + autopsy**. The engine runs in your browser on ≈3,000 stored hourly bars and shows the full autopsy: folds, equity, capacity, regimes, parameter surface and trades. To try a pool that is not stored, paste any Solana pool address, e.g. SOL / USDC on Orca `Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE` (live CoinGecko read through the server proxy, up to 1,000 hourly bars, labelled "custom pool" unless it is in the study universe). A dead pool such as QRL / SOL `Ennxh6huB4L8Fu4EbdUnb7SKZJQqQodmfnSyCYWSqDL7` is labelled "custom pool · dead" and honestly reports that it has too little history.
3. **Autopsies** (/autopsy): click a row to see the Strategy Autopsy — verdict and the numbers behind each finding.
4. **Survivorship** (/survivorship): 142 PumpSwap launches including dead pools vs survivor-only subsets.
5. **Reports** (/reports): open a report and click **Verify against Solana devnet**.

CoinGecko endpoints used: `/onchain/pools/megafilter`, `/onchain/networks/solana/pools/multi` (composition), `/onchain/networks/solana/pools/{address}/ohlcv/{hour|minute}`, `/onchain/networks/solana/pools/{address}`, `/coins/solana/market_chart`, `/ping` — see [docs/COINGECKO.md](docs/COINGECKO.md). Solana: read-only mainnet pool-owner checks and devnet SPL Memo report anchoring — see [docs/SOLANA.md](docs/SOLANA.md).
- Data branch (public, append-only, written by GitHub Actions): https://github.com/profit44/gio-edge-lab/tree/data
- Built from scratch on 8 Dec 2026, inside the hackathon window. Independent codebase; it shares conventions (CoinGecko client, devnet anchoring) with the author's GIO Flowmap but no product code.

## What the data says (study of 15 Dec 2026, 05:16 UTC)

| | |
|---|---|
| Pool × strategy tests | 54 (18 established Solana pools × 3 rules, ≈3,000 hourly bars each) |
| Naive full-history optimisation looks profitable | **27 / 54** |
| Walk-forward, after costs, profitable | **6 / 54** |
| Mean result per $1,000 position | naive **+1.9%** → walk-forward **−17.8%** |
| Profitable before vs after costs (out of sample) | 20 → 6 |
| Verdicts | 0 survive · 5 fragile edge · 35 no edge · 14 insufficient evidence |
| Launch cohort | 142 PumpSwap pools created 30 Nov–1 Dec 2026, **141 dead** a week later |

These numbers are recomputed every pipeline run; the site shows the current ones. Nothing here is tuned to look good. The established cohort's pool list and liveness were last refreshed on 8 Dec 2026 (the daily full refresh only runs when a scheduled job happens to start in the 00:00 UTC hour).

### Pipeline cadence
The pipeline workflow is scheduled hourly, but until 15 Dec 2026 GitHub Actions started it only about once a day on this repository (runs on the data branch: 8 Dec 20:30 UTC, then roughly one per day). Since **15 Dec 2026 07:25 UTC** it is also started every hour by `workflow_dispatch`: an external hourly trigger checks the newest entry of [`state/runs.json`](https://github.com/profit44/gio-edge-lab/blob/data/state/runs.json) and starts the workflow when it is 55 minutes old or more, and the workflow now has five schedule slots per hour with a 45-minute minimum-interval guard. Each run collects the latest closed hourly bars for the 6 paper-trading pools (7 CoinGecko calls), recomputes the study, steps the paper books and publishes one evidence report anchored on Solana devnet. The [/reports](https://gio-edge-lab.vercel.app/reports) page lists every run with its time and call count, so the cadence can be checked directly. The daily full refresh (universe and launch-cohort liveness) still only runs when a run starts in the 00:00 UTC hour.

## Pages

| Page | What it answers |
|---|---|
| `/` Overview | How many strategies survive honest testing, and why the others died |
| `/lab` | Run walk-forward + autopsy in the browser on any stored pool (or any Solana pool address, live, when the server key is set). Change size, fee, impact. "My parameters" mode shows an in-sample backtest with a warning |
| `/autopsy`, `/autopsy/[pool]/[strategy]` | **Strategy Autopsy**: verdict, findings with the numbers that triggered them, folds, out-of-sample equity (net / gross / buy & hold), capacity curve, P&L by regime, parameter surface, every trade |
| `/survivorship` | Same rules on a frozen launch cohort that includes dead pools vs survivor-only subsets |
| `/paper` | Live paper trading: 18 books with parameters frozen and hash-anchored before trading started; append-only ledger |
| `/reports` | Hourly evidence reports; SHA-256 anchored on Solana devnet with one-click verification |
| `/method` | Every rule, threshold, endpoint and limit |

API: `/api/health`, `/api/study`, `/api/series/[address]`, `/api/backtest?pool=&strategy=&size=&fee=`, `/api/ohlcv/[address]` (live CoinGecko), `/api/reports/[id]/verify`.

## Architecture

```
GitHub Actions (5 schedule slots/hour + hourly workflow_dispatch trigger)        .github/workflows/pipeline.yml
  scripts/collect.ts ── CoinGecko Pro API (≤7 calls/hour, ≈30/day full) ──┐
  scripts/run.ts     ── lib/engine/* (pure TS, unit-tested)               │→ study/, paper/, reports/
  scripts/anchor.ts  ── SPL Memo on Solana devnet (report SHA-256)        │
  commit → branch "data" (public, append-only)  ◄─────────────────────────┘

Next.js 15 on Vercel (App Router, ISR 5 min)
  pages read the data branch (raw.githubusercontent.com)
  /lab runs the same engine in the browser
  /api/ohlcv/* calls CoinGecko through a server proxy (key never in the browser)
  /api/reports/*/verify reads Solana devnet
```

Engine (`lib/engine`): `ohlcv.ts` (parse/clean), `indicators.ts` (causal), `strategies.ts`, `costs.ts` (fees + constant-product / square-root impact), `backtest.ts` (next-bar-open fills), `metrics.ts`, `stats.ts` (Deflated Sharpe), `walkforward.ts`, `regime.ts`, `autopsy.ts`, `analyze.ts`, `cohort.ts` (survivorship test), `paper.ts` (forward books + append-only ledger).

## Honesty rules built in
- **No look-ahead**: decisions at bar close, fills at the next bar's open; impact inputs come from the decision bar. Tests replace the future with garbage and assert identical decisions, trades, equity and walk-forward parameter choices.
- **Survivorship**: the launch cohort was frozen before outcomes were known and keeps every dead pool; trades open when a pool's history ends are closed at the last price with maximum impact. Established pools are labelled survivors everywhere.
- **No fabricated profit**: fixed notional, costs on every fill, no fill when cost cannot be estimated, bad wicks clamped, gaps never interpolated. Bad results are shown.
- **Paper trading cannot be retro-fitted**: parameters frozen in `paper/registry.json`, SHA-256 anchored on devnet in the first report (`el-202612080758`, tx `2wxNDraS…eq9W`); the ledger is append-only.

## Run it yourself

```bash
npm ci
cp .env.example .env.local        # add COINGECKO_API_KEY (Pro or Demo plan; set COINGECKO_API_PLAN=demo for Demo)
npm test                          # 36 unit tests, no network
npx tsx scripts/collect.ts --mode full --store store   # ≈180 calls the first time (launch cohort), ≈30 afterwards
npx tsx scripts/run.ts --store store                   # study + paper + report
npm run build && npm start
```
Set `DATA_BASE_URL` to serve your own data branch.

## Deployment
Vercel project `gio-edge-lab` (team profit44), live at https://gio-edge-lab.vercel.app. `COINGECKO_API_KEY` is set in Vercel (used only for live custom pools in the Lab; everything else reads the data branch). The GitHub Actions secrets `COINGECKO_API_KEY` and `DEVNET_SECRET_KEY` are set.

## Docs
[COINGECKO.md](docs/COINGECKO.md) · [SOLANA.md](docs/SOLANA.md) · [METHODOLOGY.md](docs/METHODOLOGY.md) · [SECURITY.md](docs/SECURITY.md) · [TESTING.md](docs/TESTING.md)

## License
MIT. Research output, not financial advice.
