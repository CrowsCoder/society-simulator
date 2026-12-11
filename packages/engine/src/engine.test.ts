import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ENNEAGRAM_NAMES, GOVERNMENTS, JOBS, MBTI_TYPES, SECTOR_LABELS } from "./catalog.js";
import { makeConfig } from "./config.js";
import { compareRuns } from "./compare.js";
import { createWorld, digest, invariantError, run, step } from "./model.js";
import { buildReport } from "./report.js";
import { incomeTaxAmount, lifeExpectancy } from "./sim-helpers.js";
import { SECTORS, type SectorId, type SimConfig } from "./types.js";

function quiet(patch: Parameters<typeof makeConfig>[0] = {}): SimConfig {
  return makeConfig({
    population: 280,
    years: 5,
    allowRegimeChange: false,
    ...patch,
    events: {
      pandemics: false,
      disasters: false,
      wars: false,
      booms: false,
      recessions: false,
      intensity: 0,
      ...patch.events,
    },
  });
}

describe("catalog", () => {
  it("covers at least 50 jobs, 16 personalities, 9 enneagrams, and the major governments", () => {
    assert.ok(JOBS.length >= 50, `jobs ${JOBS.length}`);
    assert.equal(new Set(JOBS.map((job) => job.id)).size, JOBS.length);
    assert.equal(MBTI_TYPES.length, 16);
    assert.equal(Object.keys(ENNEAGRAM_NAMES).length, 9);
    assert.ok(GOVERNMENTS.length >= 16);
    const ids = new Set(GOVERNMENTS.map((g) => g.id));
    for (const id of [
      "direct_democracy",
      "representative_democracy",
      "constitutional_monarchy",
      "absolute_monarchy",
      "dictatorship",
      "oligarchy",
      "theocracy",
      "technocracy",
      "communism",
      "socialism",
      "anarchy",
      "federal_republic",
    ]) {
      assert.ok(ids.has(id as never), id);
    }
    for (const sector of SECTORS) assert.ok(SECTOR_LABELS[sector]);
    for (const sector of SECTORS) {
      const demand = JOBS.filter((job) => job.sector === sector && job.id !== "entrepreneur").reduce((sum, job) => sum + job.demand, 0);
      assert.ok(Math.abs(demand - 1) < 0.02, `${sector} demand ${demand}`);
    }
  });
});

describe("founding", () => {
  it("places every MBTI type and enneagram when the population is large", () => {
    const state = createWorld(quiet({ population: 400, seed: 7 }));
    const mbti = new Set(state.agents.map((agent) => agent.mbti));
    const ennea = new Set(state.agents.map((agent) => agent.enneagram));
    assert.equal(mbti.size, 16);
    assert.equal(ennea.size, 9);
    assert.ok(state.macro.population > 0);
    assert.ok(state.macro.gini > 0.15 && state.macro.gini < 0.75);
  });

  it("uses at least 50 occupations in a large, technologically advanced society", () => {
    const state = createWorld(quiet({ population: 1100, technology: 0.82, seed: 3 }));
    const jobs = new Set(state.agents.filter((agent) => JOBS.some((job) => job.id === agent.job)).map((agent) => agent.job));
    assert.ok(jobs.size >= 50, `distinct jobs ${jobs.size}`);
  });
});

describe("simulation", () => {
  it("is deterministic and resumable", () => {
    const config = quiet({ seed: 99, population: 220, years: 3 });
    const a = run(config, 12);
    const b = run(config, 12);
    assert.equal(digest(a.state), digest(b.state));
    const paused = createWorld(config);
    for (let i = 0; i < 6; i++) step(paused);
    const cloned = JSON.parse(JSON.stringify(paused));
    for (let i = 0; i < 6; i++) {
      step(paused);
      step(cloned);
    }
    assert.equal(digest(paused), digest(cloned));
  });

  it("keeps a short run inside sane bounds", () => {
    const result = run(quiet({ seed: 11, population: 240, years: 3 }), 24);
    for (const point of result.history) {
      assert.equal(invariantError({ ...result.state, macro: point }), null);
      assert.ok(point.lifeExpectancy > 45 && point.lifeExpectancy < 95, `le ${point.lifeExpectancy}`);
      assert.ok(point.population > 40);
    }
    assert.ok(result.state.totals.births > 0);
    assert.ok(result.events.some((event) => event.type === "founding"));
  });

  it("holds an election in a representative democracy", () => {
    const result = run(quiet({ government: "representative_democracy", years: 6, population: 200, seed: 5 }), 60);
    assert.ok(result.events.some((event) => event.type === "election"));
  });
});

describe("policy direction", () => {
  it("charges a higher average rate on high incomes under a progressive tax", () => {
    const low = incomeTaxAmount(50, "progressive", 0.4, 100);
    const high = incomeTaxAmount(800, "progressive", 0.4, 100);
    assert.ok(high.tax / 800 > low.tax / 50);
    const flatLow = incomeTaxAmount(50, "flat", 0.2, 100);
    const flatHigh = incomeTaxAmount(400, "flat", 0.2, 100);
    assert.equal(flatLow.tax / 50, flatHigh.tax / 400);
    const regLow = incomeTaxAmount(40, "regressive", 0.3, 100);
    const regHigh = incomeTaxAmount(500, "regressive", 0.3, 100);
    assert.ok(regLow.tax / 40 > regHigh.tax / 500);
  });

  it("keeps inequality lower under progressive transfers than under a regressive low-welfare state", () => {
    const shared = { seed: 42, population: 340, years: 8, technology: 0.6, inequality: 0.42, government: "representative_democracy" as const, allowRegimeChange: false };
    const progressive = run(quiet({
      ...shared,
      economy: "mixed",
      taxation: { incomeModel: "progressive", incomeRate: 0.46, wealthRate: 0.012, consumptionRate: 0.1, landRate: 0.015, corporateRate: 0.2, ubiShare: 0.1 },
      policies: { welfare: 0.75, healthcare: 0.7, education: 0.65, policing: 0.4, minimumWage: 0.35, speechFreedom: 0.8, propertyRights: 0.6, immigration: 0.2, corruption: 0.1 },
    }), 72);
    const regressive = run(quiet({
      ...shared,
      economy: "free",
      taxation: { incomeModel: "regressive", incomeRate: 0.22, wealthRate: 0, consumptionRate: 0.06, landRate: 0, corporateRate: 0.08, ubiShare: 0 },
      policies: { welfare: 0.05, healthcare: 0.25, education: 0.3, policing: 0.35, minimumWage: 0, speechFreedom: 0.8, propertyRights: 0.9, immigration: 0.2, corruption: 0.15 },
    }), 72);
    assert.ok(
      progressive.state.macro.gini < regressive.state.macro.gini - 0.02,
      `gini progressive ${progressive.state.macro.gini} regressive ${regressive.state.macro.gini}`,
    );
  });

  it("produces more crime in an unpoliced anarchy than in a policed technocracy", () => {
    const years = 36;
    const anarchy = run(quiet({
      seed: 8,
      population: 260,
      government: "anarchy",
      economy: "free",
      inequality: 0.6,
      policies: { policing: 0.05, welfare: 0.05, corruption: 0.7, healthcare: 0.15, education: 0.2, speechFreedom: 0.9, propertyRights: 0.25, immigration: 0.2, minimumWage: 0 },
    }), years);
    const techno = run(quiet({
      seed: 8,
      population: 260,
      government: "technocracy",
      economy: "mixed",
      inequality: 0.3,
      policies: { policing: 0.82, welfare: 0.5, corruption: 0.08, healthcare: 0.75, education: 0.8, speechFreedom: 0.6, propertyRights: 0.75, immigration: 0.3, minimumWage: 0.3 },
    }), years);
    const mean = (points: { crimeRate: number }[]) => points.reduce((s, p) => s + p.crimeRate, 0) / points.length;
    assert.ok(mean(anarchy.history) > mean(techno.history) * 1.4, `crime ${mean(anarchy.history)} vs ${mean(techno.history)}`);
  });

  it("loses fewer people to the same pandemic when healthcare is funded", () => {
    const scripted = [{ year: 1, month: 4, type: "pandemic" as const, severity: 0.9, months: 10 }];
    const base = { seed: 19, population: 320, technology: 0.55, inequality: 0.36, government: "representative_democracy" as const, scriptedEvents: scripted };
    const cared = run(quiet({ ...base, policies: { healthcare: 0.92, welfare: 0.5, education: 0.5, policing: 0.4, corruption: 0.1, speechFreedom: 0.7, propertyRights: 0.7, immigration: 0.2, minimumWage: 0.2 } }), 30);
    const neglected = run(quiet({ ...base, policies: { healthcare: 0.08, welfare: 0.1, education: 0.3, policing: 0.3, corruption: 0.2, speechFreedom: 0.7, propertyRights: 0.7, immigration: 0.2, minimumWage: 0.1 } }), 30);
    assert.ok(cared.events.some((event) => event.type === "pandemic"));
    assert.ok(neglected.state.totals.deaths > cared.state.totals.deaths, `deaths ${cared.state.totals.deaths} vs ${neglected.state.totals.deaths}`);
  });

  it("forms more businesses in a free minarchy than in a planned party-state", () => {
    const free = run(quiet({ seed: 4, population: 300, government: "minarchy", economy: "free", technology: 0.7 }), 48);
    const planned = run(quiet({ seed: 4, population: 300, government: "communism", economy: "planned", technology: 0.7 }), 48);
    assert.ok(free.state.macro.businesses > planned.state.macro.businesses, `firms ${free.state.macro.businesses} vs ${planned.state.macro.businesses}`);
  });
});

describe("report", () => {
  it("explains a finished slice and can compare two tax regimes", () => {
    const left = run(quiet({ name: "Progressive", seed: 15, population: 200, years: 2, taxation: { incomeModel: "progressive", incomeRate: 0.4, ubiShare: 0.08, wealthRate: 0.01, consumptionRate: 0.1, landRate: 0.01, corporateRate: 0.2 } }), 18);
    const right = run(quiet({ name: "Flat", seed: 15, population: 200, years: 2, taxation: { incomeModel: "flat", incomeRate: 0.18, ubiShare: 0, wealthRate: 0, consumptionRate: 0.08, landRate: 0, corporateRate: 0.12 } }), 18);
    const report = buildReport(left.state, left.history, left.events);
    assert.ok(report.summary.length > 80);
    assert.ok(report.causes.length >= 3);
    assert.ok(report.series.length > 2);
    assert.ok(report.personalities.length >= 10);
    const comparison = compareRuns([
      { name: "Progressive", config: left.state.config, history: left.history, report },
      { name: "Flat", config: right.state.config, history: right.history, report: buildReport(right.state, right.history, right.events) },
    ]);
    assert.ok(comparison.settingDiffs.some((row) => row.field === "Income tax"));
    assert.ok(comparison.narrative.includes("Progressive"));
    const le = lifeExpectancy(72, 0.7, 0, 0);
    assert.ok(le > 55 && le < 95, `model le ${le}`);
  });
});
