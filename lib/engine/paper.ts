import type { Bar } from "../types";
import { STRATEGIES, type StrategyId, type Params } from "./strategies";
import { backtest } from "./backtest";
import { DEFAULT_COSTS, type CostModel } from "./costs";

export interface PaperBook { id: string; pool: string; poolName: string; strategy: StrategyId; params: Params; sizeUsd: number; costs: CostModel; verdictAtRegistration: string; quoteReserveUsd: number | null }
export interface Registry { v: 1; createdAt: string; startT: number; note: string; books: PaperBook[] }
export interface LedgerEvent { book: string; type: "entry" | "exit" | "revision"; barT: number; price: number; pnlUsd?: number; recordedAt: string; note?: string }
export interface BookState { id: string; bars: number; lastBarT: number | null; trades: number; realizedUsd: number; unrealizedUsd: number; open: null | { entryT: number; entryFill: number; markPx: number; unrealizedUsd: number } }

/**
 * Forward paper trading with parameters frozen in the registry (hash anchored on Solana devnet when registered).
 * Only bars that opened at or after registry.startT can trigger decisions; earlier bars only warm up indicators.
 * Recomputing from stored bars each run is deterministic; the ledger is append-only and stamped with recordedAt,
 * so anyone can see when each fill first appeared. If CoinGecko later revises a bar, a "revision" event is appended.
 */
export function stepBook(book: PaperBook, bars: Bar[], startT: number): { state: BookState; events: Omit<LedgerEvent, "recordedAt">[] } {
  const strat = STRATEGIES[book.strategy];
  const startIdx = bars.findIndex((b) => b.t >= startT);
  const empty: BookState = { id: book.id, bars: 0, lastBarT: bars.at(-1)?.t ?? null, trades: 0, realizedUsd: 0, unrealizedUsd: 0, open: null };
  if (startIdx < 1 || bars.length - startIdx < 1) return { state: empty, events: [] };
  const r = backtest(bars, strat, book.params, { sizeUsd: book.sizeUsd, costs: book.costs ?? DEFAULT_COSTS, start: startIdx, end: bars.length, quoteReserveNowUsd: book.quoteReserveUsd, forceClose: false });
  const events: Omit<LedgerEvent, "recordedAt">[] = [];
  for (const t of r.trades) { events.push({ book: book.id, type: "entry", barT: t.entryT, price: t.entryFill }); events.push({ book: book.id, type: "exit", barT: t.exitT, price: t.exitFill, pnlUsd: t.netPnlUsd }); }
  if (r.openPosition) events.push({ book: book.id, type: "entry", barT: r.openPosition.entryT, price: r.openPosition.entryFill });
  return { state: { id: book.id, bars: bars.length - startIdx, lastBarT: bars.at(-1)!.t, trades: r.trades.length, realizedUsd: r.trades.reduce((s, t) => s + t.netPnlUsd, 0), unrealizedUsd: r.openPosition?.unrealizedUsd ?? 0, open: r.openPosition ? { entryT: r.openPosition.entryT, entryFill: r.openPosition.entryFill, markPx: r.openPosition.markPx, unrealizedUsd: r.openPosition.unrealizedUsd } : null }, events };
}

/** Append events not yet in the ledger; flag price revisions (>0.5%) instead of rewriting history. */
export function appendLedger(ledger: LedgerEvent[], fresh: Omit<LedgerEvent, "recordedAt">[], now: string): { ledger: LedgerEvent[]; added: LedgerEvent[] } {
  const key = (e: { book: string; type: string; barT: number }) => `${e.book}|${e.type}|${e.barT}`;
  const have = new Map(ledger.filter((e) => e.type !== "revision").map((e) => [key(e), e] as const));
  const added: LedgerEvent[] = [];
  for (const e of fresh) {
    const old = have.get(key(e));
    if (!old) { const ne = { ...e, recordedAt: now }; added.push(ne); have.set(key(e), ne); }
    else if (Math.abs(old.price - e.price) / old.price > 0.005 && !ledger.some((x) => x.type === "revision" && x.book === e.book && x.barT === e.barT && Math.abs(x.price - e.price) / e.price < 1e-9)) {
      added.push({ book: e.book, type: "revision", barT: e.barT, price: e.price, recordedAt: now, note: `${e.type} price recomputed from revised CoinGecko bar: was ${old.price}` });
    }
  }
  return { ledger: [...ledger, ...added], added };
}
