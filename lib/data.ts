import "server-only";
import type { ComboResult } from "./engine/analyze";
import type { PoolMeta, SeriesFile, DataQuality } from "./types";
import type { Registry, LedgerEvent, BookState } from "./engine/paper";
import type { Report } from "./report";
import type { CohortResult } from "./engine/cohort";

export const DATA_BASE = process.env.DATA_BASE_URL ?? "https://raw.githubusercontent.com/profit44/gio-edge-lab/data";
export const REPO_URL = "https://github.com/profit44/gio-edge-lab";
export const DATA_BRANCH_URL = "https://github.com/profit44/gio-edge-lab/tree/data";

export async function getData<T>(path: string, revalidate = 300): Promise<T | null> {
  try { const r = await fetch(`${DATA_BASE}/${path}`, { next: { revalidate } }); if (!r.ok) return null; return (await r.json()) as T; } catch { return null; }
}
export interface SummaryRow { pool: string; name: string; dex: string; cohort: string; status: string; strategy: string; verdict: string; cause: string; headline: string; oosNetPct: number | null; oosGrossPct: number | null; oosTrades: number; oosSharpe: number | null; maxDdPct: number | null; buyHoldPct: number | null; fullBestPct: number | null; wfe: number | null }
export interface Summary { v: 1; computedAt: string; runtimeMs: number; sizeUsd: number; universe: { established: number; launch: number; updatedAt: string }; combos: number; verdicts: { verdict: string; n: number }[]; causes: { cause: string; n: number }[]; naiveVsWalkForward: { combos: number; meanFullSampleBestPct: number; meanWalkForwardPct: number; medianFullSampleBestPct: number; medianWalkForwardPct: number; naiveProfitable: number; wfProfitable: number }; grossVsNet: { grossProfitable: number; netProfitable: number }; rows: SummaryRow[] }
export interface Universe { v: 1; updatedAt: string; launchCohort: { frozenAt: string; selection: string; createdFrom: string | null; createdTo: string | null; pools: PoolMeta[] }; established: { selection: string; pools: PoolMeta[] } }
export interface SurvivorshipFile { launchCohort: { frozenAt: string; selection: string; createdFrom: string | null; createdTo: string | null; size: number; dead: number; lifeHoursMedian: number | null }; results: { launch: CohortResult; established: CohortResult }[] }
export interface PaperState { v: 1; updatedAt: string; registryHash: string; startT: number; totals: { realizedUsd: number; unrealizedUsd: number; trades: number; open: number; barsSinceStart: number }; books: BookState[] }
export interface ReportIndexRow { id: string; t: string; title: string; hash: string; claims: number; anchor: null | { cluster: string; signature: string; memo: string; signer: string; slot: number | null; at: string } }

export const getSummary = () => getData<Summary>("study/summary.json");
export const getUniverse = () => getData<Universe>("universe.json");
export const getSurvivorship = () => getData<SurvivorshipFile>("study/survivorship.json");
export const getCombos = (pool: string) => (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool) ? getData<{ pool: PoolMeta; quality: DataQuality; combos: ComboResult[] }>(`study/combos/${pool}.json`) : Promise.resolve(null));
export const getSeries = (pool: string) => (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool) ? getData<SeriesFile>(`series/${pool}.json`) : Promise.resolve(null));
export const getSol = () => getData<{ prices: [number, number][] }>("sol.json");
export const getRegistry = () => getData<Registry>("paper/registry.json", 3600);
export const getPaperState = () => getData<PaperState>("paper/state.json", 300);
export const getLedger = () => getData<LedgerEvent[]>("paper/ledger.json", 300);
export const getReportIndex = () => getData<ReportIndexRow[]>("reports/index.json", 300);
export const getReport = (id: string) => (/^el-\d{12}$/.test(id) ? getData<Report>(`reports/${id}.json`, 3600) : Promise.resolve(null));
export const getRuns = () => getData<{ at: string; mode: string; calls: number; failed: number; endpoints: string[] }[]>("state/runs.json", 300);
