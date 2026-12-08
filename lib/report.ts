import { createHash } from "node:crypto";

/** Deterministic JSON (sorted keys) so a report hash can be recomputed by anyone. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  const o = v as Record<string, unknown>;
  return "{" + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(o[k])).join(",") + "}";
}
export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");
export const reportHash = (report: unknown) => sha256Hex(canonicalJson(report));
export const memoText = (reportId: string, hash: string) => `gio-edge-lab:v1:${reportId}:${hash}`;

export interface Claim { id: string; kind: "study" | "survivorship" | "paper" | "registry" | "coverage" | "autopsy"; text: string; evidence: Record<string, unknown> }
export interface Report { id: string; t: string; title: string; methodVersion: string; claims: Claim[]; sources: { endpoint: string; fetchedAt: string; status: number }[]; disclaimer: string }
export const METHOD_VERSION = "edge-lab-method-1.0";
