import { BALANCE } from "./balance.js";
import { GOVERNMENTS, MONTHS, governmentById, sectorRecord } from "./catalog.js";
import { clamp, taxFromBands, years } from "./stats.js";
import {
  EMPTY_INSTITUTION_POINT,
  type Agent,
  type GovernmentId,
  type HistoryPoint,
  type IncomeTaxModel,
  type PolicyState,
  type SectorId,
  type ShockKind,
  type SimEvent,
  type SimState,
} from "./types.js";
import { SECTORS } from "./types.js";

export function clockOf(tick: number): { year: number; month: number; monthName: string; label: string } {
  if (tick <= 0) return { year: 0, month: 0, monthName: "Founding", label: "Founding" };
  const year = Math.floor((tick - 1) / 12) + 1;
  const monthIndex = (tick - 1) % 12;
  const monthName = MONTHS[monthIndex] ?? "January";
  return { year, month: monthIndex + 1, monthName, label: `Year ${year}, ${monthName}` };
}

export function shockLevel(state: SimState, kind: ShockKind): number {
  for (const shock of state.shocks) if (shock.kind === kind) return shock.severity;
  return 0;
}

export function anchorWage(state: SimState): number {
  return BALANCE.medianWageBase + state.tech * BALANCE.medianWageTech;
}

export function planningIntensity(state: SimState): number {
  let p = state.config.economy === "planned" ? 1 : state.config.economy === "mixed" ? 0.38 : 0.05;
  const id = state.government;
  if (id === "communism") p = Math.max(p, 0.88);
  if (id === "socialism") p = Math.max(p, 0.5);
  if (id === "one_party_state") p = Math.max(p, 0.72);
  if (id === "anarchy") p = 0;
  if (id === "minarchy") p = Math.min(p, 0.08);
  return clamp(p, 0, 1);
}

export function marketIntensity(state: SimState): number {
  return 1 - planningIntensity(state) * 0.85;
}

export function livingCount(state: SimState): number {
  let n = 0;
  for (const agent of state.agents) if (agent.alive) n++;
  return n;
}

export function indexAgents(agents: Agent[]): Map<number, Agent> {
  const map = new Map<number, Agent>();
  for (const agent of agents) map.set(agent.id, agent);
  return map;
}

export function popCap(state: SimState): number {
  return Math.min(
    BALANCE.absolutePopCap,
    Math.max(state.config.population * BALANCE.popCapMultiplier, state.config.population + 300),
  );
}

export function mbtiOf(o: number, c: number, e: number, a: number): string {
  return `${e >= 50 ? "E" : "I"}${o >= 50 ? "N" : "S"}${a >= 50 ? "F" : "T"}${c >= 50 ? "J" : "P"}`;
}

export function enneagramOf(p: { o: number; c: number; e: number; a: number; n: number }): number {
  const scores = [
    0,
    p.c * 0.7 + (100 - p.n) * 0.2 + (100 - p.o) * 0.1,
    p.a * 0.6 + p.e * 0.25 + p.c * 0.15,
    p.e * 0.45 + p.c * 0.35 + (100 - p.a) * 0.2,
    p.o * 0.35 + p.n * 0.4 + (100 - p.e) * 0.25,
    (100 - p.e) * 0.4 + p.o * 0.35 + p.c * 0.25,
    p.n * 0.35 + p.a * 0.35 + p.c * 0.3,
    p.e * 0.5 + p.o * 0.35 + (100 - p.c) * 0.15,
    (100 - p.a) * 0.4 + p.e * 0.3 + (100 - p.n) * 0.3,
    p.a * 0.4 + (100 - p.n) * 0.35 + (100 - p.c) * 0.25,
  ];
  let best = 1;
  for (let i = 2; i <= 9; i++) if ((scores[i] ?? 0) > (scores[best] ?? 0)) best = i;
  return best;
}

export function incomeTaxAmount(
  income: number,
  model: IncomeTaxModel,
  rate: number,
  medianWage: number,
): { tax: number; marginal: number } {
  const r = clamp(rate, 0, 0.75);
  const m = Math.max(1, medianWage);
  if (income <= 0 || r <= 0) return { tax: 0, marginal: 0 };
  if (model === "flat") return { tax: income * r, marginal: r };
  if (model === "regressive") {
    return taxFromBands(income, [
      { up: 0.75 * m, rate: r },
      { up: 2 * m, rate: r * 0.62 },
      { up: Number.POSITIVE_INFINITY, rate: r * 0.34 },
    ]);
  }
  return taxFromBands(income, [
    { up: 0.45 * m, rate: 0 },
    { up: m, rate: r * 0.28 },
    { up: 2 * m, rate: r * 0.55 },
    { up: 4 * m, rate: r * 0.82 },
    { up: Number.POSITIVE_INFINITY, rate: r },
  ]);
}

export function complianceOf(state: SimState): number {
  const profile = governmentById(state.government);
  let c = 0.58 + (1 - state.policy.corruption) * 0.32 + state.policy.policing * 0.08;
  c *= 0.72 + 0.28 * profile.efficiency;
  if (profile.id === "anarchy") c *= 0.32;
  if (profile.id === "minarchy") c = Math.min(c, 0.9);
  return clamp(c, 0.12, 0.98);
}

export function annualDeathProb(
  ageYears: number,
  health: number,
  healthcare: number,
  pandemic: number,
  war: number,
  sex: "f" | "m",
): number {
  let base: number;
  if (ageYears < 1) base = BALANCE.deathInfant;
  else if (ageYears < 15) base = BALANCE.deathChild;
  else base = BALANCE.deathScale * Math.exp((ageYears - BALANCE.deathAgeOffset) / BALANCE.deathAgeDiv);
  const healthMod = clamp(1.28 - health / 145, 0.42, 1.85);
  const careMod = clamp(1.22 - healthcare * 0.55, 0.55, 1.35);
  let p = base * healthMod * careMod;
  if (pandemic > 0) {
    const ageFactor = ageYears > 65 ? 2 : ageYears < 15 ? 0.3 : 0.8;
    p *= 1 + pandemic * 1.8 * ageFactor * (1.25 - healthcare * 0.7);
  }
  if (war > 0 && ageYears >= 18 && ageYears <= 42 && sex === "m") p *= 1 + war * 1.15;
  else if (war > 0) p *= 1 + war * 0.1;
  return clamp(p, 0, 0.85);
}

export function lifeExpectancy(health: number, healthcare: number, pandemic: number, war: number): number {
  let lx = 1;
  let lived = 0;
  for (let age = 0; age < 110; age++) {
    lived += lx;
    const qf = annualDeathProb(age + 0.5, health, healthcare, pandemic, war, "f");
    const qm = annualDeathProb(age + 0.5, health, healthcare, pandemic, war, "m");
    lx *= 1 - clamp((qf + qm) / 2, 0, 0.92);
    if (lx < 0.001) break;
  }
  return lived;
}

export function refreshPolicy(state: SimState): void {
  const profile = governmentById(state.government);
  const user = state.config.policies;
  const tax = state.config.taxation;
  const drift = state.drift;
  const cap = BALANCE.maxDrift;
  const d = (n: number) => clamp(n, -cap, cap);
  const austerity = state.austerityMonths > 0 ? 0.84 : 1;
  let welfare = clamp(user.welfare + d(drift.welfare), 0, 1) * austerity;
  let healthcare = clamp(user.healthcare + d(drift.healthcare), 0, 1) * (state.austerityMonths > 0 ? 0.9 : 1);
  let education = clamp(user.education + d(drift.education), 0, 1) * (state.austerityMonths > 0 ? 0.9 : 1);
  let policing = clamp(Math.max(user.policing + d(drift.policing), profile.coercion * 0.5), 0, 1);
  let speech = clamp(user.speechFreedom, profile.speechFloor, profile.speechCap);
  let property = clamp(user.propertyRights, profile.propertyFloor, profile.propertyCap);
  let corruption = clamp(user.corruption + profile.corruptionBias, 0, 1);
  if (profile.id === "ai_technocracy") {
    const oversight = state.config.ai?.oversight ?? 0.5;
    corruption = clamp(corruption - 0.2 + (1 - oversight) * 0.32, 0, 1);
    speech = clamp(speech * (0.28 + oversight * 0.78), profile.speechFloor, profile.speechCap);
    if (oversight < 0.3) policing = clamp(policing + 0.16, 0, 1);
  }
  let incomeRate = clamp(tax.incomeRate + d(drift.incomeRate), 0, 0.7);
  let ubiShare = clamp(tax.ubiShare + d(drift.ubiShare), 0, 0.5) * austerity;
  if (profile.id === "anarchy") {
    incomeRate *= 0.22;
    policing *= 0.25;
    welfare *= 0.28;
    healthcare *= 0.4;
    education *= 0.38;
    ubiShare *= 0.15;
    corruption = Math.max(corruption, 0.5);
    speech = Math.max(speech, 0.75);
    property = Math.min(property, profile.propertyCap);
  }
  const policy: PolicyState = {
    minimumWage: clamp(user.minimumWage, 0, 1),
    welfare: clamp(welfare, 0, 1),
    policing: clamp(policing, 0, 1),
    speechFreedom: clamp(speech, 0, 1),
    propertyRights: clamp(property, 0, 1),
    immigration: clamp(user.immigration, 0, 1),
    healthcare: clamp(healthcare, 0, 1),
    education: clamp(education, 0, 1),
    corruption: clamp(corruption, 0, 1),
    incomeRate,
    ubiShare,
    wealthRate: tax.wealthRate,
    consumptionRate: tax.consumptionRate,
    landRate: tax.landRate,
    corporateRate: tax.corporateRate,
    incomeModel: tax.incomeModel,
  };
  const lag = state.policyLag ?? 0;
  if (lag > 0 && state.policy) {
    const weight = 1 / lag;
    const mix = (from: number, to: number) => from + (to - from) * weight;
    const prev = state.policy;
    state.policy = {
      ...policy,
      minimumWage: mix(prev.minimumWage, policy.minimumWage),
      welfare: mix(prev.welfare, policy.welfare),
      policing: mix(prev.policing, policy.policing),
      speechFreedom: mix(prev.speechFreedom, policy.speechFreedom),
      propertyRights: mix(prev.propertyRights, policy.propertyRights),
      immigration: mix(prev.immigration, policy.immigration),
      healthcare: mix(prev.healthcare, policy.healthcare),
      education: mix(prev.education, policy.education),
      corruption: mix(prev.corruption, policy.corruption),
      incomeRate: mix(prev.incomeRate, policy.incomeRate),
      ubiShare: mix(prev.ubiShare, policy.ubiShare),
      wealthRate: mix(prev.wealthRate, policy.wealthRate),
      consumptionRate: mix(prev.consumptionRate, policy.consumptionRate),
      landRate: mix(prev.landRate, policy.landRate),
      corporateRate: mix(prev.corporateRate, policy.corporateRate),
    };
    state.policyLag = lag - 1;
  } else {
    state.policy = policy;
  }
}

export function emit(
  state: SimState,
  events: SimEvent[],
  event: Omit<SimEvent, "id" | "tick" | "year" | "month">,
): void {
  const clock = clockOf(state.tick);
  const full: SimEvent = {
    id: state.nextEventId++,
    tick: state.tick,
    year: clock.year,
    month: clock.month,
    ...event,
  };
  state.recentEvents.push(full);
  if (state.recentEvents.length > BALANCE.historyEvents) {
    state.recentEvents.splice(0, state.recentEvents.length - BALANCE.historyEvents);
  }
  events.push(full);
}

export function sectorWeights(state: SimState): Record<SectorId, number> {
  const tech = state.tech;
  const resources = state.config.resources;
  const policy = state.policy;
  const profile = governmentById(state.government);
  const market = marketIntensity(state);
  const smooth = Math.sin(clamp(tech, 0, 1) * Math.PI);
  const geo = resources.geography === "coastal" || resources.geography === "island" ? 1.2 : resources.geography === "landlocked" ? 0.84 : 1;
  const weights = sectorRecord(0);
  weights.agriculture = (0.56 * (1 - tech) + 0.05) * (0.45 + resources.arable) * (0.6 + resources.water * 0.45);
  weights.extraction = (0.09 - 0.045 * tech) * (0.4 + resources.minerals) * (0.6 + resources.energy * 0.45);
  weights.manufacturing = (0.07 + 0.16 * smooth) * (0.62 + resources.energy * 0.45);
  weights.construction = 0.05 + 0.03 * resources.urbanization + shockLevel(state, "disaster") * 0.02;
  weights.utilities = (0.015 + 0.03 * tech) * (0.55 + resources.energy * 0.5);
  weights.logistics = (0.025 + 0.05 * tech) * geo;
  weights.hospitality = 0.02 + 0.055 * tech;
  weights.retail = 0.04 + 0.075 * tech;
  weights.finance = (0.008 + 0.065 * tech) * (0.25 + market * 0.9);
  weights.professional = 0.015 + 0.07 * tech;
  weights.technology = Math.max(0, tech - 0.28) * 0.18 * (0.35 + market);
  weights.science = (0.006 + 0.04 * tech) * (0.4 + policy.education);
  weights.education = 0.025 + 0.09 * policy.education;
  weights.health = 0.015 + 0.08 * policy.healthcare + shockLevel(state, "pandemic") * 0.02;
  weights.public = 0.03 + 0.09 * profile.publicSector;
  weights.security = 0.014 + 0.05 * policy.policing;
  weights.military = 0.015 + 0.07 * profile.militaryBias + shockLevel(state, "war") * 0.07;
  weights.culture = (0.01 + 0.04 * tech) * (0.35 + policy.speechFreedom);
  weights.personal = 0.03 + 0.035 * tech;
  weights.religion = 0.008 + 0.07 * profile.clergyBias + (state.religiosityEma / 100) * 0.025;
  if (state.cpi > 0) {
    for (const sector of SECTORS) {
      const signal = clamp(state.prices[sector] / state.cpi, 0.45, 2.4);
      weights[sector] *= Math.pow(signal, 0.55 + market * 0.45);
      if (weights[sector] < 0) weights[sector] = 0;
    }
  }
  return weights;
}

export function demandBasket(tech: number): Record<SectorId, number> {
  const t = clamp(tech, 0, 1);
  const raw = sectorRecord(0);
  raw.agriculture = 0.32 * (1 - t) + 0.07;
  raw.extraction = 0.05 - 0.02 * t;
  raw.manufacturing = 0.1 + 0.05 * t;
  raw.construction = 0.06;
  raw.utilities = 0.02 + 0.025 * t;
  raw.logistics = 0.03 + 0.03 * t;
  raw.hospitality = 0.03 + 0.04 * t;
  raw.retail = 0.05 + 0.045 * t;
  raw.finance = 0.012 + 0.05 * t;
  raw.professional = 0.02 + 0.05 * t;
  raw.technology = 0.006 + 0.07 * t;
  raw.science = 0.006 + 0.025 * t;
  raw.education = 0.03 + 0.03 * t;
  raw.health = 0.03 + 0.04 * t;
  raw.public = 0.05;
  raw.security = 0.02;
  raw.military = 0.02;
  raw.culture = 0.012 + 0.03 * t;
  raw.personal = 0.04;
  raw.religion = 0.016;
  let sum = 0;
  for (const sector of SECTORS) sum += raw[sector];
  if (sum <= 0) sum = 1;
  for (const sector of SECTORS) raw[sector] /= sum;
  return raw;
}

export function zeroHistory(government: GovernmentId): HistoryPoint {
  return {
    tick: 0,
    year: 0,
    month: 0,
    population: 0,
    births: 0,
    deaths: 0,
    gdp: 0,
    gdpPerCapita: 0,
    gdpIndex: 100,
    inflationAnnual: 0,
    unemployment: 0,
    gini: 0,
    happiness: 0,
    health: 0,
    lifeExpectancy: 70,
    crimeRate: 0,
    revenue: 0,
    spending: 0,
    balance: 0,
    debt: 0,
    debtToGdp: 0,
    stability: 50,
    approval: 50,
    protest: 0,
    housingCost: 0,
    medianWage: 0,
    medianWealth: 0,
    businesses: 0,
    technology: 0,
    government,
    immigrants: 0,
    emigrants: 0,
    marriages: 0,
    students: 0,
    prisoners: 0,
    cpi: 1,
    mobility: 0,
    shortage: 0,
    arrests: 0,
    sp500: 100,
    nasdaq: 100,
    gold: 100,
    silver: 100,
    bitcoin: 100,
    policyRate: 0.04,
    aiCapability: 0,
    aiAdoption: 0,
    aiTrust: 62,
    aiDisplacement: 0,
    aiProductivity: 1,
    bankSolvency: 0.8,
    credit: 0,
    moneyIndex: 100,
    oil: 100,
    yield10y: 5.2,
    dollar: 100,
    institutions: { ...EMPTY_INSTITUTION_POINT },
  };
}

export function ageOf(agent: Agent): number {
  return years(agent.ageMonths);
}

export const GOVERNMENT_COUNT = GOVERNMENTS.length;
