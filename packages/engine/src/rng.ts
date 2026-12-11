export interface Rng {
  next(): number;
  state(): number;
  int(max: number): number;
  chance(p: number): boolean;
  range(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  gaussian(mean: number, sd: number): number;
}

/** Mulberry32. Restoring `state()` and calling next() continues the same stream. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    state: () => a,
    int(max: number) {
      if (max <= 1) return 0;
      return Math.floor(next() * max);
    },
    chance(p: number) {
      if (p <= 0) return false;
      if (p >= 1) return true;
      return next() < p;
    },
    range(min: number, max: number) {
      return min + next() * (max - min);
    },
    pick(items) {
      return items[Math.floor(next() * items.length)]!;
    },
    gaussian(mean: number, sd: number) {
      const u1 = Math.max(next(), 1e-9);
      const u2 = next();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
      return mean + z * sd;
    },
  };
}

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const s = Math.abs(Math.floor(seed)) % 2147483647;
  return s === 0 ? 1 : s;
}
