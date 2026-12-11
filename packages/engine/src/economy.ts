import { aiDividend, aiProfitTilt, aiTaxExtra, productivityFactor, slotFactor, wageFactor } from "./ai.js";
import { BALANCE } from "./balance.js";
import { pricePassThrough } from "./institutions.js";
import { JOBS, JOB_BY_ID, MBTI_HOOK, SECTOR_LABELS, governmentById, sectorRecord } from "./catalog.js";
import { clamp, hash01, median } from "./stats.js";
import type { Agent, Firm, JobDef, SectorId, SimEvent, SimState } from "./types.js";
import { SECTORS } from "./types.js";
import type { Rng } from "./rng.js";
import {
  anchorWage,
  complianceOf,
  emit,
  incomeTaxAmount,
  indexAgents,
  livingCount,
  marketIntensity,
  planningIntensity,
  sectorWeights,
  shockLevel,
  demandBasket,
} from "./sim-helpers.js";

function jobSalt(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  return h % 997;
}

function frictionalUnemployment(state: SimState): number {
  const market = marketIntensity(state);
  let u = 0.028 + market * 0.038;
  u += shockLevel(state, "recession") * 0.065;
  u -= shockLevel(state, "boom") * 0.015;
  u += shockLevel(state, "pandemic") * 0.04;
  if (state.policy.minimumWage > 0.55 && market > 0.45) u += (state.policy.minimumWage - 0.5) * 0.08;
  if (planningIntensity(state) > 0.75) u = Math.min(u, 0.045);
  return clamp(u, 0.02, 0.3);
}

function desiredSlots(state: SimState, laborForce: number): Record<string, number> {
  const weights = sectorWeights(state);
  const market = marketIntensity(state);
  const profile = governmentById(state.government);
  const ent = clamp(0.04 * profile.entrepreneurship * (0.35 + market) * (0.45 + state.tech), 0, 0.11);
  const displaced = (state.ai?.displacement ?? 0) * 0.28;
  const employShare = clamp(1 - frictionalUnemployment(state) - ent - displaced, 0.45, 0.97);
  const target = Math.round(laborForce * employShare);
  const raw: { id: string; w: number }[] = [];
  let sum = 0;
  for (const job of JOBS) {
    if (job.id === "entrepreneur") continue;
    let w = weights[job.sector] * job.demand * slotFactor(state, job);
    if (state.policy.minimumWage > job.baseWage + 0.05 && market > 0.4 && job.publicBias < 0.55) {
      w *= clamp(1 - (state.policy.minimumWage - job.baseWage) * 1.2, 0.35, 1);
    }
    raw.push({ id: job.id, w: Math.max(0, w) });
    sum += Math.max(0, w);
  }
  const slots: Record<string, number> = {};
  for (const job of JOBS) slots[job.id] = 0;
  if (sum <= 0 || target <= 0) {
    slots.entrepreneur = Math.round(laborForce * ent);
    return slots;
  }
  let assigned = 0;
  const fractions: { id: string; frac: number }[] = [];
  for (const row of raw) {
    const exact = (row.w / sum) * target;
    const n = Math.floor(exact);
    slots[row.id] = n;
    assigned += n;
    fractions.push({ id: row.id, frac: exact - n });
  }
  fractions.sort((a, b) => b.frac - a.frac || a.id.localeCompare(b.id));
  let i = 0;
  while (assigned < target && fractions.length) {
    const id = fractions[i % fractions.length]!.id;
    slots[id] = (slots[id] ?? 0) + 1;
    assigned++;
    i++;
    if (i > target + fractions.length) break;
  }
  slots.entrepreneur = Math.round(laborForce * ent);
  if (laborForce >= 420) {
    for (const job of JOBS) {
      if (job.demand <= 0 || (slots[job.id] ?? 0) > 0) continue;
      let donor = "";
      let donorN = 0;
      for (const other of JOBS) {
        const n = slots[other.id] ?? 0;
        if (n > donorN) {
          donorN = n;
          donor = other.id;
        }
      }
      if (donor && donorN > 3) {
        slots[donor] = donorN - 1;
        slots[job.id] = 1;
      }
    }
  }
  return slots;
}

function jobFit(agent: Agent, job: JobDef, state: SimState): number {
  let score = 78 - Math.abs(agent.education - job.education) * 0.85;
  score += agent.skill * 0.22;
  score += (agent.o - 50) * (job.creativity - 0.3) * 0.18;
  if (job.sector === "health" || job.sector === "education") score += (agent.a - 50) * 0.12;
  if (job.sector === "military" || job.sector === "security") score += (50 - agent.o) * 0.08 + (agent.c - 50) * 0.05;
  if (job.id === "clergy") score += agent.religiosity * 0.22;
  if (job.id === "politician") {
    score += agent.e * 0.12;
    if (agent.enneagram === 8 || agent.enneagram === 3) score += 8;
  }
  if (job.id === "entrepreneur") {
    score += (agent.o - 42) * 0.2 + (agent.c - 42) * 0.12;
    if (agent.wealth < anchorWage(state) * 14) score -= 80;
    if (agent.enneagram === 3 || agent.enneagram === 8) score += 10;
  }
  if (job.id === "journalist") score += state.policy.speechFreedom * 6;
  const hook = MBTI_HOOK[agent.mbti];
  if (hook && hook.sector === job.sector) score += 7;
  if (agent.enneagram === 2 && (job.sector === "health" || job.sector === "education")) score += 6;
  if (agent.enneagram === 5 && (job.sector === "science" || job.sector === "technology")) score += 7;
  if (agent.enneagram === 4 && job.sector === "culture") score += 6;
  if (state.cpi > 0) score += Math.log(clamp(state.prices[job.sector] / state.cpi, 0.4, 3)) * 22;
  if (agent.job === job.id) score += 8 + agent.c * 0.08;
  return score;
}

function enrolled(agent: Agent, state: SimState): boolean {
  const yr = agent.ageMonths / 12;
  if (yr < 6 || yr >= 18) return false;
  const base = clamp(0.4 + state.policy.education * 0.75, 0, 0.98);
  if (yr < 16 && state.policy.education >= 0.28) return hash01(agent.id, 6) < Math.max(base, 0.9);
  return hash01(agent.id, 6) < base;
}

function higherEd(agent: Agent, state: SimState): boolean {
  const yr = agent.ageMonths / 12;
  if (yr < 18 || yr >= 23) return false;
  if (agent.education < 50) return false;
  return hash01(agent.id, 7) < clamp(state.policy.education * (agent.education / 120) * 1.15, 0, 0.85);
}

function employerFor(agent: Agent, job: JobDef, state: SimState): Agent["employer"] {
  if (job.id === "entrepreneur") return "self";
  const profile = governmentById(state.government);
  const p = job.publicBias * (0.35 + profile.publicSector * 0.9);
  return hash01(agent.id + jobSalt(job.id), 11) < p ? "public" : "private";
}

function assignJobs(state: SimState): void {
  const workers: Agent[] = [];
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const yr = agent.ageMonths / 12;
    if (agent.prisonMonths > 0) {
      agent.job = "prisoner";
      agent.employer = "none";
      agent.makework = false;
      continue;
    }
    if (yr < 6) {
      agent.job = "child";
      agent.employer = "none";
      agent.makework = false;
      continue;
    }
    if (yr >= 66) {
      agent.job = "retired";
      agent.employer = "none";
      agent.makework = false;
      continue;
    }
    if (yr < 18 && enrolled(agent, state)) {
      agent.job = "student";
      agent.employer = "none";
      agent.makework = false;
      continue;
    }
    if (higherEd(agent, state)) {
      agent.job = "student";
      agent.employer = "none";
      agent.makework = false;
      continue;
    }
    workers.push(agent);
  }
  const slots = desiredSlots(state, workers.length);
  const pool = workers.slice();
  const assignment = new Map<number, string>();
  const ordered = JOBS.filter((job) => (slots[job.id] ?? 0) > 0).sort(
    (a, b) => b.education - a.education || b.prestige - a.prestige || a.id.localeCompare(b.id),
  );
  for (const job of ordered) {
    let need = slots[job.id] ?? 0;
    while (need > 0 && pool.length) {
      let bestI = 0;
      let best = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const score = jobFit(pool[i]!, job, state);
        const id = pool[i]!.id;
        const bestId = pool[bestI]!.id;
        if (score > best || (score === best && id < bestId)) {
          best = score;
          bestI = i;
        }
      }
      if (job.id === "entrepreneur" && best < 12) break;
      const [person] = pool.splice(bestI, 1);
      if (!person) break;
      assignment.set(person.id, job.id);
      need--;
    }
  }
  const plan = planningIntensity(state);
  for (const agent of workers) {
    const next = assignment.get(agent.id);
    const prev = JOB_BY_ID[agent.job];
    if (prev && prev.id !== "entrepreneur") agent.lastSector = prev.sector;
    if (next) {
      const job = JOB_BY_ID[next]!;
      agent.job = next;
      agent.employer = employerFor(agent, job, state);
      agent.makework = false;
    } else if (plan > 0.72) {
      agent.job = state.tech < 0.42 ? "farm-laborer" : "civil-servant";
      agent.employer = "public";
      agent.makework = true;
    } else {
      agent.job = "unemployed";
      agent.employer = "none";
      agent.makework = false;
    }
  }
}

function firmAlive(state: SimState, id: number | null): Firm | undefined {
  if (id == null) return undefined;
  return state.firms.find((firm) => firm.id === id && firm.alive);
}

function closeFirm(state: SimState, agent: Agent): void {
  const firm = state.firms.find((item) => item.id === agent.firmId);
  if (firm && firm.alive) {
    agent.wealth += Math.max(0, firm.capital) * 0.72;
    firm.alive = false;
    firm.capital = 0;
  }
  agent.firmId = null;
}

function pickSector(agent: Agent, state: SimState): SectorId {
  const banned = new Set<SectorId>(["public", "military", "religion", "security"]);
  if (agent.lastSector && !banned.has(agent.lastSector)) return agent.lastSector;
  let best: SectorId = "retail";
  let score = -Infinity;
  const options: SectorId[] = ["manufacturing", "retail", "technology", "professional", "hospitality", "construction"];
  for (const sector of options) {
    const value = state.prices[sector] + (sector === "technology" ? state.tech : 0);
    if (value > score) {
      score = value;
      best = sector;
    }
  }
  return best;
}

function foundFirm(state: SimState, agent: Agent, events: SimEvent[]): void {
  const stake = clamp(agent.wealth * 0.34, 80, Math.max(80, agent.wealth * 0.6));
  agent.wealth -= stake;
  const firm: Firm = {
    id: state.nextFirmId++,
    ownerId: agent.id,
    sector: pickSector(agent, state),
    capital: stake,
    profit: 0,
    foundedTick: state.tick,
    alive: true,
  };
  state.firms.push(firm);
  agent.firmId = firm.id;
  agent.employer = "self";
  state.totals.businessesFounded++;
  if (state.tick > 0 && (state.totals.businessesFounded <= 2 || state.totals.businessesFounded % 30 === 0)) {
    emit(state, events, {
      severity: "info",
      type: "business",
      title: `${agent.name} opened a ${SECTOR_LABELS[firm.sector].toLowerCase()} firm`,
      detail: `They put ${Math.round(stake).toLocaleString("en-US")} marks into a new ${SECTOR_LABELS[firm.sector].toLowerCase()} house.`,
    });
  }
}

function syncFirms(state: SimState, events: SimEvent[]): void {
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    if (agent.job === "entrepreneur") {
      const existing = firmAlive(state, agent.firmId);
      if (!existing) foundFirm(state, agent, events);
      else agent.employer = "self";
    } else if (agent.firmId != null) {
      closeFirm(state, agent);
    }
  }
}

function resourceMod(job: JobDef, state: SimState): number {
  const resources = state.config.resources;
  if (job.sector === "agriculture") {
    let mod = clamp((0.45 + resources.arable) * (0.55 + resources.water * 0.55) * (0.75 + resources.climate * 0.3), 0.3, 1.8);
    if (job.id === "fisher") {
      mod *= resources.geography === "landlocked" ? 0.35 : resources.geography === "coastal" || resources.geography === "island" ? 1.28 : 0.8;
    }
    if (shockLevel(state, "disaster") > 0) mod *= 0.84;
    return mod;
  }
  if (job.sector === "extraction") return clamp(0.4 + resources.minerals * 0.85, 0.3, 1.7);
  if (job.sector === "manufacturing" || job.sector === "utilities") return clamp(0.5 + resources.energy * 0.65, 0.35, 1.55);
  if (job.sector === "logistics" && (resources.geography === "coastal" || resources.geography === "island")) return 1.12;
  if (job.sector === "logistics" && resources.geography === "landlocked") return 0.86;
  return 1;
}

function outputUnits(agent: Agent, job: JobDef, state: SimState, tfp: number, shockMod: number): number {
  const skill = 0.55 + 0.45 * (agent.skill / 100);
  const health = 0.64 + 0.36 * (agent.health / 100);
  const marginal = incomeTaxAmount(agent.income, state.policy.incomeModel, state.policy.incomeRate, state.medianWage || anchorWage(state)).marginal;
  let effort = 0.78 + 0.3 * (agent.c / 100) - 0.08 * (agent.n / 100);
  effort *= 1 - marginal * 0.25 * (0.65 + 0.35 * (1 - agent.a / 100));
  if (agent.enneagram === 3) effort += 0.05;
  if (agent.enneagram === 7) effort -= 0.03;
  effort = clamp(effort, 0.5, 1.25);
  let units = job.baseWage * skill * health * effort * tfp * shockMod * resourceMod(job, state) * BALANCE.outputScale;
  const hook = MBTI_HOOK[agent.mbti];
  if (hook && hook.sector === job.sector) units *= 1 + hook.prod;
  if (agent.enneagram === 5 && (job.sector === "science" || job.sector === "technology")) units *= 1.05;
  if (agent.enneagram === 2 && (job.sector === "health" || job.sector === "education")) units *= 1.04;
  if (agent.makework) units *= 0.48;
  if (state.strike > 0) units *= 1 - state.strike;
  const plan = planningIntensity(state);
  if (plan > 0.35 && agent.employer !== "public") units *= 1 - plan * 0.2;
  if (agent.employer === "public") {
    const profile = governmentById(state.government);
    units *= profile.efficiency * (1 - state.policy.corruption * 0.35);
  }
  if (agent.health < 34) units *= 0.55;
  units *= productivityFactor(state, job);
  if (state.government === "ai_technocracy" && agent.employer === "public") {
    const oversight = state.config.ai?.oversight ?? 0.5;
    units *= 0.78 + oversight * 0.32;
    if (oversight < 0.25) units *= 0.88;
  }
  return Math.max(0.05, units);
}

function totalCapital(state: SimState): number {
  let cap = Math.max(0, state.publicCapital);
  for (const firm of state.firms) if (firm.alive) cap += Math.max(0, firm.capital);
  return cap;
}

function saveRate(agent: Agent, state: SimState): number {
  const hook = MBTI_HOOK[agent.mbti];
  let rate = 0.04 + 0.36 * (agent.c / 100) - 0.1 * (agent.e / 100) - 0.05 * (agent.n / 100);
  if (hook) rate += hook.save;
  if (agent.enneagram === 5) rate += 0.05;
  if (agent.enneagram === 7) rate -= 0.05;
  if (agent.enneagram === 3) rate -= 0.02;
  if (shockLevel(state, "recession") > 0) rate += 0.04;
  return clamp(rate, 0, 0.55);
}

/** A modest yield on capital, not the entire monthly surplus. Returns corporate tax collected. */
function payCapitalReturn(state: SimState): number {
  const market = marketIntensity(state);
  let annual = 0.03 + market * 0.035 + shockLevel(state, "boom") * 0.04 - shockLevel(state, "recession") * 0.06;
  annual *= aiProfitTilt(state);
  annual *= 0.65 + state.policy.propertyRights * 0.45;
  annual = clamp(annual, -0.05, 0.12);
  const monthly = annual / 12;
  const comp = complianceOf(state);
  const owners = indexAgents(state.agents);
  let corp = 0;
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    const price = state.prices[firm.sector] / Math.max(0.3, state.cpi);
    const gross = firm.capital * monthly * clamp(price, 0.65, 1.45);
    const tax = Math.max(0, gross) * clamp(state.policy.corporateRate + aiTaxExtra(state), 0, 0.7) * comp;
    const net = gross - tax - firm.capital * 0.0028;
    firm.profit = net;
    corp += tax;
    if (net >= 0) {
      firm.capital += net * 0.35;
      const owner = owners.get(firm.ownerId);
      if (owner?.alive) owner.wealth += net * 0.65;
    } else {
      firm.capital += net;
      if (firm.capital < 40) {
        firm.alive = false;
        firm.capital = 0;
        const owner = owners.get(firm.ownerId);
        if (owner?.alive && owner.firmId === firm.id) {
          owner.firmId = null;
          owner.job = "unemployed";
          owner.employer = "none";
          owner.happiness = clamp(owner.happiness - 6, 0, 100);
        }
        state.totals.bankruptcies++;
      }
    }
  }
  const leak = state.policy.corruption;
  const publicGain = Math.max(0, state.publicCapital) * monthly * 0.4 * (1 - leak * 0.6);
  state.publicCapital = Math.max(0, state.publicCapital * 0.998 + publicGain);
  if (leak > 0.35 && state.publicCapital > 800) {
    const skim = state.publicCapital * leak * 0.008;
    state.publicCapital = Math.max(0, state.publicCapital - skim);
    const insiders = state.agents.filter((agent) => agent.alive && (agent.job === "politician" || agent.job === "tax-collector")).slice(0, 5);
    if (insiders.length) {
      const each = skim / insiders.length;
      for (const insider of insiders) insider.wealth += each;
    }
  }
  return corp;
}

function updatePrices(state: SimState): void {
  const basket = demandBasket(state.tech);
  let total = 0;
  for (const sector of SECTORS) total += state.sectorSupply[sector];
  if (total < 1) total = 1;
  const plan = planningIntensity(state);
  let shortage = 0;
  let food = 0;
  for (const sector of SECTORS) {
    const gap = basket[sector] - state.sectorSupply[sector] / total;
    if (gap > 0) shortage += gap;
    if (sector === "agriculture") food = Math.max(0, gap);
    const adj = clamp(gap * BALANCE.priceAdjust, -BALANCE.priceCapDown, BALANCE.priceCapUp);
    const pulled = state.prices[sector] * (1 + adj * (1 - plan * 0.7));
    state.prices[sector] = clamp(pulled * 0.988 + state.cpi * 0.012, 0.35, 6);
  }
  const annualGdp = Math.max(1, state.realGdp * 12);
  const ratio = Math.max(0, state.debt) / annualGdp;
  if (state.spending > state.revenue && ratio > 0.9) {
    const monetized = clamp((ratio - 0.9) * 0.01, 0, 0.01);
    for (const sector of SECTORS) state.prices[sector] = clamp(state.prices[sector] * (1 + monetized), 0.3, 8);
  }
  let raw = 0;
  for (const sector of SECTORS) raw += basket[sector] * state.prices[sector];
  const years = state.tick / 12;
  const target = Math.max(0.4, state.priceLevel * Math.pow(1.016, years) * pricePassThrough(state));
  if (raw > 0) {
    const rescale = target / raw;
    for (const sector of SECTORS) state.prices[sector] = clamp(state.prices[sector] * rescale, 0.2, 8);
  }
  state.prevCpi = state.cpi > 0 ? state.cpi : 1;
  state.cpi = target;
  state.shortage = clamp(shortage, 0, 1);
  state.foodShortage = clamp(food * (0.35 + plan * 0.9), 0, 1);
}

function growTechnology(state: SimState): void {
  const profile = governmentById(state.government);
  let total = 0;
  for (const sector of SECTORS) total += state.sectorSupply[sector];
  const sciShare = (state.sectorSupply.science + state.sectorSupply.technology) / Math.max(1, total);
  let growth =
    BALANCE.techGrowth *
    profile.innovation *
    (0.4 + state.policy.education * 0.9) *
    (0.5 + state.policy.propertyRights * 0.65) *
    (1 - state.policy.corruption * 0.5);
  growth *= 0.65 + sciShare * 8;
  growth *= 1 + shockLevel(state, "boom") * 0.35 - shockLevel(state, "war") * 0.3 - shockLevel(state, "recession") * 0.25;
  if (planningIntensity(state) > 0.8) growth *= 0.72;
  state.tech = clamp(state.tech + growth, 0.02, 0.985);
}

export function runEconomy(state: SimState, rng: Rng, events: SimEvent[]): void {
  assignJobs(state);
  syncFirms(state, events);
  const pop = Math.max(1, livingCount(state));
  const tfp = (0.74 + 0.48 * state.tech) * (0.9 + 0.14 * Math.tanh(totalCapital(state) / pop / 280));
  let shockMod = 1;
  shockMod *= 1 - shockLevel(state, "pandemic") * 0.12;
  shockMod *= 1 - shockLevel(state, "war") * 0.1;
  shockMod *= 1 - shockLevel(state, "disaster") * 0.06;
  shockMod *= 1 + shockLevel(state, "boom") * 0.07;
  shockMod *= 1 - shockLevel(state, "recession") * 0.08;
  state.sectorSupply = sectorRecord(0);
  const scale = anchorWage(state);
  const market = marketIntensity(state);
  const laborShare = clamp(
    BALANCE.laborShare + state.policy.welfare * BALANCE.laborShareWelfare - market * BALANCE.laborShareMarket,
    0.48,
    0.74,
  );
  const floor = state.policy.minimumWage > 0 ? state.policy.minimumWage * scale * state.cpi : 0;
  let real = 0;
  let nominal = 0;
  let wageBill = 0;
  let builders = 0;
  const incomes: number[] = [];
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const job = JOB_BY_ID[agent.job];
    if (!job) {
      agent.income = 0;
      continue;
    }
    const units = outputUnits(agent, job, state, tfp, shockMod);
    state.sectorSupply[job.sector] += units;
    if (job.sector === "construction") builders++;
    const price = state.prices[job.sector];
    const nominalOut = units * scale * price;
    real += units * scale;
    nominal += nominalOut;
    let pay: number;
    const tilt = wageFactor(state, job);
    if (agent.employer === "public" || agent.makework) {
      pay = nominalOut * (0.84 + 0.18 * (agent.skill / 100)) * tilt;
      if (pay < floor) pay = floor;
      wageBill += pay;
    } else {
      pay = nominalOut * laborShare * tilt;
      if (pay < floor) pay = floor;
    }
    agent.income = pay;
    incomes.push(pay);
  }
  state.realGdp = real;
  state.nominalGdp = nominal;
  state.medianWage = incomes.length ? median(incomes) : scale;
  if (state.config.households) {
    const byId = new Map(state.agents.map((agent) => [agent.id, agent]));
    for (const agent of state.agents) {
      if (!agent.alive || agent.spouseId == null || agent.id > agent.spouseId) continue;
      const spouse = byId.get(agent.spouseId);
      if (!spouse?.alive) continue;
      const meanIncome = (agent.income + spouse.income) / 2;
      agent.income = agent.income * 0.72 + meanIncome * 0.28;
      spouse.income = spouse.income * 0.72 + meanIncome * 0.28;
    }
  }

  let transfers = 0;
  const ubi = state.policy.ubiShare * state.medianWage;
  for (const agent of state.agents) {
    if (!agent.alive) {
      agent.transfer = 0;
      continue;
    }
    let transfer = ubi + aiDividend(state, state.medianWage);
    if (agent.job === "retired") transfer += state.policy.welfare * 0.92 * state.medianWage;
    else if (agent.job === "unemployed") transfer += state.policy.welfare * 0.58 * state.medianWage;
    if (agent.ageMonths < 18 * 12) transfer += state.policy.welfare * 0.12 * state.medianWage;
    if (agent.prisonMonths > 0) transfer = ubi * 0.35;
    agent.transfer = transfer;
    transfers += transfer;
  }

  const comp = complianceOf(state);
  const vatComp = clamp(comp + 0.1, 0.2, 0.99);
  let incomeTax = 0;
  let wealthTax = 0;
  let vat = 0;
  let landTax = 0;
  const billBase = currentHousingBill(state, pop);
  state.housingBill = billBase;
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    let incomeDue = incomeTaxAmount(agent.income, state.policy.incomeModel, state.policy.incomeRate, state.medianWage).tax * comp;
    incomeDue *= 0.9 + 0.1 * (agent.c / 100);
    if (agent.enneagram === 1) incomeDue *= 1.05;
    if (agent.enneagram === 8) incomeDue *= 0.92;
    const wealthDue = Math.max(0, agent.wealth) * (state.policy.wealthRate / 12) * comp;
    if (
      state.policy.wealthRate > 0.02 &&
      agent.wealth > state.medianWage * 80 &&
      agent.o > 62 &&
      market > 0.55 &&
      state.policy.propertyRights > 0.55 &&
      rng.chance(0.012 + state.policy.wealthRate * 0.8)
    ) {
      agent.wealth *= 0.88;
      if (state.tick - state.lastCapitalFlightTick > 12) {
        emit(state, events, {
          severity: "notable",
          type: "capital",
          title: "Capital left the jurisdiction",
          detail: "High wealth taxes and open property rights gave large holders a door. Some of them used it.",
        });
        state.lastCapitalFlightTick = state.tick;
      }
    }
    const housingWealth = Math.min(Math.max(0, agent.wealth), billBase * 90);
    const landDue = housingWealth * (state.policy.landRate / 12) * comp;
    const disposable = agent.income + agent.transfer - incomeDue - wealthDue - landDue;
    const yr = agent.ageMonths / 12;
    const region = agent.region === 0 ? 1.18 : agent.region === 2 ? 0.74 : 1;
    const household = billBase * region;
    const rentDue = yr < 18 ? 0 : agent.spouseId == null ? household * 0.7 : agent.id < agent.spouseId ? household : 0;
    const subsistence = BALANCE.subsistence * state.cpi * (yr < 16 ? 0.55 : 1);
    const cash = Math.max(0, disposable);
    const need = subsistence + rentDue;
    let rate = saveRate(agent, state);
    if (cash < need * 1.2) rate = Math.min(rate, 0.04);
    let budget = cash * (1 - rate);
    if (budget < need && agent.wealth > 0) budget += Math.min(agent.wealth * 0.08, need - budget);
    const rentPaid = Math.min(rentDue, budget);
    budget -= rentPaid;
    const vatRate = state.policy.consumptionRate * vatComp;
    const spend = budget / (1 + vatRate);
    const vatDue = spend * vatRate;
    const upkeep = Math.max(0, agent.wealth - state.medianWage * 48) * 0.0022;
    agent.wealth = agent.wealth + disposable - spend - vatDue - rentPaid - upkeep;
    if (agent.wealth < -subsistence) agent.wealth = -subsistence;
    incomeTax += incomeDue;
    wealthTax += wealthDue;
    vat += vatDue;
    landTax += landDue;
  }

  const corp = payCapitalReturn(state);
  const laborBill = incomes.reduce((sum, value) => sum + value, 0);
  const socialRate = clamp(0.035 + state.policy.welfare * 0.07 + state.policy.healthcare * 0.05, 0, 0.2);
  const socialTax = laborBill * socialRate * comp;

  const profile = governmentById(state.government);
  const annualGdp = Math.max(1, state.realGdp * 12);
  const debtRatio = Math.max(0, state.debt) / annualGdp;
  const interestRate = clamp(0.022 + debtRatio * 0.03 + (debtRatio > 1.3 ? 0.02 : 0), 0.015, 0.14);
  const interest = Math.max(0, state.debt) * interestRate / 12;
  const serviceShare =
    0.045 +
    state.policy.healthcare * 0.035 +
    state.policy.education * 0.03 +
    state.policy.policing * 0.015 +
    profile.militaryBias * 0.02 +
    profile.publicSector * 0.025 +
    shockLevel(state, "war") * 0.045 +
    shockLevel(state, "pandemic") * 0.02;
  const services = Math.max(state.realGdp * serviceShare, wageBill * 0.42) * (0.82 + profile.efficiency * 0.18);
  let revenue = incomeTax + socialTax + wealthTax + vat + landTax + corp + state.estateWindfall;
  if (state.debt < 0) revenue += -state.debt * 0.015 / 12;
  let spending = (services + transfers + interest) * (1 + state.policy.corruption * 0.16);
  const balance = revenue - spending;
  state.revenue = revenue;
  state.spending = spending;
  state.debt -= balance;
  state.totals.taxIncome += incomeTax + socialTax;
  state.totals.taxWealth += wealthTax;
  state.totals.taxVat += vat;
  state.totals.taxLand += landTax;
  state.totals.taxCorporate += corp;
  state.estateWindfall = 0;

  if (state.austerityMonths > 0) state.austerityMonths--;
  if (debtRatio > BALANCE.austerityDebtRatio && balance < 0 && state.austerityMonths === 0) {
    state.austerityMonths = 18;
    emit(state, events, {
      severity: "notable",
      type: "austerity",
      title: "The treasury forced a cut",
      detail: `Debt reached ${(debtRatio * 100).toFixed(0)}% of annual output. Welfare and public services were pared back for a year and a half.`,
    });
  }
  if (state.defaultCooldown > 0) state.defaultCooldown--;
  const ratioAfter = Math.max(0, state.debt) / annualGdp;
  if (ratioAfter > BALANCE.defaultDebtRatio && balance < 0 && state.defaultCooldown === 0) {
    state.debt *= 0.5;
    for (const agent of state.agents) if (agent.alive) agent.wealth *= 0.93;
    for (const firm of state.firms) if (firm.alive) firm.capital *= 0.82;
    state.stability = clamp(state.stability - 16, 3, 96);
    for (const sector of SECTORS) state.prices[sector] = clamp(state.prices[sector] * 1.035, 0.3, 8);
    state.priceLevel *= 1.06;
    state.defaultCooldown = 36;
    emit(state, events, {
      severity: "critical",
      type: "default",
      title: "The state defaulted",
      detail: "Bondholders took a haircut, prices jumped, and every balance sheet in the country got smaller.",
    });
  }

  state.housingStock *= 0.9982;
  state.housingStock += builders * 0.45 * (0.55 + state.tech);
  updatePrices(state);
  growTechnology(state);
  void rng;
}

function currentHousingBill(state: SimState, pop: number): number {
  const pressure = pop / Math.max(50, state.housingStock);
  return BALANCE.housingBase * state.cpi * clamp(pressure, 0.55, 2.5) * (1 - 0.45 * state.policy.landRate);
}
