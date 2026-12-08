import { getSurvivorship } from "@/lib/data";
import { Pct, num } from "@/components/Bits";

export const revalidate = 300;
export default async function Survivorship() {
  const s = await getSurvivorship();
  if (!s) return <div className="notice">Data not reachable right now.</div>;
  const lc = s.launchCohort;
  return (
    <div>
      <h1>Survivorship bias, measured</h1>
      <p className="lead">Backtests usually run on tokens you can still find today. That silently drops everything that died. Edge Lab froze a cohort of launches <b>before</b> knowing their fate and keeps every pool in it, including trades still open when a pool's price history ends.</p>
      <div className="grid g4">
        <div className="card"><div className="label">Launch cohort</div><div className="stat">{lc.size}</div><div className="tiny muted">PumpSwap pools created {lc.createdFrom?.slice(0, 16).replace("T", " ")} to {lc.createdTo?.slice(0, 16).replace("T", " ")} UTC</div></div>
        <div className="card"><div className="label">Dead a week later</div><div className="stat down">{lc.dead}</div><div className="tiny muted">liquidity &lt; $1K or 24h volume &lt; $100 at last check</div></div>
        <div className="card"><div className="label">Median life</div><div className="stat">{num(lc.lifeHoursMedian, 1)}h</div><div className="tiny muted">first to last traded 5-minute bar</div></div>
        <div className="card"><div className="label">Frozen</div><div className="stat" style={{ fontSize: 18 }}>{lc.frozenAt.slice(0, 16).replace("T", " ")} UTC</div><div className="tiny muted">membership never changes afterwards</div></div>
      </div>
      <p className="tiny muted mono">Selection: {lc.selection}</p>
      <h2>Same rules, fixed default parameters (nothing optimised)</h2>
      {s.results.map((r) => (
        <div key={r.launch.strategy} className="card" style={{ marginBottom: 12 }}>
          <h3>{r.launch.strategy} <span className="tiny muted mono">{JSON.stringify(r.launch.params)}</span></h3>
          <div className="tablewrap"><table><thead><tr><th>Universe</th><th className="num">Pools</th><th className="num">Pools traded</th><th className="num">Trades</th><th className="num">Win rate</th><th className="num">Gross / trade</th><th className="num">Net / trade</th><th className="num">Net P&amp;L</th><th className="num">Held into death</th></tr></thead><tbody>
            {r.launch.subsets.map((x) => <tr key={x.label}><td>Launch cohort (5m bars, ${r.launch.sizeUsd}/trade): {x.label}</td><td className="num">{x.pools}</td><td className="num">{x.poolsTraded}</td><td className="num">{x.trades}</td><td className="num">{num(x.winRatePct, 0)}%</td><td className="num"><Pct v={x.grossPerTradePct} /></td><td className="num"><Pct v={x.netPerTradePct} /></td><td className="num">${x.netPnlUsd.toFixed(0)}</td><td className="num">{x.heldIntoDeath}</td></tr>)}
            <tr><td>Established pools today (1h bars, ${r.established.sizeUsd}/trade): survivors by construction</td><td className="num">{r.established.subsets[0].pools}</td><td className="num">{r.established.subsets[0].poolsTraded}</td><td className="num">{r.established.subsets[0].trades}</td><td className="num">{num(r.established.subsets[0].winRatePct, 0)}%</td><td className="num"><Pct v={r.established.subsets[0].grossPerTradePct} /></td><td className="num"><Pct v={r.established.subsets[0].netPerTradePct} /></td><td className="num">${r.established.subsets[0].netPnlUsd.toFixed(0)}</td><td className="num">{r.established.subsets[0].heldIntoDeath}</td></tr>
          </tbody></table></div>
        </div>
      ))}
      <h2>Limits (read before quoting these numbers)</h2>
      <ul className="small">
        <li>The cohort is one day of PumpSwap graduations (four 1-hour slices, up to 40 pools each, as returned by CoinGecko's megafilter sorted by creation time). It is not all of Solana.</li>
        <li>Dead pools have no usable reserve history, so their price impact uses the square-root law on bar volume only. Pools with no trading in the decision bar cannot be priced and orders there do not fill.</li>
        <li>Most launch pools die before any rule's warm-up completes, so the rules never trade them. The bias shows up in which pools are left, and in trades that are open when trading stops.</li>
        <li>CoinGecko onchain OHLCV omits intervals with no trades; gaps are not interpolated.</li>
      </ul>
    </div>
  );
}
