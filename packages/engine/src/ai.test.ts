import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { jobAutomation, jobAugmentation } from "./ai.js";
import { JOB_BY_ID } from "./catalog.js";
import { makeConfig } from "./config.js";
import { injectShock } from "./live.js";
import { assetReturns } from "./markets.js";
import { createWorld, run } from "./model.js";

const baseReturn = {
  inflationAnnual: 0.02,
  gdpGrowthMonthly: 0.002,
  unemployment: 0.05,
  policyRate: 0.04,
  risk: 0.2,
  moneyGrowth: 0.003,
  noise: 0,
};

describe("AI", () => {
  it("automates routine work more than skilled work", () => {
    const laborer = JOB_BY_ID["farm-laborer"]!;
    const architect = JOB_BY_ID["architect"]!;
    assert.ok(jobAutomation(laborer) > jobAutomation(architect) + 0.25);
    assert.ok(jobAugmentation(architect) > jobAugmentation(laborer));
  });

  it("displaces more workers when automation is high than when the same tools augment them", () => {
    const shared = {
      population: 160,
      years: 2,
      seed: 77,
      events: { pandemics: false, disasters: false, wars: false, booms: false, recessions: false, intensity: 0 },
      ai: { capability: 0.75, improvement: 0.002, adoption: 0.85, regulation: 0.15, safety: 0.4, dividend: 0, aiTax: 0, oversight: 0.5, corporateOwnership: 0.4, stateOwnership: 0.1 },
    };
    const automated = run(makeConfig({ ...shared, ai: { ...shared.ai, automation: 0.92 } }), 10);
    const augmented = run(makeConfig({ ...shared, ai: { ...shared.ai, automation: 0.08 } }), 10);
    assert.ok(automated.state.ai.displacement > augmented.state.ai.displacement + 0.05);
    assert.ok(
      automated.state.macro.unemployment > augmented.state.macro.unemployment,
      `auto ${automated.state.macro.unemployment} aug ${augmented.state.macro.unemployment}`,
    );
    assert.ok(augmented.state.macro.gdpIndex > automated.state.macro.gdpIndex * 0.9);
  });

  it("keeps an overseen AI technocracy steadier than an unattended one", () => {
    const shared = {
      population: 140,
      years: 2,
      seed: 19,
      government: "ai_technocracy" as const,
      technology: 0.8,
      events: { pandemics: false, disasters: false, wars: false, booms: false, recessions: false, intensity: 0 },
      ai: { capability: 0.7, improvement: 0.003, adoption: 0.7, automation: 0.4, regulation: 0.5, safety: 0.7, dividend: 0.2, aiTax: 0.08, corporateOwnership: 0.2, stateOwnership: 0.45 },
    };
    const watched = run(makeConfig({ ...shared, ai: { ...shared.ai, oversight: 0.85 } }), 8);
    const loose = run(makeConfig({ ...shared, ai: { ...shared.ai, oversight: 0.08 } }), 8);
    assert.ok(watched.state.policy.corruption < loose.state.policy.corruption);
    assert.ok(watched.state.stability > loose.state.stability);
    assert.equal(watched.state.government, "ai_technocracy");
  });

  it("bids gold and sells growth stocks when an AI incident hits", () => {
    const calm = assetReturns({ ...baseReturn, aiBoost: 0.45, aiScare: 0 });
    const scare = assetReturns({ ...baseReturn, aiBoost: 0.1, aiScare: 0.85 });
    assert.ok(scare.gold > calm.gold);
    assert.ok(scare.nasdaq < calm.nasdaq);
    assert.ok(calm.nasdaq > assetReturns(baseReturn).nasdaq);
  });

  it("raises capability on a breakthrough and cuts trust on an incident", () => {
    const world = createWorld(makeConfig({ population: 80, years: 2, ai: { capability: 0.3, adoption: 0.4, automation: 0.5 } }));
    const before = world.ai.capability;
    injectShock(world, "ai_breakthrough", 0.8);
    assert.ok(world.ai.capability > before);
    assert.ok(world.ai.breakthroughMonths >= 8);
    const trust = world.ai.trust;
    injectShock(world, "ai_incident", 0.8);
    assert.ok(world.ai.trust < trust);
    assert.ok(world.ai.incidentMonths >= 8);
    assert.ok(world.recentEvents.some((event) => event.type === "ai_incident"));
  });
});
