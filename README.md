# gio-edge-lab data branch

Append-only output of the GIO Edge Lab pipeline (GitHub Actions). Written by `scripts/collect.ts` and `scripts/run.ts` on `main`.

- `universe.json`: established cohort (today's large pools, survivorship-biased by construction) and the frozen launch cohort (every PumpSwap pool created in four 1-hour slices, dead or alive).
- `series/<pool>.json`: CoinGecko onchain OHLCV (hourly for established, 5-minute first ~83h of life for the launch cohort).
- `sol.json`: SOL hourly price from CoinGecko `/coins/solana/market_chart` (market regime).
- `study/`: walk-forward + Strategy Autopsy results and the survivorship test.
- `paper/registry.json`: frozen paper-trading parameters (hash in the first report, anchored on Solana devnet). `paper/ledger.json` is append-only.
- `reports/`: hourly evidence reports; `index.json` holds each SHA-256 and its devnet Memo signature.
- `state/runs.json`: API call counts per run.
