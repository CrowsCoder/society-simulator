import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COUNTRY_PRESETS } from "./calibration.js";
import { makeConfig } from "./config.js";
import { assetReturns } from "./markets.js";
import { createWorld, run } from "./model.js";
import { configForScenario } from "./scenarios.js";
import { carePressure, healthAccounts, institutionsFor, yieldQuote } from "./institutions.js";
import type { EventToggles, SimConfig } from "./types.js";

function quiet(patch: Parameters<typeof makeConfig>[0] = {}): SimConfig {
  const events: EventToggles = {
    pandemics: false,
    disasters: false,
    wars: false,
    booms: false,
    recessions: false,
    intensity: 0,
    ...patch.events,
  };
  return makeConfig({ population: 140, years: 3, allowRegimeChange: false, ...patch, events });
}

const calm = {
  inflationAnnual: 0.02,
  gdpGrowthMonthly: 0.002,
  unemployment: 0.05,
  policyRate: 0.04,
  risk: 0.1,
  moneyGrowth: 0.002,
  noise: 0,
  bankSolvency: 0.85,
  stability: 65,
  aiProductivity: 1,
};

describe("institutions", () => {
  it("gives the five countries different health systems and plausible spending", () => {
    const usa = healthAccounts(institutionsFor("usa-2026").healthcare);
    const germany = healthAccounts(institutionsFor("germany-2024").healthcare);
    const japan = healthAccounts(institutionsFor("japan-2024").healthcare);
    const brazil = healthAccounts(institutionsFor("brazil-2024").healthcare);
    const boom = institutionsFor("usa-2007");
    assert.equal(institutionsFor("usa-2026").healthcare.system, "employer");
    assert.equal(institutionsFor("germany-2024").healthcare.system, "bismarck");
    assert.equal(institutionsFor("japan-2024").healthcare.system, "single_payer");
    assert.equal(brazil.spendShare < usa.spendShare, true);
    assert.ok(usa.spendShare > 0.15 && usa.spendShare < 0.22, `us spend ${usa.spendShare}`);
    assert.ok(germany.spendShare > 0.1 && germany.spendShare < 0.16, `de spend ${germany.spendShare}`);
    assert.ok(japan.spendShare > 0.08 && japan.spendShare < 0.14, `jp spend ${japan.spendShare}`);
    assert.ok(brazil.spendShare > 0.06 && brazil.spendShare < 0.12, `br spend ${brazil.spendShare}`);
    assert.ok(usa.oopShare < healthAccounts({ ...institutionsFor("usa-2026").healthcare, system: "out_of_pocket", coverage: 0.3 }).oopShare);
    assert.ok(boom.housing.bubble > 0.5 && boom.housing.standards < 0.4);
    for (const preset of COUNTRY_PRESETS) assert.ok(preset.config.institutions.healthcare.coverage > 0.5);
  });

  it("ties health and waits to coverage and capacity, and lets a pandemic lengthen the wait", () => {
    const open = carePressure({ system: "out_of_pocket", coverage: 0.3, capacity: 0.45, workforce: 0.4, drugPrices: 1.3, chronic: 0.2, mental: 0.12, addiction: 0.08 }, 0, 0);
    const cared = carePressure({ system: "single_payer", coverage: 0.99, capacity: 1.3, workforce: 1.2, drugPrices: 0.7, chronic: 0.1, mental: 0.06, addiction: 0.02 }, 0, 0);
    assert.ok(cared.nudge > open.nudge, `nudge ${cared.nudge} vs ${open.nudge}`);
    const calmWait = carePressure(institutionsFor("usa-2026").healthcare, 0, 0).waitMonths;
    const sickWait = carePressure(institutionsFor("usa-2026").healthcare, 0.9, 0).waitMonths;
    assert.ok(sickWait > calmWait, `wait ${calmWait} -> ${sickWait}`);
    const scripted = [{ year: 1, month: 2, type: "pandemic" as const, severity: 0.9, months: 8 }];
    const base = { seed: 4, population: 90, scriptedEvents: scripted, events: { pandemics: false, disasters: false, wars: false, booms: false, recessions: false, intensity: 0 } };
    const thin = run(quiet({
      ...base,
      institutions: {
        ...makeConfig().institutions,
        healthcare: { system: "out_of_pocket", coverage: 0.35, capacity: 0.4, workforce: 0.35, drugPrices: 1.2, chronic: 0.2, mental: 0.1, addiction: 0.06 },
      },
    }), 10);
    const ready = run(quiet({
      ...base,
      institutions: {
        ...makeConfig().institutions,
        healthcare: { system: "single_payer", coverage: 0.99, capacity: 1.5, workforce: 1.4, drugPrices: 0.7, chronic: 0.1, mental: 0.05, addiction: 0.02 },
      },
    }), 10);
    assert.ok(ready.state.macro.health > thin.state.macro.health, `health ${ready.state.macro.health} vs ${thin.state.macro.health}`);
    assert.ok(thin.state.realm.waitMonths > ready.state.realm.waitMonths, `wait ${thin.state.realm.waitMonths} vs ${ready.state.realm.waitMonths}`);
  });

  it("drains insurer reserves in a pandemic and bankrupts some of the uninsured", () => {
    const scripted = [{ year: 1, month: 1, type: "pandemic" as const, severity: 0.85, months: 8 }];
    const covered = run(quiet({ seed: 6, population: 80, scriptedEvents: scripted, institutions: { ...makeConfig().institutions, insurance: { healthTakeup: 1, lifeTakeup: 0, propertyTakeup: 0, unemploymentTakeup: 0, reserves: 1 } } }), 8);
    const bare = run(quiet({ seed: 6, population: 80, scriptedEvents: scripted, institutions: { ...makeConfig().institutions, insurance: { healthTakeup: 0.4, lifeTakeup: 0.2, propertyTakeup: 0.3, unemploymentTakeup: 0.2, reserves: 1 } } }), 8);
    assert.ok(covered.state.realm.insurerReserves < 1, `reserves ${covered.state.realm.insurerReserves}`);
    assert.ok(bare.state.realm.medicalBankruptcies > covered.state.realm.medicalBankruptcies);
    assert.ok(bare.state.realm.insurerIndex !== 100);
  });

  it("spends the trust fund down when the retired share outruns the payroll tax", () => {
    const config = quiet({
      seed: 9,
      population: 160,
      calibrationId: "japan-2024",
      institutions: institutionsFor("japan-2024"),
    });
    const result = run(config, 18);
    assert.ok(result.state.realm.retireeShare > 0.15, `retirees ${result.state.realm.retireeShare}`);
    assert.ok(result.state.realm.trustFundYears < institutionsFor("japan-2024").retirement.trustFundYears, `fund ${result.state.realm.trustFundYears}`);
    const reportStart = result.history[0]!.institutions.trustFundYears;
    const reportEnd = result.history[result.history.length - 1]!.institutions.trustFundYears;
    assert.ok(reportEnd < reportStart);
  });

  it("lets a loose housing boom with a recession hurt bank solvency", () => {
    const scripted = [{ year: 1, month: 1, type: "recession" as const, severity: 0.9, months: 10 }];
    const calmHousing = run(quiet({ seed: 3, population: 100, scriptedEvents: scripted }), 10);
    const bubble = run(quiet({
      seed: 3,
      population: 100,
      scriptedEvents: scripted,
      institutions: {
        ...makeConfig().institutions,
        housing: { ownership: 0.68, ltv: 0.98, standards: 0.3, bubble: 0.8, construction: 1.1 },
      },
    }), 10);
    assert.ok(bubble.state.finance.bankSolvency < calmHousing.state.finance.bankSolvency, `banks ${bubble.state.finance.bankSolvency} vs ${calmHousing.state.finance.bankSolvency}`);
    assert.ok(bubble.state.realm.foreclosureRate > calmHousing.state.realm.foreclosureRate);
    assert.ok(bubble.state.realm.homePrice > 100);
  });

  it("raises inflation when oil and food are shocked and priced into the CPI", () => {
    const shocked = configForScenario("stagflation-1973", 11);
    shocked.population = 80;
    const plain = configForScenario("stagflation-1973", 11);
    plain.population = 80;
    plain.institutions = {
      ...plain.institutions,
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0, foodCpiWeight: 0 },
      bonds: { ...plain.institutions.bonds, inflationBeta: 0 },
    };
    const hot = run(shocked, 16);
    const cold = run(plain, 16);
    const hotInf = hot.history[12]!.inflationAnnual;
    const coldInf = cold.history[12]!.inflationAnnual;
    assert.ok(hot.state.realm.oil > 110, `oil ${hot.state.realm.oil}`);
    assert.ok(hotInf > coldInf + 0.03, `inflation ${hotInf} vs ${coldInf}`);
    assert.ok(hot.state.macro.yield10y > cold.state.macro.yield10y);
  });

  it("prices the 10-year yield from the policy path, inflation, and debt", () => {
    const base = yieldQuote({ policyRate: 0.04, inflation: 0.02, debtToGdp: 0.6, termPremium: 0.01, inflationBeta: 0.4, fiscalBeta: 0.025 });
    assert.ok(Math.abs(base - 0.05) < 1e-9, String(base));
    const fiscal = yieldQuote({ policyRate: 0.04, inflation: 0.02, debtToGdp: 1.6, termPremium: 0.01, inflationBeta: 0.4, fiscalBeta: 0.025 });
    assert.ok(Math.abs(fiscal - base - 0.025) < 1e-9, String(fiscal));
    const prices = yieldQuote({ policyRate: 0.04, inflation: 0.06, debtToGdp: 0.6, termPremium: 0.01, inflationBeta: 0.4, fiscalBeta: 0.025 });
    assert.ok(Math.abs(prices - base - 0.016) < 1e-9, String(prices));
  });

  it("moves equities and gold when oil, insurer losses, or mistrust change", () => {
    const base = assetReturns(calm);
    const oil = assetReturns({ ...calm, oilChange: 0.1 });
    assert.ok(oil.sp500 - base.sp500 < -0.005 && oil.sp500 - base.sp500 > -0.012, `oil spx ${oil.sp500 - base.sp500}`);
    assert.ok(oil.gold - base.gold > 0.002 && oil.gold - base.gold < 0.008, `oil gold ${oil.gold - base.gold}`);
    const claims = assetReturns({ ...calm, underwriting: -0.1 });
    assert.ok(claims.sp500 - base.sp500 < -0.0004 && claims.sp500 - base.sp500 > -0.001, `uw ${claims.sp500 - base.sp500}`);
    const mistrust = assetReturns({ ...calm, trustRisk: 0.2 });
    assert.ok(mistrust.sp500 < base.sp500);
    assert.ok(mistrust.gold > base.gold);
  });

  it("raises protest when misinformation is high and trust is low", () => {
    const base = run(quiet({ seed: 12, population: 110 }), 12);
    const noisy = run(quiet({
      seed: 12,
      population: 110,
      institutions: { ...makeConfig().institutions, media: { concentration: 0.8, misinfo: 0.75, trust: 0.2 } },
    }), 12);
    const mean = (points: { protest: number }[]) => points.reduce((sum, point) => sum + point.protest, 0) / points.length;
    assert.ok(mean(noisy.history) > mean(base.history), `protest ${mean(noisy.history)} vs ${mean(base.history)}`);
  });

  it("damages crops and housing when the climate is set hot", () => {
    const hot = run(quiet({
      seed: 2,
      population: 80,
      institutions: {
        ...makeConfig().institutions,
        climate: { warming: 2.4, disasterFrequency: 1.5 },
        energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0, foodCpiWeight: 0.2 },
      },
    }), 12);
    assert.ok(hot.state.realm.food > 100, `food ${hot.state.realm.food}`);
    assert.ok(hot.state.realm.disasterDamage > 0);
    assert.ok(hot.events.some((event) => event.type === "disaster") || hot.state.realm.disasterDamage > 0.2);
    const world = createWorld(quiet({ seed: 2, population: 40 }));
    assert.equal(world.realm.oil, 100);
    assert.ok(world.macro.institutions.healthSpend > 0);
  });
});
