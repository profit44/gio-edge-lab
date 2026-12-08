import type { WFResult } from "./walkforward";
import type { Trade } from "./backtest";
import { neighbours, paramKey, type Strategy } from "./strategies";
import { deflatedSharpe } from "./stats";
import type { Cohort, PoolStatus, DataQuality } from "../types";

export type Severity = "fatal" | "warning" | "info" | "positive";
export interface Finding { id: string; severity: Severity; title: string; detail: string; evidence: Record<string, number | string | null> }
export type Verdict = "INSUFFICIENT EVIDENCE" | "NO EDGE" | "FRAGILE EDGE" | "SURVIVES (PROVISIONAL)";
export type Cause = "too-few-trades" | "costs" | "overfitting" | "regime" | "no-signal" | "fragility" | "concentration" | "not-significant" | "none";
export interface Autopsy { verdict: Verdict; cause: Cause; headline: string; findings: Finding[] }
export interface CapacityRow { sizeUsd: number; netReturnPct: number; grossReturnPct: number; trades: number }
export interface RegimeRow { regime: string; trades: number; netPnlUsd: number; winRatePct: number }

export function regimeTable(trades: Trade[], pick: (label: string) => string): RegimeRow[] {
  const m = new Map<string, Trade[]>();
  for (const t of trades) { const k = pick(t.regime ?? "n/a"); m.set(k, [...(m.get(k) ?? []), t]); }
  return [...m.entries()].map(([regime, ts]) => ({ regime, trades: ts.length, netPnlUsd: ts.reduce((s, t) => s + t.netPnlUsd, 0), winRatePct: (ts.filter((t) => t.netPnlUsd > 0).length / ts.length) * 100 })).sort((a, b) => b.netPnlUsd - a.netPnlUsd);
}

const f = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "n/a" : x.toFixed(d));

/**
 * STRATEGY AUTOPSY: explains, with the numbers that triggered each rule, why a strategy failed or held up out of sample.
 * Thresholds are fixed and published on /method; they are not tuned per result.
 */
export function autopsy(a: { wf: WFResult; strat: Strategy; capacity: CapacityRow[]; sizeUsd: number; cohort: Cohort; status: PoolStatus; quality: DataQuality; trendTable: RegimeRow[]; solTable: RegimeRow[] }): Autopsy {
  const F: Finding[] = [];
  const { wf } = a;
  if (!wf.ok || !wf.oos) {
    return { verdict: "INSUFFICIENT EVIDENCE", cause: "too-few-trades", headline: wf.reason ?? "Walk-forward could not run.", findings: [{ id: "history", severity: "fatal", title: "Not enough price history", detail: wf.reason ?? "", evidence: { bars: a.quality.bars } }] };
  }
  const m = wf.oos.metrics; const trades = wf.oos.run.trades;
  // 1. Sample size
  if (m.trades < 10) F.push({ id: "sample", severity: "fatal", title: "Too few trades to judge", detail: `Only ${m.trades} out-of-sample trades. Any result this small is indistinguishable from luck.`, evidence: { oosTrades: m.trades, tStat: m.tStat } });
  else if (m.trades < 30) F.push({ id: "sample", severity: "warning", title: "Small sample", detail: `${m.trades} out-of-sample trades (t-stat ${f(m.tStat, 2)}). Below the 30-trade bar we use for any confidence.`, evidence: { oosTrades: m.trades, tStat: m.tStat } });
  else F.push({ id: "sample", severity: (m.tStat ?? 0) > 2 ? "positive" : "info", title: `${m.trades} out-of-sample trades`, detail: `Mean trade t-stat ${f(m.tStat, 2)} (|t| > 2 is the usual bar for "probably not noise").`, evidence: { oosTrades: m.trades, tStat: m.tStat } });
  // 2. Overfitting: naive full-sample optimum vs honest out-of-sample
  const fb = wf.fullSample.best;
  const isAvgSharpe = wf.folds.reduce((s, x) => s + (x.is.sharpe ?? 0), 0) / wf.folds.length;
  const overfit = fb != null && fb.netReturnPct > 0 && m.netReturnPct < fb.netReturnPct * 0.5;
  if (overfit) F.push({ id: "overfit", severity: m.netReturnPct <= 0 ? "fatal" : "warning", title: "Backtest flattered by parameter fitting", detail: `Choosing the best of ${wf.nTrials} parameter sets on the whole history shows ${f(fb!.netReturnPct)}%. Choosing them only on past data and trading the next unseen window (walk-forward) gives ${f(m.netReturnPct)}%. In-sample Sharpe averaged ${f(isAvgSharpe, 2)} vs ${f(m.sharpe, 2)} out of sample.`, evidence: { fullSampleBestPct: fb!.netReturnPct, oosNetPct: m.netReturnPct, isSharpe: isAvgSharpe, oosSharpe: m.sharpe, wfe: wf.wfe, paramChanges: wf.paramChanges } });
  else F.push({ id: "overfit", severity: "info", title: "In-sample vs out-of-sample", detail: `Full-sample best ${f(fb?.netReturnPct)}%, walk-forward ${f(m.netReturnPct)}%. Parameters changed ${wf.paramChanges} time(s) across ${wf.folds.length} folds.`, evidence: { fullSampleBestPct: fb?.netReturnPct ?? null, oosNetPct: m.netReturnPct, wfe: wf.wfe, paramChanges: wf.paramChanges } });
  // 3. Deflated Sharpe for multiple testing
  const srs = wf.fullSample.grid.map((g) => g.srPerBar);
  const mu = srs.reduce((s, x) => s + x, 0) / Math.max(srs.length, 1);
  const vr = srs.reduce((s, x) => s + (x - mu) ** 2, 0) / Math.max(srs.length - 1, 1);
  const ds = deflatedSharpe(m.srPerBar, m.bars, wf.nTrials, vr, m.skew, m.kurtosis);
  if (m.netReturnPct > 0) F.push({ id: "dsr", severity: ds.dsr >= 0.95 ? "positive" : "warning", title: ds.dsr >= 0.95 ? "Sharpe survives multiple-testing deflation" : "Sharpe not significant after multiple testing", detail: `Deflated Sharpe probability ${f(ds.dsr * 100)}% after ${wf.nTrials} trials (needs ≥ 95%).`, evidence: { dsr: ds.dsr, sr0PerBar: ds.sr0, srPerBar: m.srPerBar, trials: wf.nTrials } });
  // 4. Costs eating the edge
  const costShare = m.costShareOfGrossPct;
  if (m.grossReturnPct > 0 && m.netReturnPct <= 0) F.push({ id: "costs", severity: "fatal", title: "Slippage and fees ate the edge", detail: `Before costs the rule made ${f(m.grossReturnPct)}% per $${a.sizeUsd} position; after pool fees, price impact and network fees it made ${f(m.netReturnPct)}%. Costs: $${f(m.costUsd, 2)} over ${m.trades} trades.`, evidence: { grossPct: m.grossReturnPct, netPct: m.netReturnPct, costUsd: m.costUsd } });
  else if (costShare != null && costShare > 50) F.push({ id: "costs", severity: "warning", title: "Costs take most of the gross profit", detail: `Costs consumed ${f(costShare)}% of gross profit.`, evidence: { costSharePct: costShare, costUsd: m.costUsd } });
  else F.push({ id: "costs", severity: "info", title: "Cost drag", detail: `Gross ${f(m.grossReturnPct)}% → net ${f(m.netReturnPct)}%; costs $${f(m.costUsd, 2)}.`, evidence: { grossPct: m.grossReturnPct, netPct: m.netReturnPct, costUsd: m.costUsd } });
  // 5. Capacity
  const prof = a.capacity.filter((c) => c.netReturnPct > 0).map((c) => c.sizeUsd);
  const lost = a.capacity.find((c) => c.netReturnPct <= 0 && prof.some((s) => s < c.sizeUsd));
  if (lost) F.push({ id: "capacity", severity: "warning", title: `Edge disappears at $${lost.sizeUsd.toLocaleString("en-US")} positions`, detail: `Net ${a.capacity.map((c) => `$${c.sizeUsd.toLocaleString("en-US")}: ${f(c.netReturnPct)}%`).join(", ")}. Price impact grows with size; the pool cannot absorb larger trades.`, evidence: Object.fromEntries(a.capacity.map((c) => [`net@${c.sizeUsd}`, c.netReturnPct])) });
  // 6. Regime dependence
  const pos = a.trendTable.filter((r) => r.netPnlUsd > 0); const totalPos = pos.reduce((s, r) => s + r.netPnlUsd, 0);
  const top = a.trendTable[0];
  const regimeDep = m.trades >= 10 && top && top.netPnlUsd > 0 && totalPos > 0 && top.netPnlUsd / totalPos > 0.8 && a.trendTable.some((r) => r.netPnlUsd < 0 && r.trades >= 3);
  if (regimeDep) F.push({ id: "regime", severity: "warning", title: `Only works in ${top.regime}`, detail: `${f((top.netPnlUsd / totalPos) * 100, 0)}% of profits came from trades entered in ${top.regime}; other regimes lost money (${a.trendTable.filter((r) => r.netPnlUsd < 0).map((r) => `${r.regime} $${f(r.netPnlUsd, 0)}`).join(", ")}).`, evidence: Object.fromEntries(a.trendTable.map((r) => [r.regime, r.netPnlUsd])) });
  const solBad = a.solTable.find((r) => r.netPnlUsd < 0 && r.trades >= 5); const solGood = a.solTable.find((r) => r.netPnlUsd > 0 && r.trades >= 5);
  if (solBad && solGood) F.push({ id: "market", severity: "info", title: `Depends on the SOL market: profits in ${solGood.regime}, losses in ${solBad.regime}`, detail: `SOL regime from CoinGecko's SOL hourly chart at each entry. ${a.solTable.map((r) => `${r.regime}: ${r.trades} trades, $${f(r.netPnlUsd, 0)}`).join("; ")}.`, evidence: Object.fromEntries(a.solTable.map((r) => [r.regime, r.netPnlUsd])) });
  // 7. Parameter fragility (on the naive full-sample surface)
  let fragile = false;
  if (fb) {
    const nb = neighbours(a.strat.grid, fb.params).map((p) => wf.fullSample.grid.find((g) => paramKey(g.params) === paramKey(p))).filter(Boolean) as typeof wf.fullSample.grid;
    const share = nb.length ? nb.filter((g) => g.netReturnPct > 0).length / nb.length : 0;
    fragile = fb.netReturnPct > 0 && share < 0.5;
    F.push({ id: "fragility", severity: fragile ? "warning" : fb.netReturnPct > 0 ? "positive" : "info", title: fragile ? "Parameter fragile: the best setting is an isolated peak" : "Parameter neighbourhood", detail: `Of ${nb.length} neighbouring settings of the best one (${paramKey(fb.params)}), ${f(share * 100, 0)}% are profitable. Neighbour returns: ${nb.map((g) => f(g.netReturnPct)).join(", ")}%.`, evidence: { profitableNeighboursPct: share * 100, neighbours: nb.length, bestPct: fb.netReturnPct } });
  }
  // 8. Concentration: does one trade carry the result?
  let conc = false;
  if (trades.length >= 2 && m.netReturnPct > 0) {
    const best = Math.max(...trades.map((t) => t.netPnlUsd));
    const total = trades.reduce((s, t) => s + t.netPnlUsd, 0);
    conc = total - best <= 0;
    if (conc) F.push({ id: "concentration", severity: "warning", title: "One trade carries the whole result", detail: `Remove the single best trade ($${f(best, 0)}) and the strategy is at $${f(total - best, 0)}.`, evidence: { bestTradeUsd: best, totalUsd: total } });
  }
  // 9. Versus buy & hold over the same window
  F.push({ id: "buyhold", severity: m.netReturnPct > m.buyHoldPct ? "positive" : "info", title: m.netReturnPct > m.buyHoldPct ? "Beat buy-and-hold over the same window" : "Did not beat buy-and-hold", detail: `Strategy ${f(m.netReturnPct)}% (net, ${f(m.exposurePct, 0)}% time in market) vs buy-and-hold ${f(m.buyHoldPct)}% (before costs). Max drawdown ${f(m.maxDrawdownPct)}%.`, evidence: { netPct: m.netReturnPct, buyHoldPct: m.buyHoldPct, exposurePct: m.exposurePct, maxDrawdownPct: m.maxDrawdownPct } });
  // 10. Data and survivorship context
  const deadExits = trades.filter((t) => t.exitReason === "data-end").length;
  if (a.status !== "alive" && deadExits) F.push({ id: "rug", severity: "warning", title: "Held into the pool's death", detail: `${deadExits} trade(s) were still open when the pool's price history ended; they are closed at the last price with maximum impact, the way a real holder would be stuck.`, evidence: { deadExits } });
  if (a.cohort === "established") F.push({ id: "survivorship", severity: "info", title: "Survivorship caveat", detail: "This pool was picked because it is large today. Strategies look better on survivors; see /survivorship for the same rules on a launch cohort that includes dead pools.", evidence: { cohort: a.cohort } });
  if (a.quality.clampedWicks || a.quality.gaps || m.blockedOrders) F.push({ id: "data", severity: "info", title: "Data quality notes", detail: `${a.quality.clampedWicks} bad wick(s) clamped, ${a.quality.gaps} gap(s) in the series (no interpolation), ${m.blockedOrders} order(s) not fillable (no reserve or volume to price impact).`, evidence: { clampedWicks: a.quality.clampedWicks, gaps: a.quality.gaps, blockedOrders: m.blockedOrders } });

  // Verdict
  let verdict: Verdict, cause: Cause, headline: string;
  if (m.trades < 10) { verdict = "INSUFFICIENT EVIDENCE"; cause = "too-few-trades"; headline = `${m.trades} out-of-sample trades: not enough to say anything.`; }
  else if (m.netReturnPct <= 0) {
    verdict = "NO EDGE";
    if (m.grossReturnPct > 0) { cause = "costs"; headline = `Profitable before costs (${f(m.grossReturnPct)}%), loses after fees and slippage (${f(m.netReturnPct)}%).`; }
    else if (fb && fb.netReturnPct > 0) { cause = "overfitting"; headline = `A naive backtest shows ${f(fb.netReturnPct)}%; walk-forward shows ${f(m.netReturnPct)}%. The profit was parameter fitting.`; }
    else if (regimeDep) { cause = "regime"; headline = `Makes money only in ${top.regime}; loses overall (${f(m.netReturnPct)}%).`; }
    else { cause = "no-signal"; headline = `Loses before and after costs (gross ${f(m.grossReturnPct)}%, net ${f(m.netReturnPct)}%) and in every parameter set: no signal here.`; }
  } else {
    const issues: Cause[] = [];
    if (overfit) issues.push("overfitting"); if (fragile) issues.push("fragility"); if (conc) issues.push("concentration"); if (regimeDep) issues.push("regime");
    if (m.trades < 30) issues.push("too-few-trades");
    if (!(ds.dsr >= 0.95)) issues.push("not-significant");
    if (issues.length) { verdict = "FRAGILE EDGE"; cause = issues[0]; headline = `Net ${f(m.netReturnPct)}% out of sample, but: ${issues.join(", ").replace(/-/g, " ")}.`; }
    else { verdict = "SURVIVES (PROVISIONAL)"; cause = "none"; headline = `Net ${f(m.netReturnPct)}% out of sample over ${m.trades} trades, robust to parameters and deflation. Still provisional: limited history.`; }
  }
  const order: Record<Severity, number> = { fatal: 0, warning: 1, positive: 2, info: 3 };
  F.sort((x, y) => order[x.severity] - order[y.severity]);
  return { verdict, cause, headline, findings: F };
}
