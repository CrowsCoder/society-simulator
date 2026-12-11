import { makeConfig } from "./config.js";
import type { ShockKind, SimConfig } from "./types.js";

export interface ActualPoint {
  /** YYYY-MM */
  month: string;
  unemployment?: number;
  /** CPI year-over-year, as a fraction (0.07 = 7%). */
  inflation?: number;
}

export interface ScenarioShock {
  /** Sim tick when it starts. Tick 1 is the first month after the start date. */
  tick: number;
  type: ShockKind;
  severity: number;
  months: number;
}

export interface Scenario {
  id: string;
  name: string;
  summary: string;
  start: string;
  months: number;
  calibrationId: string;
  shocks: ScenarioShock[];
  /** Extra market-crash months, counted down by the finance layer. */
  crashTicks: number[];
  /** Monthly money-supply impulse on top of the central bank, as a fraction. */
  moneyPrint: number;
  /**
   * When true, the score does not grade inflation, because the printing press
   * is an imposed historical fact rather than a prediction.
   */
  inflationDriven: boolean;
  actual: ActualPoint[];
  sources: string;
}

export const SCENARIOS: Scenario[] = [
  {
    id: "gfc-2008",
    name: "2008 financial crisis",
    summary: "From September 2008 through the unemployment peak and the first year of recovery. Credit breaks, then the labor market.",
    start: "2008-09",
    months: 28,
    calibrationId: "usa-2007",
    shocks: [{ tick: 1, type: "recession", severity: 0.92, months: 16 }],
    crashTicks: [1],
    moneyPrint: 0.004,
    inflationDriven: false,
    actual: [
      { month: "2008-09", unemployment: 0.061, inflation: 0.049 },
      { month: "2008-12", unemployment: 0.073, inflation: 0.001 },
      { month: "2009-06", unemployment: 0.095, inflation: -0.014 },
      { month: "2009-10", unemployment: 0.1, inflation: -0.002 },
      { month: "2010-06", unemployment: 0.094, inflation: 0.011 },
      { month: "2010-12", unemployment: 0.093, inflation: 0.015 },
    ],
    sources: "BLS LNS14000000 unemployment and BLS CPI-U year-over-year at the months listed. Asset paths are the bundled monthly closes.",
  },
  {
    id: "stagflation-1973",
    name: "1970s stagflation",
    summary: "The oil shock from late 1973. Prices rise, real output stalls, gold is the asset that likes the mess.",
    start: "1973-10",
    months: 24,
    calibrationId: "usa-2007",
    shocks: [
      { tick: 1, type: "disaster", severity: 0.72, months: 4 },
      { tick: 2, type: "recession", severity: 0.7, months: 16 },
    ],
    crashTicks: [],
    moneyPrint: 0.006,
    inflationDriven: false,
    actual: [
      { month: "1973-12", unemployment: 0.049, inflation: 0.087 },
      { month: "1974-06", unemployment: 0.054, inflation: 0.11 },
      { month: "1974-12", unemployment: 0.071, inflation: 0.123 },
      { month: "1975-05", unemployment: 0.09, inflation: 0.094 },
      { month: "1975-12", unemployment: 0.083, inflation: 0.069 },
    ],
    sources: "BLS unemployment and CPI-U year-over-year, 1973–1975, rounded to the published percent. Gold is the bundled monthly series.",
  },
  {
    id: "hyperinflation-1923",
    name: "Hyperinflation, 1922–23",
    summary: "A printing press, not a forecast. The price level is pushed by an imposed money impulse of the kind that unhinged the German mark. The score grades whether gold rises and the state loses its footing, and it does not pretend the agent model invents a trillion-fold index.",
    start: "1922-01",
    months: 18,
    calibrationId: "germany-2024",
    shocks: [{ tick: 1, type: "recession", severity: 0.55, months: 18 }],
    crashTicks: [],
    moneyPrint: 0.45,
    inflationDriven: true,
    actual: [
      { month: "1922-06", inflation: 0.5 },
      { month: "1922-12", inflation: 2 },
      { month: "1923-06", inflation: 20 },
    ],
    sources: "Order-of-magnitude wholesale-price and exchange-rate accounts of the 1922–23 German inflation (Reichsbank-era summaries). Not a month-matched official index. Gold uses the bundled series where it exists and otherwise stays on the model.",
  },
  {
    id: "covid-2020",
    name: "COVID, 2020",
    summary: "February 2020 through the reopening. A pandemic, a jobless spike, then a violent recovery in the equity indexes.",
    start: "2020-02",
    months: 22,
    calibrationId: "usa-2026",
    shocks: [
      { tick: 1, type: "pandemic", severity: 0.88, months: 12 },
      { tick: 2, type: "recession", severity: 0.75, months: 6 },
      { tick: 10, type: "boom", severity: 0.55, months: 10 },
    ],
    crashTicks: [2],
    moneyPrint: 0.01,
    inflationDriven: false,
    actual: [
      { month: "2020-02", unemployment: 0.035, inflation: 0.023 },
      { month: "2020-04", unemployment: 0.148, inflation: 0.003 },
      { month: "2020-08", unemployment: 0.084, inflation: 0.013 },
      { month: "2020-12", unemployment: 0.067, inflation: 0.014 },
      { month: "2021-06", unemployment: 0.059, inflation: 0.054 },
      { month: "2021-12", unemployment: 0.039, inflation: 0.07 },
    ],
    sources: "BLS LNS14000000 and CPI-U year-over-year. S&P 500, NASDAQ, gold, silver, and Bitcoin are the bundled monthly closes.",
  },
  {
    id: "tcja-2018",
    name: "2018 tax cut",
    summary: "The U.S. corporate rate step-down, with no designed disaster. A check on whether a quieter history stays near the asset tape.",
    start: "2018-01",
    months: 24,
    calibrationId: "usa-2026",
    shocks: [],
    crashTicks: [],
    moneyPrint: 0,
    inflationDriven: false,
    actual: [
      { month: "2018-01", unemployment: 0.041, inflation: 0.021 },
      { month: "2018-12", unemployment: 0.039, inflation: 0.019 },
      { month: "2019-06", unemployment: 0.037, inflation: 0.016 },
      { month: "2019-12", unemployment: 0.035, inflation: 0.023 },
    ],
    sources: "BLS unemployment and CPI-U. The corporate rate in the preset is 21%, the post-2017 headline.",
  },
];

const byId = new Map(SCENARIOS.map((scenario) => [scenario.id, scenario]));

export function scenarioById(id: string | null | undefined): Scenario | undefined {
  if (!id) return undefined;
  return byId.get(id);
}

export function addMonths(ym: string, add: number): string {
  const [yearText, monthText] = ym.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const index = year * 12 + (month - 1) + add;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${y.toString().padStart(4, "0")}-${m.toString().padStart(2, "0")}`;
}

/** A full config for running a historical episode. Random shocks are off so the script is the history. */
export function configForScenario(id: string, seed = 200801): SimConfig {
  const scenario = scenarioById(id);
  if (!scenario) throw new Error(`Unknown scenario ${id}`);
  const base = makeConfig({
    name: scenario.name,
    seed,
    startDate: scenario.start,
    mode: "backtest",
    scenarioId: id,
    calibrationId: scenario.calibrationId,
    population: 420,
    years: Math.max(1, Math.ceil(scenario.months / 12)),
    openEnded: false,
    socialNetworks: true,
    households: true,
    financialSystem: true,
    allowRegimeChange: false,
    events: { pandemics: false, disasters: false, wars: false, booms: false, recessions: false, intensity: 0 },
    scriptedEvents: scenario.shocks.map((shock) => ({
      year: Math.floor((shock.tick - 1) / 12) + 1,
      month: ((shock.tick - 1) % 12) + 1,
      type: shock.type,
      severity: shock.severity,
      months: shock.months,
    })),
  });
  if (scenario.calibrationId === "usa-2007") {
    base.government = "federal_republic";
    base.economy = "free";
    base.inequality = 0.62;
    base.technology = scenario.id === "stagflation-1973" ? 0.48 : 0.7;
    base.taxation.corporateRate = scenario.id === "tcja-2018" ? 0.21 : 0.35;
  }
  if (scenario.id === "covid-2020" || scenario.id === "tcja-2018") {
    base.government = "federal_republic";
    base.economy = "mixed";
    base.taxation.corporateRate = 0.21;
    base.technology = 0.8;
  }
  if (scenario.id === "stagflation-1973") {
    base.institutions.energy.supplyShock = 0.92;
    base.institutions.energy.foodShock = 0.45;
    base.institutions.energy.oilCpiWeight = 0.48;
    base.institutions.energy.foodCpiWeight = 0.1;
    base.institutions.bonds.inflationBeta = 0.25;
  }
  if (scenario.id === "gfc-2008") {
    base.institutions.housing.bubble = 0.74;
    base.institutions.housing.standards = 0.32;
    base.institutions.housing.ltv = 0.98;
    base.institutions.housing.construction = 1.15;
    base.institutions.insurance.propertyTakeup = 0.55;
    base.institutions.insurance.healthTakeup = 0.85;
  }
  if (scenario.id === "covid-2020") {
    base.institutions.healthcare.system = "employer";
    base.institutions.healthcare.coverage = 0.91;
    base.institutions.healthcare.capacity = 0.86;
    base.institutions.healthcare.workforce = 0.8;
    base.institutions.insurance.healthTakeup = 0.91;
  }
  if (scenario.id === "hyperinflation-1923") {
    base.government = "parliamentary_democracy";
    base.economy = "mixed";
    base.policies.corruption = 0.55;
    base.policies.welfare = 0.2;
    base.technology = 0.28;
    base.inequality = 0.55;
  }
  base.mode = "backtest";
  base.scenarioId = id;
  base.calibrationId = scenario.calibrationId;
  base.startDate = scenario.start;
  base.financialSystem = true;
  base.households = true;
  base.socialNetworks = true;
  return base;
}
