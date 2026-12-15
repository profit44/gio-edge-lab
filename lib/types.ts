/** Shared types. All timestamps are unix seconds (UTC) unless the field name says ISO. */
export interface Bar { t: number; o: number; h: number; l: number; c: number; v: number }
export type Timeframe = "hour" | "minute15" | "minute5";
export const BAR_SECONDS: Record<Timeframe, number> = { hour: 3600, minute15: 900, minute5: 300 };
export const BARS_PER_YEAR: Record<Timeframe, number> = { hour: 8760, minute15: 35040, minute5: 105120 };

export type Cohort = "established" | "launch" | "custom";
/** Human label for a cohort. "custom" = a pool pasted into the Lab and read live from CoinGecko; it belongs to neither study cohort. */
export const COHORT_LABEL: Record<Cohort, string> = { established: "established cohort", launch: "launch cohort", custom: "custom pool (live CoinGecko)" };
export type PoolStatus = "alive" | "thin" | "dead";

export interface PoolMeta {
  address: string; name: string; dex: string;
  base: string; baseSymbol: string; quote: string; quoteSymbol: string;
  createdAt: string | null;
  /** Liquidity (USD) reported by CoinGecko at collection time. */
  reserveUsd: number | null;
  /** Quote-side liquidity (USD) from include_composition, when CoinGecko returns it. */
  quoteReserveUsd: number | null;
  feePct: number | null;
  volume24hUsd: number | null;
  cohort: Cohort;
  status: PoolStatus;
  reserveAt: string;
  /** Read-only Solana mainnet check of the pool account (owner program), when collected. */
  onchain?: { owner: string | null; program: string | null; exists: boolean; slot: number | null; checkedAt: string };
}

export interface DataQuality { bars: number; clampedWicks: number; droppedBars: number; gaps: number; firstT: number | null; lastT: number | null }

export interface SeriesFile { v: 1; pool: PoolMeta; timeframe: Timeframe; bars: [number, number, number, number, number, number][]; fetchedAt: string; endpoint: string; quality: DataQuality }

export interface SourceRecord { endpoint: string; fetchedAt: string; status: number; ms: number; cached?: boolean }
