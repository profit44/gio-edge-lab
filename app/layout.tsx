import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "GIO Edge Lab · Strategy validation for Solana pools",
  description: "Most trading strategies die out of sample. GIO Edge Lab shows which ones, and why: walk-forward tests, realistic AMM slippage, survivorship-aware cohorts, live paper trading and the Strategy Autopsy, on CoinGecko onchain OHLCV.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top"><div className="wrap">
          <Link href="/" className="brand">GIO <span>Edge Lab</span></Link>
          <nav>
            <Link href="/lab">Lab</Link>
            <Link href="/autopsy">Autopsies</Link>
            <Link href="/survivorship">Survivorship</Link>
            <Link href="/paper">Paper trading</Link>
            <Link href="/reports">Reports</Link>
            <Link href="/method">Method</Link>
          </nav>
        </div></header>
        <main><div className="wrap">{children}</div></main>
        <footer><div className="wrap">
          Market data: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> (onchain/GeckoTerminal OHLCV, megafilter, multi-pool, SOL market chart). Report hashes anchored on Solana devnet (Memo program).
          Backtests and paper trades are simulations with modelled costs. Not financial advice; past results do not predict future returns.
          {" "}· <a href="https://github.com/profit44/gio-edge-lab" target="_blank" rel="noreferrer">Source</a> · <a href="https://github.com/profit44/gio-edge-lab/tree/data" target="_blank" rel="noreferrer">Raw data branch</a>
        </div></footer>
      </body>
    </html>
  );
}
