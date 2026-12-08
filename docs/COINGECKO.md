# CoinGecko API integration

CoinGecko is the only market-data source. All calls go through `lib/cg/client.ts`: key from `process.env` only (header `x-cg-pro-api-key`, or `x-cg-demo-api-key` with `COINGECKO_API_PLAN=demo`), in-memory TTL cache plus Next.js data cache, retries on 429 (honours `Retry-After`) and 5xx with exponential backoff, fails fast on other 4xx, and a source log of every call (endpoint, time, status, latency, cached) without the key.

## Endpoints used

| Endpoint | Where | Why |
|---|---|---|
| `/onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&reserve_in_usd_min=500000&pool_created_hour_min=1500` | collect (daily) | Established cohort: large, old Solana pools |
| `/onchain/pools/megafilter?networks=solana&dexes=pumpswap&sort=pool_created_at_desc&pool_created_hour_min=…&pool_created_hour_max=…` | collect (once) | Launch cohort, including dead pools (megafilter returns pools with $0.01 liquidity) |
| `/onchain/networks/solana/pools/multi/{addresses}?include_composition=true` | collect | Quote-side reserve (for constant-product impact) and fee; liveness of the launch cohort (30 pools per call) |
| `/onchain/networks/solana/pools/{address}/ohlcv/hour?aggregate=1&limit=1000&currency=usd[&before_timestamp=…]` | collect, `/api/ohlcv` | Hourly OHLCV; paged back 3× for ≈3,000 bars |
| `/onchain/networks/solana/pools/{address}/ohlcv/minute?aggregate=5&limit=1000&before_timestamp=…` | collect (once) | First ≈83 h of each launch pool |
| `/onchain/networks/solana/pools/{address}?include_composition=true` | `/api/ohlcv` | Live metadata for any pool address in the Lab |
| `/coins/solana/market_chart?vs_currency=usd&days=45` (and `days=2` hourly) | collect | SOL market regime (risk-on/off) for the autopsy |
| `/ping` | `/api/health` | Upstream reachability check |

## Credit use (measured, `state/runs.json` on the data branch)
- First full run: 178 calls (142 launch pools fetched once), plus 64 for the 3-page established history.
- Hourly paper run: 7 calls (6 pools + SOL). Daily full refresh: ≈28 calls (launch cohort OHLCV is never refetched).
- ≈200 calls/day steady state.

## Data handling
- OHLCV arrives newest first; parsed ascending, de-duplicated by timestamp, re-fetched bars replace stored ones (CoinGecko finalises the last bar).
- Rows with non-positive or non-finite values are dropped; wicks > 5× beyond the candle body are clamped (a real QRL/SOL rug-pull bar in `tests/fixtures` has a high of 188 on a $0.000176 candle).
- Gaps (intervals with no trades) are counted, never interpolated.
- Attribution: every page footer credits CoinGecko API; reports list the endpoints used.

## Limits
- CoinGecko serves current liquidity, not liquidity history; past reserves are estimated from the constant-product invariant for live pools and are unavailable for dead pools (volume-based impact only).
- `pool_fee_percentage` was null for the sampled pools, so the default 0.25% applies (adjustable in the Lab).
