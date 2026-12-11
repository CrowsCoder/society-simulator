import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COUNTRY_PRESETS, ageMonthsFromProfile, calibrationById } from "./calibration.js";
import { runMonteCarlo, sensitivity } from "./ensemble.js";
import { applyLivePolicy, injectShock } from "./live.js";
import { createWorld, run, step } from "./model.js";
import { actualQuote, assetReturns, buildCandles, historicalQuote, levelAt } from "./markets.js";
import { configForScenario } from "./scenarios.js";
import { scoreBacktest } from "./markets.js";

describe("markets and history", () => {
  it("loads Shiller's October 2008 S&P price and a 1973 World Bank gold price", () => {
    const crisis = levelAt("2008-10");
    const oil = levelAt("1973-10");
    assert.ok(crisis.prices.sp500 > 800 && crisis.prices.sp500 < 1200, `spx ${crisis.prices.sp500}`);
    assert.equal(crisis.sources.sp500, "shiller");
    assert.ok(oil.prices.gold > 50 && oil.prices.gold < 150, `gold ${oil.prices.gold}`);
    assert.equal(oil.sources.gold, "world-bank");
    assert.equal(actualQuote("2008-10").nasdaq, undefined);
    assert.equal(actualQuote("2008-10").bitcoin, undefined);
    assert.equal(crisis.sources.nasdaq, "synthetic");
    assert.equal(crisis.sources.bitcoin, "synthetic");
    assert.equal(historicalQuote("2008-10").nasdaq, 100);
  });

  it("makes stocks fall in a crash and gold hold up better when inflation is high", () => {
    const crash = assetReturns({
      inflationAnnual: 0.01,
      gdpGrowthMonthly: -0.02,
      unemployment: 0.1,
      policyRate: 0.02,
      risk: 1.1,
      moneyGrowth: 0.002,
      noise: 0,
    });
    const inflation = assetReturns({
      inflationAnnual: 0.12,
      gdpGrowthMonthly: -0.002,
      unemployment: 0.07,
      policyRate: 0.03,
      risk: 0.45,
      moneyGrowth: 0.01,
      noise: 0,
    });
    assert.ok(crash.sp500 < 0, `crash spx ${crash.sp500}`);
    assert.ok(inflation.gold > inflation.sp500, `gold ${inflation.gold} spx ${inflation.sp500}`);
  });

  it("prices a forward run from the bundled tape and keeps the path deterministic", () => {
    const config = COUNTRY_PRESETS.find((preset) => preset.id === "usa-2026")!.config;
    const once = run({ ...config, population: 80, years: 2, events: { ...config.events, intensity: 0 } }, 6);
    const twice = run({ ...config, population: 80, years: 2, events: { ...config.events, intensity: 0 } }, 6);
    assert.ok(once.state.macro.sp500 > 1000);
    assert.equal(once.state.macro.sp500, twice.state.macro.sp500);
    assert.equal(once.state.macro.bitcoin, twice.state.macro.bitcoin);
    assert.ok(once.history[0]!.sp500 !== once.history[once.history.length - 1]!.sp500);
  });

  it("builds weekly candles that bridge the monthly close and stay deterministic", () => {
    const points = [
      { tick: 0, close: 1000, policyRate: 0.02 },
      { tick: 1, close: 900, policyRate: 0.01 },
      { tick: 2, close: 960, policyRate: 0.015 },
    ];
    const candles = buildCandles({ seed: 7, asset: "sp500", startDate: "2008-09", points });
    const again = buildCandles({ seed: 7, asset: "sp500", startDate: "2008-09", points });
    assert.equal(candles.length, 8);
    assert.deepEqual(again, candles);
    assert.equal(candles[0]!.open, 1000);
    assert.equal(candles[3]!.close, 900);
    assert.equal(candles[4]!.open, candles[3]!.close);
    assert.equal(candles[7]!.close, 960);
    assert.ok(candles[0]!.date.startsWith("2008-09"));
    assert.ok(candles[4]!.date.startsWith("2008-10"));
    for (const candle of candles) {
      assert.ok(candle.high + 1e-9 >= Math.max(candle.open, candle.close));
      assert.ok(candle.low - 1e-9 <= Math.min(candle.open, candle.close));
      assert.ok(candle.low > 0);
      assert.ok(candle.activity > 0);
    }
    assert.ok(candles.some((candle) => candle.high > Math.max(candle.open, candle.close)));
    const other = buildCandles({ seed: 8, asset: "sp500", startDate: "2008-09", points });
    assert.notEqual(other[0]!.high, candles[0]!.high);
    const flat = buildCandles({
      seed: 3,
      asset: "bitcoin",
      startDate: "2020-03",
      points: [
        { tick: 0, close: 100, policyRate: 0 },
        { tick: 1, close: 100, policyRate: 0.01 },
      ],
    });
    assert.equal(flat.at(-1)!.close, 100);
    assert.ok(flat.some((candle) => candle.high > 100 && candle.low < 100));
  });
});

describe("calibration and backtests", () => {
  it("draws a United States age mix with more working-age adults than children", () => {
    const profile = calibrationById("usa-2026")!;
    let child = 0;
    let older = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const months = ageMonthsFromProfile(profile, i / n, 0.5);
      const years = months / 12;
      if (years <= 17) child++;
      if (years >= 65) older++;
    }
    assert.ok(child / n > 0.15 && child / n < 0.28, `child ${child / n}`);
    assert.ok(older / n > 0.12 && older / n < 0.24, `older ${older / n}`);
  });

  it("scores a short 2008 backtest between 0 and 100", () => {
    const config = configForScenario("gfc-2008", 11);
    config.population = 80;
    const result = run(config, 8);
    const score = scoreBacktest(result.state, result.history);
    assert.ok(score.score >= 0 && score.score <= 100, String(score.score));
    assert.ok(score.series.some((series) => series.asset === "sp500"));
    assert.ok(score.notes[0]?.includes("realism"));
  });
});

describe("networks, policy lags, and ensembles", () => {
  it("connects people and lets a live shock and a lagged tax change land", () => {
    const config = COUNTRY_PRESETS.find((preset) => preset.id === "usa-2026")!.config;
    const state = createWorld({ ...config, population: 60, years: 3, socialNetworks: true, events: { ...config.events, intensity: 0 } });
    const linked = state.agents.filter((agent) => agent.links.length > 0).length;
    assert.ok(linked > 40, `linked ${linked}`);
    injectShock(state, "crash", 0.8);
    assert.ok(state.shocks.some((shock) => shock.kind === "recession"));
    assert.ok(state.finance.crashMonths > 0);
    const before = state.config.taxation.incomeRate;
    applyLivePolicy(state, { taxation: { ...state.config.taxation, incomeRate: before + 0.1 } }, 4);
    step(state);
    const mid = state.policy.incomeRate;
    assert.ok(mid > before && mid < before + 0.1, `rate ${before} -> ${mid}`);
  });

  it("keeps Monte Carlo bands ordered and names a sensitivity driver", () => {
    const config = COUNTRY_PRESETS.find((preset) => preset.id === "germany-2024")!.config;
    const fan = runMonteCarlo({ ...config, population: 50, years: 2, events: { ...config.events, intensity: 0 } }, { seeds: 6, months: 8 });
    const gini = fan.bands.find((band) => band.metric === "Gini")!;
    const last = gini.p50.length - 1;
    assert.ok(gini.p10[last]! <= gini.p50[last]! && gini.p50[last]! <= gini.p90[last]!);
    const rows = sensitivity({ ...config, population: 40, years: 1, events: { ...config.events, intensity: 0 } });
    assert.equal(rows.length, 4);
    assert.ok(rows[0]!.setting.length > 0);
  });
});
