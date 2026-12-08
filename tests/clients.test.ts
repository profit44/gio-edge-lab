import { describe, it, expect, beforeEach } from "vitest";
import { cg, sourceLog, isSolanaAddress } from "../lib/cg/client";

describe("CoinGecko client", () => {
  beforeEach(() => { process.env.COINGECKO_API_KEY = "test-key-not-real"; sourceLog.length = 0; });
  it("retries 429 honouring Retry-After, then caches", async () => {
    let n = 0;
    const f = (async () => { n++; return n === 1 ? new Response("", { status: 429, headers: { "retry-after": "0" } }) : new Response(JSON.stringify({ ok: 1 }), { status: 200 }); }) as unknown as typeof fetch;
    expect(await cg("/t1", { fetchImpl: f })).toEqual({ ok: 1 });
    expect(await cg("/t1", { fetchImpl: f })).toEqual({ ok: 1 });
    expect(n).toBe(2);
    expect(sourceLog.at(-1)!.cached).toBe(true);
  });
  it("fails fast on 404 and refuses to run without a key", async () => {
    const f = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(cg("/t404", { fetchImpl: f })).rejects.toThrow(/404/);
    delete process.env.COINGECKO_API_KEY;
    await expect(cg("/t2")).rejects.toThrow(/not configured/);
  });
  it("never writes the key into the source log", async () => {
    const f = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await cg("/t3", { fetchImpl: f });
    expect(JSON.stringify(sourceLog)).not.toContain("test-key-not-real");
  });
  it("validates Solana addresses before they reach an upstream URL", () => {
    expect(isSolanaAddress("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isSolanaAddress("../../etc/passwd")).toBe(false);
    expect(isSolanaAddress("0OIl")).toBe(false);
  });
});
