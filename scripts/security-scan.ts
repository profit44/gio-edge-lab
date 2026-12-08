/**
 * Secret scan over tracked files (git ls-files) and the data branch checkout if present.
 * Prints only file names and pattern names, never matched values.
 */
import { execSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const patterns: [string, RegExp][] = [
  ["coingecko-key-like", /CG-[A-Za-z0-9]{20,}/],
  ["github-token", /gh[pousr]_[A-Za-z0-9]{30,}/],
  ["private-key-pem", /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/],
  ["solana-secret-key-array", /\[\s*\d{1,3}(\s*,\s*\d{1,3}){63}\s*\]/],
  ["vercel-token", /vercel_[A-Za-z0-9]{20,}/i],
];
const live = [process.env.COINGECKO_API_KEY, process.env.DEVNET_SECRET_KEY].filter((x): x is string => !!x && x.length > 8);
function scan(root: string, files: string[]) {
  let hits = 0;
  for (const f of files) {
    const p = join(root, f); if (!existsSync(p) || statSync(p).size > 5_000_000) continue;
    const s = readFileSync(p, "utf8");
    for (const [name, re] of patterns) if (re.test(s)) { hits++; console.log(`[scan] ${name} in ${f}`); }
    for (const v of live) if (s.includes(v)) { hits++; console.log(`[scan] a configured secret value appears in ${f}`); }
  }
  return hits;
}
let hits = scan(".", execSync("git ls-files", { encoding: "utf8" }).trim().split("\n"));
if (existsSync("store/.git")) hits += scan("store", execSync("git -C store ls-files", { encoding: "utf8" }).trim().split("\n"));
console.log(`[scan] ${hits === 0 ? "clean" : hits + " finding(s)"} (live secret values checked: ${live.length})`);
process.exit(hits ? 1 : 0);
