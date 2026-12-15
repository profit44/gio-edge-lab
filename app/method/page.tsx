import { STRATEGIES, STRATEGY_IDS, STOP_LOSS } from "@/lib/engine/strategies";
import { DEFAULT_COSTS } from "@/lib/engine/costs";
import { WICK_LIMIT } from "@/lib/engine/ohlcv";

export default function Method() {
  return (
    <div>
      <h1>Method</h1>
      <p className="lead">Everything that decides a number on this site, in one page. Source: <a href="https://github.com/profit44/gio-edge-lab">github.com/profit44/gio-edge-lab</a> (lib/engine). Method version edge-lab-method-1.0.</p>
      <h2>Data (CoinGecko API)</h2>
      <ul className="small">
        <li><b>Established cohort</b>: <code>/onchain/pools/megafilter</code> (Solana, sorted by 24h volume, reserve ≥ $500K, older than 1,500 h), one pool per base token, stablecoin bases skipped; quote-side reserve and fee from <code>/onchain/networks/solana/pools/multi/…?include_composition=true</code>. ≈3,000 hourly bars each from <code>/onchain/networks/solana/pools/{"{address}"}/ohlcv/hour</code>, paged with <code>before_timestamp</code>. These pools are survivors by construction and labelled as such.</li>
        <li><b>Launch cohort</b>: every PumpSwap pool returned by megafilter (sorted by creation time) in four 1-hour creation windows 7-8 days before the first run, with no liquidity or volume filter, frozen once. Each pool's first ≈83 hours of 5-minute bars (<code>ohlcv/minute?aggregate=5</code> with <code>before_timestamp</code> = creation + 1,000 bars).</li>
        <li><b>Market regime</b>: SOL hourly price from <code>/coins/solana/market_chart</code>.</li>
        <li>Cleaning: rows with non-positive or non-finite prices are dropped; wicks more than {WICK_LIMIT}× beyond the candle body are clamped (one such bad print sits in a real QRL/SOL rug-pull bar); gaps are counted, never interpolated.</li>
        <li>Collection runs on GitHub Actions with the key in a repository secret. Hourly runs use ≤ 7 calls; the daily full refresh ≈ 30 calls (the launch cohort is fetched once).</li>
      </ul>
      <h2>Timing (no look-ahead)</h2>
      <ul className="small"><li>A rule decides at the <b>close</b> of bar i using bars 0…i only; the order fills at the <b>open</b> of bar i+1. Impact inputs at a fill use only the decision bar (its volume and trailing volatility).</li><li>Indicators are causal; tests replace every bar after i with garbage and assert identical decisions, trades and equity up to i, and identical walk-forward parameter choices.</li><li>The last bar of a window closes open positions at its close (paper trading keeps them open and marks to market).</li></ul>
      <h2>Rules (long-only)</h2>
      <ul className="small">{STRATEGY_IDS.map((id) => <li key={id}><b>{STRATEGIES[id].name}</b>: {STRATEGIES[id].summary} Grid: <code>{JSON.stringify(STRATEGIES[id].grid)}</code></li>)}<li>Protective stop: {STOP_LOSS * 100}% below entry, checked on closes, exit at the next open (no optimistic intrabar fills).</li></ul>
      <h2>Costs</h2>
      <ul className="small"><li>Pool fee per swap: CoinGecko <code>pool_fee_percentage</code> when present, else {DEFAULT_COSTS.feePct}%. Network + priority fee: ${DEFAULT_COSTS.networkFeeUsd} per swap.</li><li>Price impact = max(constant-product impact on the estimated quote reserve, k·σ·√(size / bar volume)), capped at {DEFAULT_COSTS.maxImpact * 100}%. Buy impact Δ/y, sell 1 − 1/(1 + Δ/y). Quote reserve at past bars: y_now·√(p_t / p_now) (constant invariant), only for pools alive now; dead pools use the volume law only. If neither is available the order does not fill.</li><li>Fixed notional per trade (default $1,000, no compounding), so every number reads as "per position".</li></ul>
      <h2>Walk-forward</h2>
      <p className="small">After the longest warm-up in the grid, the history is cut into 6 equal segments. Fold k (k = 1…4) chooses the parameters with the best in-sample Sharpe (minimum 3 trades) on segments k and k+1, then trades segment k+2 with them. Out-of-sample windows are stitched into one equity curve. The "naive" number is the best parameter set on the whole history: what an ordinary backtester reports.</p>
      <h2>Risk analytics</h2>
      <p className="small">Net and gross return, buy-and-hold over the same window, max drawdown on (position + P&amp;L), annualised Sharpe and Sortino from per-bar returns (8,760 bars/year hourly), win rate, profit factor, average and median trade, trade t-statistic, exposure, total costs and the share of gross profit they consumed, capacity at $100 / $1K / $10K / $50K.</p>
      <h2>Strategy Autopsy (fixed thresholds)</h2>
      <ul className="small">
        <li><b>Too few trades</b>: &lt; 10 out-of-sample trades → INSUFFICIENT EVIDENCE; &lt; 30 → warning.</li>
        <li><b>Overfitting</b>: naive optimum profitable and walk-forward below half of it; in-sample vs out-of-sample Sharpe; walk-forward efficiency; parameter changes between folds.</li>
        <li><b>Not significant</b>: Deflated Sharpe Ratio (Bailey &amp; López de Prado) &lt; 95% given the number of parameter sets tried, return skew and kurtosis.</li>
        <li><b>Costs ate the edge</b>: gross out-of-sample profit &gt; 0 and net ≤ 0; warning when costs take &gt; 50% of gross profit; capacity: the size at which the edge disappears.</li>
        <li><b>Regime dependent</b>: &gt; 80% of profits from trades entered in one pool regime (uptrend / downtrend / range, from close vs 48-bar mean and its slope) while another loses; SOL risk-on/off split from CoinGecko's SOL chart.</li>
        <li><b>Parameter fragile</b>: fewer than half of the naive optimum's grid neighbours are profitable.</li>
        <li><b>Concentration</b>: removing the single best trade erases the profit.</li>
        <li>Also: buy-and-hold comparison, trades held into a pool's death, survivorship caveat, data-quality notes.</li>
        <li>Verdict: INSUFFICIENT EVIDENCE → NO EDGE (net ≤ 0; cause: costs, overfitting, regime or no signal) → FRAGILE EDGE (net &gt; 0 with any warning) → SURVIVES (PROVISIONAL).</li>
      </ul>
      <h2>Paper trading</h2>
      <p className="small">Six largest live established pools × three rules. Parameters are each rule&apos;s walk-forward choice from its last in-sample window, frozen in <code>paper/registry.json</code>; its SHA-256 is in the first evidence report, anchored on Solana devnet. The pipeline is scheduled hourly (GitHub Actions has in practice started it about once a day) and on each run appends the new closed bars and recomputes each book from the start time; new fills are appended to an append-only ledger with the time they were first recorded. If CoinGecko revises a bar, a revision event is added instead of rewriting history.</p>
      <h2>Solana</h2>
      <p className="small">Each run&apos;s report hash is written with the SPL Memo program (memo <code>gio-edge-lab:v1:&lt;id&gt;:&lt;sha256&gt;</code>) from a throwaway devnet key. The Verify button re-reads the transaction from devnet and recomputes the hash. All prices and pools are Solana DEX pools (PumpSwap, Orca, Raydium, Meteora).</p>
      <h2>What this is not</h2>
      <p className="small">Not a signal service and not financial advice. Results are simulations over limited history with modelled costs. A strategy that survives here is a candidate for more testing, not a money machine.</p>
    </div>
  );
}
