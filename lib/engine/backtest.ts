import type { Bar } from "../types";
import type { Strategy, Params } from "./strategies";
import { impact, reserveAt, DEFAULT_COSTS, type CostModel } from "./costs";
import { trailingVol } from "./indicators";

export interface RunOptions {
  sizeUsd: number; costs?: CostModel;
  /** First bar index whose close may generate a decision (inclusive). */
  start?: number;
  /** End index (exclusive). Open positions are closed at bars[end-1].close. */
  end?: number;
  /** Quote reserve now (USD) for live pools; null for dead/thin pools. */
  quoteReserveNowUsd?: number | null;
  /** Optional causal regime label per bar (used to tag trades). */
  regimes?: string[];
  /** Close any open position at the window end (default true). Paper trading keeps it open and marks it to market. */
  forceClose?: boolean;
}
export type ExitReason = "signal" | "window-end" | "data-end";
export interface Trade {
  entryT: number; exitT: number; entryIdx: number; exitIdx: number;
  entryMid: number; exitMid: number; entryFill: number; exitFill: number;
  bars: number; grossRet: number; netRet: number; grossPnlUsd: number; netPnlUsd: number; costUsd: number;
  entryImpact: number; exitImpact: number; exitReason: ExitReason; regime: string | null;
}
export interface RunResult {
  start: number; end: number; sizeUsd: number;
  t: number[]; equity: number[]; grossEquity: number[];
  trades: Trade[]; exposureBars: number; blockedOrders: number; open: boolean;
  openPosition?: { entryT: number; entryFill: number; units: number; markT: number; markPx: number; unrealizedUsd: number; pendingExit: boolean } | null;
}

/**
 * Event-driven backtest with strict timing:
 *  decision at the CLOSE of bar i (strategy sees bars[0..i] only) → fill at the OPEN of bar i+1.
 * Impact inputs at a fill use only data known at the decision bar (its volume and trailing volatility).
 * Fixed notional per trade (no compounding), so results read as "per $sizeUsd position".
 */
export function backtest(bars: Bar[], strat: Strategy, p: Params, opt: RunOptions): RunResult {
  const costs = opt.costs ?? DEFAULT_COSTS;
  const start = Math.max(opt.start ?? strat.warmup(p), 1);
  const end = Math.min(opt.end ?? bars.length, bars.length);
  const ind = strat.prepare(bars, p);
  const vol = trailingVol(bars.map((b) => b.c), 24);
  const priceNow = bars.at(-1)?.c ?? 0;
  const res: RunResult = { start, end, sizeUsd: opt.sizeUsd, t: [], equity: [], grossEquity: [], trades: [], exposureBars: 0, blockedOrders: 0, open: false };
  if (end - start < 2) return res;

  let realized = 0, grossRealized = 0;
  let pos: null | { entryIndex: number; entryPx: number; entryMid: number; units: number; grossUnits: number; cost: number; entryImpact: number; decisionIdx: number } = null;
  let pending: "enter" | "exit" | null = null;
  const fee = costs.feePct / 100;

  const imp = (side: "buy" | "sell", size: number, decisionIdx: number) => {
    const d = bars[decisionIdx];
    const y = reserveAt(opt.quoteReserveNowUsd ?? null, priceNow, d.c);
    return impact(side, size, y, d.v, vol[decisionIdx], costs);
  };
  const close = (i: number, px: number, im: number, reason: ExitReason) => {
    const p0 = pos!;
    const proceeds = p0.units * px * (1 - im) * (1 - fee) - costs.networkFeeUsd;
    const net = proceeds - opt.sizeUsd;
    const gross = p0.grossUnits * px - opt.sizeUsd;
    const costUsd = gross - net;
    realized += net; grossRealized += gross;
    res.trades.push({ entryT: bars[p0.entryIndex].t, exitT: bars[i].t, entryIdx: p0.entryIndex, exitIdx: i, entryMid: p0.entryMid, exitMid: px, entryFill: p0.entryPx, exitFill: px * (1 - im),
      bars: i - p0.entryIndex, grossRet: gross / opt.sizeUsd, netRet: net / opt.sizeUsd, grossPnlUsd: gross, netPnlUsd: net, costUsd, entryImpact: p0.entryImpact, exitImpact: im, exitReason: reason, regime: opt.regimes?.[p0.decisionIdx] ?? null });
    pos = null;
  };

  for (let i = start; i < end; i++) {
    const b = bars[i];
    // 1) execute the order decided at the previous close, at this bar's open
    if (pending && i > start) {
      if (pending === "enter" && !pos) {
        const im = imp("buy", opt.sizeUsd, i - 1);
        if (im == null) res.blockedOrders++;
        else {
          const spend = opt.sizeUsd * (1 - fee) - costs.networkFeeUsd;
          const fillPx = b.o * (1 + im);
          pos = { entryIndex: i, entryPx: fillPx, entryMid: b.o, units: spend / fillPx, grossUnits: opt.sizeUsd / b.o, cost: 0, entryImpact: im, decisionIdx: i - 1 };
        }
        pending = null;
      } else if (pending === "exit" && pos) {
        const im = imp("sell", pos.units * b.o, i - 1);
        if (im == null) res.blockedOrders++; // stays pending: retry next bar
        else { close(i, b.o, im, "signal"); pending = null; }
      } else pending = null;
    }
    // 2) decide at this bar's close (uses bars[0..i] only)
    if (i < end - 1) {
      const d = strat.decide(i, bars, ind, p, pos ? { entryIndex: pos.entryIndex, entryPx: pos.entryMid } : null);
      if (d === "enter" && !pos) pending = "enter";
      else if (d === "exit" && pos) pending = "exit";
    }
    if (pos) res.exposureBars++;
    // 3) force-close at the last bar of the window
    if (i === end - 1 && pos && opt.forceClose !== false) {
      const im = imp("sell", pos.units * b.c, i) ?? costs.maxImpact;
      close(i, b.c, im, end === bars.length ? "data-end" : "window-end");
    }
    const p1 = pos as null | { units: number; grossUnits: number };
    res.t.push(b.t);
    res.equity.push(realized + (p1 ? p1.units * b.c - opt.sizeUsd : 0));
    res.grossEquity.push(grossRealized + (p1 ? p1.grossUnits * b.c - opt.sizeUsd : 0));
  }
  if (pos) { const q = pos as { entryIndex: number; entryPx: number; units: number }; const lb = bars[end - 1]; res.open = true; res.openPosition = { entryT: bars[q.entryIndex].t, entryFill: q.entryPx, units: q.units, markT: lb.t, markPx: lb.c, unrealizedUsd: q.units * lb.c - opt.sizeUsd, pendingExit: pending === "exit" }; }
  else res.openPosition = null;
  return res;
}
