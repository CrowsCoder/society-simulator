/**
 * Tunable constants for the society model.
 * Change these to retune rules without hunting through the tick loop.
 * A month is one tick. Wages and output are in marks.
 */
export const BALANCE = {
  subsistence: 42,
  housingBase: 24,
  medianWageBase: 72,
  medianWageTech: 70,
  /** Lifts a typical worker's output above subsistence so households can save. */
  outputScale: 2.15,
  laborShare: 0.6,
  laborShareWelfare: 0.06,
  laborShareMarket: 0.05,
  priceAdjust: 0.3,
  priceCapUp: 0.06,
  priceCapDown: 0.05,
  techGrowth: 0.00028,
  fertilityPeak: 0.034,
  deathInfant: 0.02,
  deathChild: 0.00055,
  deathScale: 0.0072,
  deathAgeOffset: 48,
  deathAgeDiv: 11,
  crimeMonthly: 0.014,
  austerityDebtRatio: 1.2,
  defaultDebtRatio: 2.05,
  revolutionPressure: 70,
  maxDrift: 0.1,
  popCapMultiplier: 3,
  absolutePopCap: 10000,
  historyEvents: 200,
} as const;
