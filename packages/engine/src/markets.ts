import { aiMarketTilt } from "./ai.js";
import tape from "../data/markets.json" with { type: "json" };
import { hash01 } from "./stats.js";
import type { HistoryPoint, SimState, TapeSource } from "./types.js";
import { scenarioById, addMonths } from "./scenarios.js";

export type AssetId = "sp500" | "nasdaq" | "gold" | "silver" | "bitcoin";

export const ASSETS: { id: AssetId; label: string }[] = [
  { id: "sp500", label: "S&P 500" },
  { id: "nasdaq", label: "NASDAQ" },
  { id: "gold", label: "Gold" },
  { id: "silver", label: "Silver" },
  { id: "bitcoin", label: "Bitcoin" },
];

export interface Quote {
  sp500: number;
  nasdaq: number;
  gold: number;
  silver: number;
  bitcoin: number;
}

interface Row {
  d: string;
  sp500: number | null;
  nasdaq: number | null;
  gold: number | null;
  silver: number | null;
  bitcoin: number | null;
}

const rows = tape.monthly as Row[];
const byMonth = new Map(rows.map((row) => [row.d, row]));
const bundledMonths = rows.map((row) => row.d);

/** NASDAQ and Bitcoin from a gitignored local download. Empty unless installLocalTape ran. */
const localByMonth = new Map<string, { nasdaq?: number; bitcoin?: number }>();
let localMonths: string[] = [];

export const MARKET_SOURCES = tape.sources;
export const MARKET_AS_OF = tape.asOf;

const BUNDLED_SOURCE: Record<AssetId, TapeSource> = {
  sp500: "shiller",
  nasdaq: "synthetic",
  gold: "world-bank",
  silver: "world-bank",
  bitcoin: "synthetic",
};

/** Replace the in-memory NASDAQ and Bitcoin tape. Bundled gold, silver, and Shiller S&P stay. */
export function installLocalTape(entries: { d: string; nasdaq?: number | null; bitcoin?: number | null }[]): void {
  localByMonth.clear();
  for (const entry of entries) {
    if (!entry || typeof entry.d !== "string") continue;
    const next: { nasdaq?: number; bitcoin?: number } = {};
    if (typeof entry.nasdaq === "number" && entry.nasdaq > 0) next.nasdaq = entry.nasdaq;
    if (typeof entry.bitcoin === "number" && entry.bitcoin > 0) next.bitcoin = entry.bitcoin;
    if (next.nasdaq != null || next.bitcoin != null) localByMonth.set(entry.d, next);
  }
  localMonths = [...localByMonth.keys()].sort();
}

function carried(months: string[], ym: string, read: (month: string) => number | null | undefined): number | undefined {
  const index = months.findIndex((month) => month >= ym);
  const start = index === -1 ? months.length - 1 : index;
  for (let i = start; i >= 0; i--) {
    const month = months[i];
    if (!month || month > ym) continue;
    const value = read(month);
    if (typeof value === "number" && value > 0) return value;
  }
  return undefined;
}

export interface MarketLevel {
  prices: Quote;
  sources: Record<AssetId, TapeSource>;
}

/** Starting levels for a calendar month. Missing NASDAQ and Bitcoin stay at 100 and are marked synthetic. */
export function levelAt(ym: string): MarketLevel {
  const prices: Quote = { sp500: 100, nasdaq: 100, gold: 100, silver: 100, bitcoin: 100 };
  const sources: Record<AssetId, TapeSource> = { ...BUNDLED_SOURCE };
  for (const asset of ["sp500", "gold", "silver"] as const) {
    const value = carried(bundledMonths, ym, (month) => byMonth.get(month)?.[asset]);
    if (value != null) prices[asset] = value;
    else sources[asset] = "synthetic";
  }
  for (const asset of ["nasdaq", "bitcoin"] as const) {
    const value = carried(localMonths, ym, (month) => localByMonth.get(month)?.[asset]);
    if (value != null) {
      prices[asset] = value;
      sources[asset] = "local";
    }
  }
  return { prices, sources };
}

export function historicalQuote(ym: string): Quote {
  return levelAt(ym).prices;
}

export interface Candle {
  tick: number;
  /** Week inside the month, 0–3. */
  bar: number;
  /** Calendar day when a start month is known, otherwise a year-month label. */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Seeded activity from the bar's range. Not an exchange volume. */
  activity: number;
  policyRate: number;
}

/** Weekly bars inside each simulated month. The month still opens on the previous close and closes on the simulated print. */
export const BARS_PER_MONTH = 4;

const WEEKLY_SIGMA: Record<AssetId, number> = {
  sp500: 0.028,
  nasdaq: 0.038,
  gold: 0.032,
  silver: 0.05,
  bitcoin: 0.095,
};

const ASSET_SALT: Record<AssetId, number> = {
  sp500: 11,
  nasdaq: 23,
  gold: 37,
  silver: 41,
  bitcoin: 53,
};

function unit(seed: number, tick: number, bar: number, salt: number): number {
  const mixed = Math.imul(seed ^ (tick * 131 + bar + 1), 1103515245) + salt * 97;
  return hash01(mixed, salt + bar * 17 + 3);
}

function barDate(startDate: string, tick: number, bar: number): string {
  if (/^\d{4}-\d{2}$/.test(startDate)) {
    const month = addMonths(startDate, Math.max(0, tick - 1));
    const day = 1 + bar * 7;
    return `${month}-${day.toString().padStart(2, "0")}`;
  }
  return `tick ${tick} week ${bar + 1}`;
}

/**
 * Turn monthly simulated closes into weekly OHLC.
 *
 * The engine stores one price per month. Each month becomes four candles whose
 * opens and closes are a Brownian bridge from the previous close to this
 * month's close: the noise is seeded from the world seed, the tick, and the
 * asset, then shifted so the four log-steps sum to the month's return. Wicks
 * are a second seeded draw. The last weekly close is the simulated monthly
 * print exactly. Nothing here touches the main random stream, and the candles
 * are not extra historical data.
 */
export function buildCandles(input: {
  seed: number;
  asset: AssetId;
  startDate: string;
  points: { tick: number; close: number; policyRate?: number }[];
  barsPerMonth?: number;
}): Candle[] {
  const bars = input.barsPerMonth ?? BARS_PER_MONTH;
  const sigma = WEEKLY_SIGMA[input.asset];
  const salt = ASSET_SALT[input.asset];
  const candles: Candle[] = [];
  for (let index = 1; index < input.points.length; index++) {
    const prev = input.points[index - 1];
    const point = input.points[index];
    if (!prev || !point || !(prev.close > 0) || !(point.close > 0)) continue;
    const target = Math.log(point.close / prev.close);
    const raw: number[] = [];
    for (let bar = 0; bar < bars; bar++) raw.push((unit(input.seed, point.tick, bar, salt) * 2 - 1) * sigma);
    const mean = raw.reduce((sum, value) => sum + value, 0) / bars;
    let price = prev.close;
    for (let bar = 0; bar < bars; bar++) {
      const step = target / bars + (raw[bar]! - mean);
      const open = price;
      let close = open * Math.exp(step);
      if (bar === bars - 1) close = point.close;
      const up = unit(input.seed, point.tick, bar, salt + 3) * sigma * 0.7;
      const down = unit(input.seed, point.tick, bar, salt + 9) * sigma * 0.7;
      const high = Math.max(open, close) * Math.exp(up);
      const low = Math.max(0.01, Math.min(open, close) * Math.exp(-down));
      const activity = Math.max(high - low, Math.abs(close - open)) * (0.55 + unit(input.seed, point.tick, bar, salt + 21));
      candles.push({
        tick: point.tick,
        bar,
        date: barDate(input.startDate, point.tick, bar),
        open,
        high,
        low,
        close,
        activity,
        policyRate: point.policyRate ?? 0,
      });
      price = close;
    }
  }
  return candles;
}

export function actualQuote(ym: string): Partial<Quote> {
  const row = byMonth.get(ym);
  const quote: Partial<Quote> = {};
  if (row) {
    for (const asset of ["sp500", "gold", "silver"] as const) {
      const value = row[asset];
      if (typeof value === "number" && value > 0) quote[asset] = value;
    }
  }
  const extra = localByMonth.get(ym);
  if (extra?.nasdaq != null) quote.nasdaq = extra.nasdaq;
  if (extra?.bitcoin != null) quote.bitcoin = extra.bitcoin;
  return quote;
}

function noise(seed: number, tick: number, salt: number): number {
  return hash01(Math.imul(seed ^ (tick + 1), 1103515245) + salt * 97, salt + 11) * 2 - 1;
}

export function policyRateFor(state: Pick<SimState, "macro" | "shocks" | "finance">): number {
  const inflation = state.macro.inflationAnnual || 0;
  const unemployment = state.macro.unemployment || 0.05;
  const gap = unemployment - 0.045;
  let rate = 0.02 + 1.4 * (inflation - 0.02) - 0.9 * gap;
  if (state.shocks.some((shock) => shock.kind === "recession" || shock.kind === "pandemic")) rate -= 0.012;
  if ((state.finance?.crashMonths ?? 0) > 0) rate = Math.min(rate, 0.005);
  return clampRate(rate);
}

function clampRate(rate: number): number {
  if (rate < 0) return 0;
  if (rate > 0.22) return 0.22;
  return rate;
}

export interface ReturnInput {
  inflationAnnual: number;
  gdpGrowthMonthly: number;
  unemployment: number;
  policyRate: number;
  risk: number;
  moneyGrowth: number;
  noise: number;
  /** Earnings lift from AI adoption. Omitted means zero, which keeps older calls unchanged. */
  aiBoost?: number;
  /** Risk bid from an AI incident. Omitted means zero. */
  aiScare?: number;
}

/** Monthly asset returns from the macro state. Pure, so tests can pin the signs. */
export function assetReturns(input: ReturnInput): Quote {
  const realRate = input.policyRate - input.inflationAnnual;
  const boost = input.aiBoost ?? 0;
  const scare = input.aiScare ?? 0;
  const sp = 0.004 + input.gdpGrowthMonthly * 1.35 - realRate * 0.04 - input.risk * 0.055 + input.noise * 0.01 + boost * 0.01 - scare * 0.016;
  const nasdaq = sp * 1.3 + input.moneyGrowth * 0.15 - realRate * 0.03 + input.noise * 0.014 + boost * 0.014 - scare * 0.006;
  const gold = 0.002 + input.inflationAnnual * 0.035 + input.risk * 0.028 - realRate * 0.025 + input.noise * 0.006 + scare * 0.024 - boost * 0.004;
  const silver = gold * 0.72 + sp * 0.4 + input.noise * 0.01;
  const bitcoin = 0.01 + sp * 1.7 + input.moneyGrowth * 0.8 - realRate * 0.05 + input.noise * 0.045 + boost * 0.01 + scare * 0.008;
  return { sp500: sp, nasdaq, gold, silver, bitcoin };
}

export function blankFinance(state: SimState): NonNullable<SimState["finance"]> {
  const indexed = state.config.mode !== "forward" && state.config.mode !== "backtest";
  const level = indexed
    ? {
        prices: { sp500: 100, nasdaq: 100, gold: 100, silver: 100, bitcoin: 100 },
        sources: { sp500: "index", nasdaq: "index", gold: "index", silver: "index", bitcoin: "index" } as Record<AssetId, TapeSource>,
      }
    : levelAt(state.config.startDate || "2026-01");
  return {
    policyRate: 0.04,
    moneyIndex: 100,
    credit: 0,
    bankSolvency: 0.8,
    risk: 0.1,
    crashMonths: 0,
    markets: level.prices,
    sources: level.sources,
  };
}

export function updateFinance(state: SimState): void {
  if (!state.finance) state.finance = blankFinance(state);
  const finance = state.finance;
  const scenario = scenarioById(state.config.scenarioId);
  if (scenario && scenario.crashTicks.includes(state.tick)) finance.crashMonths = Math.max(finance.crashMonths, 6);
  const shockRisk =
    (state.shocks.some((shock) => shock.kind === "recession") ? 0.55 : 0) +
    (state.shocks.some((shock) => shock.kind === "pandemic") ? 0.4 : 0) +
    (state.shocks.some((shock) => shock.kind === "war") ? 0.7 : 0) +
    (state.shocks.some((shock) => shock.kind === "disaster") ? 0.25 : 0) +
    (finance.crashMonths > 0 ? 0.85 : 0);
  finance.risk = Math.min(1.4, shockRisk + Math.max(0, state.macro.unemployment - 0.05) * 1.4 + (1 - finance.bankSolvency) * 0.3);
  finance.policyRate = state.config.financialSystem ? policyRateFor(state) : finance.policyRate;
  const print = scenario?.moneyPrint ?? 0;
  const moneyGrowth = 0.002 + Math.max(0, 0.04 - finance.policyRate) * 0.12 + print;
  finance.moneyIndex *= 1 + moneyGrowth;
  if (print > 0.2) state.priceLevel *= 1 + print * 0.35;
  let debtors = 0;
  let debt = 0;
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    if (agent.wealth < 0) {
      debtors++;
      debt += -agent.wealth;
    }
  }
  finance.credit = debt;
  const recession = state.shocks.some((shock) => shock.kind === "recession") ? 0.04 : 0;
  finance.bankSolvency = Math.max(0.15, Math.min(0.98, finance.bankSolvency * 0.98 + 0.02 * (0.86 - recession - Math.max(0, state.macro.unemployment - 0.06))));
  const prevGdp = state.prevRealGdpPc || state.macro.gdpPerCapita || 1;
  const gdpGrowth = state.macro.gdpPerCapita > 0 ? state.macro.gdpPerCapita / prevGdp - 1 : 0;
  if (state.tick > 0) {
    const returns = assetReturns({
      inflationAnnual: state.macro.inflationAnnual,
      gdpGrowthMonthly: gdpGrowth,
      unemployment: state.macro.unemployment,
      policyRate: finance.policyRate,
      risk: finance.risk,
      moneyGrowth,
      noise: noise(state.config.seed, state.tick, 4),
      ...aiMarketTilt(state),
    });
    for (const asset of ASSETS) {
      const next = finance.markets[asset.id] * (1 + returns[asset.id]);
      finance.markets[asset.id] = next > 0.01 ? next : 0.01;
    }
  }
  if (finance.crashMonths > 0) finance.crashMonths -= 1;
  state.courtBacklog = (state.courtBacklog ?? 0) * (0.92 - state.policy.policing * 0.05) + state.monthCrimes * (1.3 - state.policy.policing);
  state.macro.sp500 = finance.markets.sp500;
  state.macro.nasdaq = finance.markets.nasdaq;
  state.macro.gold = finance.markets.gold;
  state.macro.silver = finance.markets.silver;
  state.macro.bitcoin = finance.markets.bitcoin;
  state.macro.policyRate = finance.policyRate;
}

export interface RealismScore {
  score: number;
  notes: string[];
  series: {
    asset: AssetId | "unemployment" | "inflation";
    label: string;
    sim: number[];
    actual: number[];
    labels: string[];
  }[];
}

function rebase(values: number[]): number[] {
  const first = values.find((value) => value > 0) ?? 1;
  return values.map((value) => (value > 0 ? (value / first) * 100 : 100));
}

export function scoreBacktest(state: SimState, history: HistoryPoint[]): RealismScore {
  const scenario = scenarioById(state.config.scenarioId);
  const notes: string[] = [];
  const series: RealismScore["series"] = [];
  if (!scenario) {
    return { score: 0, notes: ["This run is not a backtest."], series };
  }
  const errors: number[] = [];
  for (const asset of ASSETS) {
    const sim: number[] = [];
    const actual: number[] = [];
    const labels: string[] = [];
    for (let tick = 0; tick < history.length && tick <= scenario.months; tick++) {
      const month = addMonths(scenario.start, tick);
      const point = history[tick];
      const tape = actualQuote(month);
      const simValue = point?.[asset.id];
      const act = tape[asset.id];
      if (simValue == null || act == null) continue;
      sim.push(simValue);
      actual.push(act);
      labels.push(month);
    }
    if (sim.length >= 3) {
      const simIndex = rebase(sim);
      const actIndex = rebase(actual);
      let err = 0;
      for (let i = 0; i < simIndex.length; i++) err += Math.abs(Math.log(simIndex[i]! / actIndex[i]!));
      errors.push(err / simIndex.length);
      series.push({ asset: asset.id, label: asset.label, sim: simIndex, actual: actIndex, labels });
    } else if (asset.id === "nasdaq" || asset.id === "bitcoin") {
      notes.push(`${asset.label} has no bundled recorded prices. The candles are a synthetic path until npm run fetch-data writes a local tape. That file stays off git.`);
    } else {
      notes.push(`${asset.label} has too little overlapping history in this window to score.`);
    }
  }
  const unempSim: number[] = [];
  const unempAct: number[] = [];
  const unempLabels: string[] = [];
  const infSim: number[] = [];
  const infAct: number[] = [];
  const infLabels: string[] = [];
  for (const point of scenario.actual) {
    const tick = monthsBetween(scenario.start, point.month);
    const simPoint = history[tick];
    if (!simPoint) continue;
    if (point.unemployment != null) {
      unempSim.push(simPoint.unemployment);
      unempAct.push(point.unemployment);
      unempLabels.push(point.month);
      errors.push(Math.abs(simPoint.unemployment - point.unemployment) / 0.08);
    }
    if (point.inflation != null && !scenario.inflationDriven) {
      infSim.push(simPoint.inflationAnnual);
      infAct.push(point.inflation);
      infLabels.push(point.month);
      errors.push(Math.abs(simPoint.inflationAnnual - point.inflation) / 0.06);
    }
  }
  if (unempSim.length) series.push({ asset: "unemployment", label: "Unemployment", sim: unempSim.map((v) => v * 100), actual: unempAct.map((v) => v * 100), labels: unempLabels });
  if (infSim.length) series.push({ asset: "inflation", label: "Inflation %", sim: infSim.map((v) => v * 100), actual: infAct.map((v) => v * 100), labels: infLabels });
  if (scenario.inflationDriven) notes.push("Inflation is imposed by the historical money impulse, so it is not part of the score.");
  const mean = errors.length ? errors.reduce((sum, value) => sum + value, 0) / errors.length : 1;
  const score = Math.round(100 * Math.exp(-mean));
  notes.unshift(`${scenario.name}: realism ${score} out of 100. Lower means the paths diverged. This is a stylized model, not a fitted econometric replica.`);
  return { score: Math.max(0, Math.min(100, score)), notes, series };
}

function monthsBetween(start: string, end: string): number {
  const [ys, ms] = start.split("-").map(Number);
  const [ye, me] = end.split("-").map(Number);
  return (ye! * 12 + (me! - 1)) - (ys! * 12 + (ms! - 1));
}
