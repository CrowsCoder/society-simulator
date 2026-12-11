export function clamp(n: number, min: number, max: number): number {
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function mean(values: number[]): number {
  if (!values.length) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length % 2) return s[mid]!;
  return ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** Gini on non-negative values. Negative wealth is treated as zero. */
export function gini(values: number[]): number {
  const s = values.map((v) => (v > 0 ? v : 0)).sort((a, b) => a - b);
  const n = s.length;
  if (!n) return 0;
  let sum = 0;
  let weighted = 0;
  for (let i = 0; i < n; i++) {
    sum += s[i]!;
    weighted += (i + 1) * s[i]!;
  }
  if (sum <= 1e-9) return 0;
  const g = (2 * weighted) / (n * sum) - (n + 1) / n;
  return clamp(g, 0, 1);
}

export function hash01(n: number, salt: number): number {
  let x = Math.imul((n | 0) + salt * 101 + 1, 374761393);
  x = (x ^ (x >>> 13)) >>> 0;
  x = Math.imul(x, 1274126177) >>> 0;
  return (x >>> 0) / 4294967296;
}

export function years(ageMonths: number): number {
  return ageMonths / 12;
}

export function emptyGroup(): { ticks: number; happiness: number; income: number; wealth: number } {
  return { ticks: 0, happiness: 0, income: 0, wealth: 0 };
}

export interface TaxBand {
  up: number;
  rate: number;
}

export function taxFromBands(income: number, bands: TaxBand[]): { tax: number; marginal: number } {
  if (income <= 0) return { tax: 0, marginal: 0 };
  let tax = 0;
  let prev = 0;
  let marginal = 0;
  for (const band of bands) {
    const slice = Math.min(income, band.up) - prev;
    if (slice > 0) {
      tax += slice * band.rate;
      marginal = band.rate;
    }
    prev = band.up;
    if (income <= band.up) break;
  }
  return { tax, marginal };
}
