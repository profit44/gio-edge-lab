/**
 * Causal indicators: value[i] depends only on input[0..i]. Undefined during warm-up (NaN).
 * tests/bias.test.ts perturbs future values and asserts earlier outputs do not change.
 */
export function sma(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN); let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
export function rollingStd(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN);
  for (let i = n - 1; i < x.length; i++) {
    let m = 0; for (let k = i - n + 1; k <= i; k++) m += x[k]; m /= n;
    let v = 0; for (let k = i - n + 1; k <= i; k++) v += (x[k] - m) ** 2;
    out[i] = Math.sqrt(v / (n - 1));
  }
  return out;
}
/** Highest value over the n bars BEFORE i (excludes bar i itself). */
export function priorMax(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN);
  for (let i = n; i < x.length; i++) { let m = -Infinity; for (let k = i - n; k < i; k++) if (x[k] > m) m = x[k]; out[i] = m; }
  return out;
}
export function priorMin(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN);
  for (let i = n; i < x.length; i++) { let m = Infinity; for (let k = i - n; k < i; k++) if (x[k] < m) m = x[k]; out[i] = m; }
  return out;
}
export function priorMean(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN);
  for (let i = n; i < x.length; i++) { let s = 0; for (let k = i - n; k < i; k++) s += x[k]; out[i] = s / n; }
  return out;
}
export function rateOfChange(x: number[], n: number): number[] {
  const out = new Array(x.length).fill(NaN);
  for (let i = n; i < x.length; i++) out[i] = x[i] / x[i - n] - 1;
  return out;
}
export function logReturns(c: number[]): number[] {
  const out = new Array(c.length).fill(NaN);
  for (let i = 1; i < c.length; i++) out[i] = Math.log(c[i] / c[i - 1]);
  return out;
}
/** Trailing per-bar volatility (stdev of log returns over n bars ending at i). */
export function trailingVol(c: number[], n: number): number[] {
  const r = logReturns(c); const out = new Array(c.length).fill(NaN);
  for (let i = n; i < c.length; i++) {
    let m = 0; for (let k = i - n + 1; k <= i; k++) m += r[k]; m /= n;
    let v = 0; for (let k = i - n + 1; k <= i; k++) v += (r[k] - m) ** 2;
    out[i] = Math.sqrt(v / (n - 1));
  }
  return out;
}
