# Methodology (edge-lab-method-1.0)

The live `/method` page renders the same rules from code. Summary:

## Universe
- **Established cohort** (survivorship-biased by construction, labelled so): CoinGecko megafilter, Solana, 24h-volume order, reserve ≥ $500K, older than 1,500 h; one pool per base token; stablecoin bases skipped; 18 pools; ≈3,000 hourly bars each.
- **Launch cohort** (survivorship-free): every PumpSwap pool megafilter returned in four 1-hour creation windows 7–8 days before the first run (pages 1–2 each, no filters): 142 pools created 2026-11-30 12:53 → 2026-12-01 07:50 UTC, frozen 2026-12-08 07:51 UTC. First ≈83 h of 5-minute bars per pool.

## Execution
Decision at bar close using bars 0…i; fill at bar i+1 open. Long-only. Fixed $1,000 notional (launch cohort $100). Protective 25% stop on closes. Costs per swap: pool fee (0.25% default), $0.01 network fee, price impact = max(CPMM impact on estimated quote reserve, k·σ·√(size/bar volume)), cap 95%; no fill if impact cannot be estimated. Reserve at past bars y_now·√(p_t/p_now) for live pools only.

## Rules and grids
- Momentum: lookback {12, 24, 48}, threshold {5%, 10%, 20%}, max hold {12, 48}.
- Breakout: entry N {24, 48, 96}, exit M {12, 24}, volume multiple {1, 1.5}.
- Mean reversion: N {24, 48, 96}, z {1.5, 2, 2.5}, max hold {12, 24}.

## Walk-forward
6 equal segments after warm-up; 4 folds; in-sample = 2 segments, out-of-sample = next segment; choose max in-sample Sharpe with ≥ 3 trades. OOS windows stitched. "Naive" = best of the grid on the full history.

## Metrics
Net/gross return, buy-and-hold, max drawdown, annualised Sharpe/Sortino (8,760 hourly bars/yr; 105,120 for 5-minute), win rate, profit factor, average/median trade, t-statistic, exposure, costs and cost share, capacity at $100/$1K/$10K/$50K, Deflated Sharpe Ratio.

## Strategy Autopsy
Fixed thresholds (see `lib/engine/autopsy.ts`): too few trades (<10 fatal, <30 warning); overfitting (naive profitable, OOS < 50% of it); not significant (DSR < 95%); costs ate the edge (gross > 0, net ≤ 0) and cost share > 50%; capacity loss; regime dependence (> 80% of profit from one trend regime while another loses; SOL risk-on/off split); parameter fragility (< 50% of grid neighbours profitable); concentration (best trade carries the result); buy-and-hold comparison; held into a pool's death; survivorship caveat; data-quality notes. Verdicts: INSUFFICIENT EVIDENCE → NO EDGE (cause: costs / overfitting / regime / no signal) → FRAGILE EDGE → SURVIVES (PROVISIONAL).

## Survivorship test
Fixed default parameters on every launch-cohort pool vs subsets "≥ $10K volume after the first 24h" and "alive today", plus the established cohort. Result on 8 Dec (momentum, $100/trade): whole cohort −24.0% net per trade (67 trades); survivors with later volume −15.1% (42 trades); alive today −27.3% (11 trades, one pool).

## Paper trading
Six largest live established pools × 3 rules = 18 books; parameters from each rule's last walk-forward fold; registry frozen 2026-12-08 07:58 UTC, trading from 08:00 UTC; hash anchored on devnet; ledger append-only with revision events.

## Known limits
- 125 days of hourly history for established pools; walk-forward folds are ≈ 3 weeks.
- Pool fee unknown for most pools (default 0.25%); concentrated-liquidity pools (Orca, Raydium CLMM, Meteora DLMM) are deeper near the price than the constant-product estimate, so impact there is conservative; dead launch pools use the volume law, which is very conservative on thin bars.
- USD reserve history ignores SOL's own price moves for SOL-quoted pools.
- Long-only; no funding, borrow or MEV modelling; no partial fills.
- Launch cohort is one day of PumpSwap graduations.
