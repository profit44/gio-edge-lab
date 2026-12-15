"use client";
import { useState } from "react";
import { analyze, type ComboResult } from "@/lib/engine/analyze";
import { STRATEGIES, STRATEGY_IDS, type StrategyId, type Params } from "@/lib/engine/strategies";
import { backtest } from "@/lib/engine/backtest";
import { computeMetrics, type Metrics } from "@/lib/engine/metrics";
import { fromTuples } from "@/lib/engine/ohlcv";
import { BARS_PER_YEAR, type SeriesFile } from "@/lib/types";
import { ComboView } from "./ComboView";
import { EquityChart, EquityLegend } from "./Charts";
import { Pct, num } from "./Bits";

type Single = { m: Metrics; eq: [number, number, number, number][]; params: Params; name: string };

export function LabClient({ pools, sol, initialPool, initialStrategy }: { pools: { address: string; label: string }[]; sol: [number, number][] | null; initialPool?: string; initialStrategy?: string }) {
  const [pool, setPool] = useState(pools.find((p) => p.address === initialPool)?.address ?? pools[0]?.address ?? "");
  const [custom, setCustom] = useState("");
  const [strategy, setStrategy] = useState<StrategyId>((STRATEGY_IDS as string[]).includes(initialStrategy ?? "") ? (initialStrategy as StrategyId) : "momentum");
  const [mode, setMode] = useState<"wf" | "single">("wf");
  const [size, setSize] = useState(1000); const [fee, setFee] = useState<string>(""); const [k, setK] = useState(1);
  const [params, setParams] = useState<Params>({ ...STRATEGIES.momentum.defaults });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<ComboResult | null>(null); const [single, setSingle] = useState<Single | null>(null);
  const [cache, setCache] = useState<Record<string, SeriesFile>>({});

  async function load(addr: string, live: boolean): Promise<SeriesFile> {
    const key = (live ? "live:" : "") + addr;
    if (cache[key]) return cache[key];
    let r: Response;
    try { r = await fetch(live ? `/api/ohlcv/${addr}` : `/api/series/${addr}`); }
    catch { throw new Error("Network error while loading the pool data. Check your connection and try again."); }
    const j = await r.json().catch(() => ({} as { error?: string }));
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    setCache((c) => ({ ...c, [key]: j }));
    return j as SeriesFile;
  }
  async function run() {
    setBusy(true); setErr(null); setRes(null); setSingle(null);
    try {
      const live = custom.trim().length > 0;
      const s = await load(live ? custom.trim() : pool, live);
      if (!s.pool) throw new Error("Pool metadata missing");
      const bars = fromTuples(s.bars);
      const costs = { feePct: fee === "" ? s.pool.feePct ?? 0.25 : Number(fee), networkFeeUsd: 0.01, sqrtK: k, maxImpact: 0.95 };
      await new Promise((r) => setTimeout(r, 10));
      if (mode === "wf") setRes(analyze({ bars, pool: s.pool, timeframe: s.timeframe, quality: s.quality, strategy, sizeUsd: size, costs, sol }));
      else {
        const st = STRATEGIES[strategy];
        const qNow = s.pool.status === "alive" ? s.pool.quoteReserveUsd ?? (s.pool.reserveUsd ? s.pool.reserveUsd / 2 : null) : null;
        const r = backtest(bars, st, params, { sizeUsd: size, costs, quoteReserveNowUsd: qNow });
        const m = computeMetrics(r, bars, BARS_PER_YEAR[s.timeframe]);
        const p0 = bars[r.start]?.c ?? 1; const step = Math.max(1, Math.floor(r.t.length / 320));
        const eq = r.t.map((t, i) => [t, (r.equity[i] / size) * 100, (r.grossEquity[i] / size) * 100, (bars[r.start + i].c / p0 - 1) * 100] as [number, number, number, number]).filter((_, i) => i % step === 0);
        setSingle({ m, eq, params, name: s.pool.name });
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const st = STRATEGIES[strategy];
  return (
    <div>
      <div className="card">
        <div className="form">
          <div style={{ gridColumn: "span 2" }}><label>Pool (stored universe)</label><select value={pool} onChange={(e) => setPool(e.target.value)} disabled={!!custom}>{pools.map((p) => <option key={p.address} value={p.address}>{p.label}</option>)}</select></div>
          <div style={{ gridColumn: "span 2" }}><label>…or any Solana pool address (live CoinGecko)</label><input placeholder="pool address" value={custom} onChange={(e) => setCustom(e.target.value)} /></div>
          <div><label>Strategy</label><select value={strategy} onChange={(e) => { const id = e.target.value as StrategyId; setStrategy(id); setParams({ ...STRATEGIES[id].defaults }); }}>{STRATEGY_IDS.map((id) => <option key={id} value={id}>{STRATEGIES[id].name}</option>)}</select></div>
          <div><label>Mode</label><select value={mode} onChange={(e) => setMode(e.target.value as "wf" | "single")}><option value="wf">Walk-forward + Autopsy</option><option value="single">My parameters (in-sample)</option></select></div>
          <div><label>Position size (USD)</label><input type="number" min={10} value={size} onChange={(e) => setSize(Math.max(10, Number(e.target.value) || 10))} /></div>
          <div><label>Pool fee % (blank = pool / 0.25%)</label><input value={fee} placeholder="0.25" onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, ""))} /></div>
          <div><label>Impact multiplier k</label><input type="number" step={0.25} min={0} value={k} onChange={(e) => setK(Math.max(0, Number(e.target.value)))} /></div>
          {mode === "single" && Object.entries(st.grid).map(([name, vals]) => <div key={name}><label>{name} (grid {vals.join("/")})</label><input type="number" step="any" value={params[name]} onChange={(e) => setParams({ ...params, [name]: Number(e.target.value) })} /></div>)}
        </div>
        <div className="row" style={{ marginTop: 12 }}><button onClick={run} disabled={busy || (!custom.trim() && !pool)}>{busy ? (custom.trim() ? "Loading live CoinGecko data…" : "Running…") : mode === "wf" ? "Run walk-forward + autopsy" : "Run backtest"}</button><span className="tiny muted">{st.summary}</span></div>
      </div>
      {err && <div className="notice" role="alert" style={{ marginTop: 12 }}>{err}</div>}
      {busy && <div className="muted small" role="status" aria-live="polite" style={{ marginTop: 12 }}>{custom.trim() ? "Reading this pool from CoinGecko through the server proxy, then" : "Loading the stored series, then"} running the {mode === "wf" ? "walk-forward test and autopsy" : "backtest"} in your browser…</div>}
      {single && <div style={{ marginTop: 14 }}>
        <div className="notice">In-sample result: these parameters were picked by you, possibly after looking at this same history. Switch to walk-forward to see how the rule does when parameters are chosen only on the past.</div>
        <div className="grid g4" style={{ marginTop: 12 }}>
          <div className="card"><div className="label">Net (gross)</div><div className="stat"><Pct v={single.m.netReturnPct} /></div><div className="tiny muted">gross <Pct v={single.m.grossReturnPct} /> · buy&amp;hold <Pct v={single.m.buyHoldPct} /></div></div>
          <div className="card"><div className="label">Trades · win</div><div className="stat">{single.m.trades}</div><div className="tiny muted">win {num(single.m.winRatePct, 0)}% · PF {num(single.m.profitFactor)}</div></div>
          <div className="card"><div className="label">Sharpe · Sortino</div><div className="stat">{num(single.m.sharpe)}</div><div className="tiny muted">Sortino {num(single.m.sortino)} · exposure {num(single.m.exposurePct, 0)}%</div></div>
          <div className="card"><div className="label">Max DD · costs</div><div className="stat down">{num(single.m.maxDrawdownPct, 1)}%</div><div className="tiny muted">costs ${num(single.m.costUsd)}</div></div>
        </div>
        <div className="card" style={{ marginTop: 12 }}><EquityChart points={single.eq} /><EquityLegend /></div>
      </div>}
      {res && <div style={{ marginTop: 14 }}><ComboView c={res} /></div>}
    </div>
  );
}
