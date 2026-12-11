import { makeConfig } from "./config.js";
import { run } from "./model.js";
import type { AssetId } from "./markets.js";
import { ASSETS } from "./markets.js";
import type { HistoryPoint, SimConfig } from "./types.js";

export interface Band {
  metric: string;
  p10: number[];
  p50: number[];
  p90: number[];
}

export interface EnsembleResult {
  seeds: number[];
  months: number;
  population: number;
  bands: Band[];
  end: { metric: string; p10: number; p50: number; p90: number }[];
}

export interface SensitivityRow {
  setting: string;
  low: string;
  high: string;
  deltaHappiness: number;
  deltaGini: number;
  deltaUnemployment: number;
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[index] ?? 0;
}

function column(paths: HistoryPoint[][], pick: (point: HistoryPoint) => number, month: number): number[] {
  return paths.map((path) => pick(path[Math.min(month, path.length - 1)]!)).sort((a, b) => a - b);
}

export function runMonteCarlo(config: SimConfig, options?: { seeds?: number; months?: number }): EnsembleResult {
  const count = Math.max(4, Math.min(50, options?.seeds ?? 24));
  const months = Math.max(6, Math.min(120, options?.months ?? Math.min(config.years * 12, 72)));
  const population = Math.min(config.population, 220);
  const seeds: number[] = [];
  const paths: HistoryPoint[][] = [];
  for (let i = 0; i < count; i++) {
    const seed = ((config.seed + i * 9973) % 2147483646) || 1;
    seeds.push(seed);
    const next = makeConfig({
      ...config,
      seed,
      population,
      years: Math.ceil(months / 12) + 1,
      openEnded: false,
      mode: config.mode,
      calibrationId: config.calibrationId,
      scenarioId: null,
      socialNetworks: config.socialNetworks,
      households: config.households,
      financialSystem: config.financialSystem,
      startDate: config.startDate,
    });
    next.scenarioId = null;
    const result = run(next, months);
    paths.push(result.history);
  }
  const picks: { metric: string; pick: (point: HistoryPoint) => number }[] = [
    { metric: "Income index", pick: (point) => point.gdpIndex },
    { metric: "Unemployment", pick: (point) => point.unemployment * 100 },
    { metric: "Gini", pick: (point) => point.gini },
    { metric: "Happiness", pick: (point) => point.happiness },
    { metric: "S&P 500", pick: (point) => point.sp500 },
    { metric: "NASDAQ", pick: (point) => point.nasdaq },
    { metric: "Gold", pick: (point) => point.gold },
    { metric: "Silver", pick: (point) => point.silver },
    { metric: "Bitcoin", pick: (point) => point.bitcoin },
  ];
  const length = Math.max(...paths.map((path) => path.length));
  const bands: Band[] = picks.map((spec) => {
    const p10: number[] = [];
    const p50: number[] = [];
    const p90: number[] = [];
    for (let month = 0; month < length; month++) {
      const values = column(paths, spec.pick, month);
      p10.push(quantile(values, 0.1));
      p50.push(quantile(values, 0.5));
      p90.push(quantile(values, 0.9));
    }
    return { metric: spec.metric, p10, p50, p90 };
  });
  const end = bands.map((band) => ({
    metric: band.metric,
    p10: band.p10[band.p10.length - 1] ?? 0,
    p50: band.p50[band.p50.length - 1] ?? 0,
    p90: band.p90[band.p90.length - 1] ?? 0,
  }));
  return { seeds, months, population, bands, end };
}

function endMetric(config: SimConfig, months: number, pick: (point: HistoryPoint) => number): number {
  const result = run(makeConfig({ ...config, years: Math.ceil(months / 12) + 1 }), months);
  const last = result.history[result.history.length - 1]!;
  return pick(last);
}

export function sensitivity(config: SimConfig): SensitivityRow[] {
  const months = 18;
  const baseHappy = endMetric(config, months, (point) => point.happiness);
  const baseGini = endMetric(config, months, (point) => point.gini);
  const baseUnemp = endMetric(config, months, (point) => point.unemployment);
  const levers: { setting: string; low: SimConfig; high: SimConfig; lowLabel: string; highLabel: string }[] = [
    {
      setting: "Income tax",
      low: makeConfig({ ...config, taxation: { ...config.taxation, incomeRate: Math.max(0, config.taxation.incomeRate - 0.12) } }),
      high: makeConfig({ ...config, taxation: { ...config.taxation, incomeRate: Math.min(0.65, config.taxation.incomeRate + 0.12) } }),
      lowLabel: "lower",
      highLabel: "higher",
    },
    {
      setting: "Welfare",
      low: makeConfig({ ...config, policies: { ...config.policies, welfare: Math.max(0, config.policies.welfare - 0.2) } }),
      high: makeConfig({ ...config, policies: { ...config.policies, welfare: Math.min(1, config.policies.welfare + 0.2) } }),
      lowLabel: "thinner",
      highLabel: "thicker",
    },
    {
      setting: "Policing",
      low: makeConfig({ ...config, policies: { ...config.policies, policing: Math.max(0, config.policies.policing - 0.25) } }),
      high: makeConfig({ ...config, policies: { ...config.policies, policing: Math.min(1, config.policies.policing + 0.25) } }),
      lowLabel: "lighter",
      highLabel: "heavier",
    },
    {
      setting: "Healthcare",
      low: makeConfig({ ...config, policies: { ...config.policies, healthcare: Math.max(0, config.policies.healthcare - 0.25) } }),
      high: makeConfig({ ...config, policies: { ...config.policies, healthcare: Math.min(1, config.policies.healthcare + 0.25) } }),
      lowLabel: "thinner",
      highLabel: "thicker",
    },
  ];
  return levers
    .map((lever) => {
      const highHappy = endMetric(lever.high, months, (point) => point.happiness);
      const lowHappy = endMetric(lever.low, months, (point) => point.happiness);
      const highGini = endMetric(lever.high, months, (point) => point.gini);
      const lowGini = endMetric(lever.low, months, (point) => point.gini);
      const highUnemp = endMetric(lever.high, months, (point) => point.unemployment);
      const lowUnemp = endMetric(lever.low, months, (point) => point.unemployment);
      return {
        setting: lever.setting,
        low: lever.lowLabel,
        high: lever.highLabel,
        deltaHappiness: highHappy - lowHappy,
        deltaGini: highGini - lowGini,
        deltaUnemployment: highUnemp - lowUnemp,
        span: Math.abs(highHappy - lowHappy) + Math.abs(highGini - lowGini) * 40 + Math.abs(highUnemp - lowUnemp) * 30,
      };
    })
    .sort((a, b) => b.span - a.span)
    .map(({ span: _span, ...row }) => row);
}

export function assetDrift(history: HistoryPoint[], asset: AssetId): number {
  const first = history[0]?.[asset] ?? 0;
  const last = history[history.length - 1]?.[asset] ?? 0;
  if (first <= 0) return 0;
  return last / first - 1;
}

void ASSETS;
