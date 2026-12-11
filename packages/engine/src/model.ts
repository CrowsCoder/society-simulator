import { ageMonthsFromProfile, calibrationById } from "./calibration.js";
import { BALANCE } from "./balance.js";
import { blankAi, stepAi } from "./ai.js";
import { GOVERNMENTS, JOB_BY_ID, MBTI_HOOK, MBTI_TYPES, REGION_NAMES, governmentById, sectorRecord } from "./catalog.js";
import { makeConfig } from "./config.js";
import { runEconomy } from "./economy.js";
import { reloadLocalTape } from "./local-tape.js";
import { applyInstitutionFiscal, blankRealm, ensureRealm, finishMarkets, mediaDriftScale, mediaProtestAdd, mediaVoteTilt, stampInstitutions, stepInstitutions } from "./institutions.js";
import { blankFinance, updateFinance } from "./markets.js";
import { attachNetworks, spreadBeliefs } from "./networks.js";
import { familyName, personName } from "./names.js";
import { createRng, type Rng } from "./rng.js";
import { clamp, gini, median } from "./stats.js";
import {
  ageOf,
  anchorWage,
  annualDeathProb,
  clockOf,
  emit,
  enneagramOf,
  indexAgents,
  lifeExpectancy,
  livingCount,
  mbtiOf,
  popCap,
  refreshPolicy,
  shockLevel,
  zeroHistory,
} from "./sim-helpers.js";
import type {
  Agent,
  GovernmentId,
  HistoryPoint,
  SectorId,
  Shock,
  ShockKind,
  SimConfig,
  SimEvent,
  SimState,
} from "./types.js";

export interface RunResult {
  state: SimState;
  history: HistoryPoint[];
  events: SimEvent[];
}

function shell(id: number): Agent {
  return {
    id,
    name: "",
    alive: true,
    emigrated: false,
    sex: "f",
    ageMonths: 0,
    health: 72,
    education: 10,
    skill: 20,
    wealth: 0,
    income: 0,
    transfer: 0,
    job: "",
    employer: "none",
    makework: false,
    firmId: null,
    lastSector: null,
    o: 50,
    c: 50,
    e: 50,
    a: 50,
    n: 50,
    mbti: "ISTJ",
    enneagram: 9,
    happiness: 0,
    phys: 50,
    safety: 50,
    belonging: 50,
    esteem: 50,
    actualization: 50,
    criminality: 0.12,
    economicLean: 0,
    socialLean: 0,
    religiosity: 35,
    loyalty: 50,
    spouseId: null,
    parentIds: [],
    originClass: 2,
    classNow: 2,
    region: 1,
    prisonMonths: 0,
    crimesCommitted: 0,
    timesJailed: 0,
    childCount: 0,
    birthTick: 0,
    deathTick: null,
    links: [],
  };
}

function trait(rng: Rng): number {
  return clamp(rng.gaussian(50, 16), 4, 96);
}

function paintPersonality(agent: Agent, rng: Rng): void {
  agent.o = trait(rng);
  agent.c = trait(rng);
  agent.e = trait(rng);
  agent.a = trait(rng);
  agent.n = trait(rng);
  agent.mbti = mbtiOf(agent.o, agent.c, agent.e, agent.a);
  agent.enneagram = enneagramOf(agent);
  agent.religiosity = clamp(rng.gaussian(36, 18) + (50 - agent.o) * 0.35, 0, 100);
}

function derivedMind(agent: Agent, rng: Rng): void {
  const yr = ageOf(agent);
  if (yr < 6) agent.education = clamp(yr * 4, 0, 24);
  else {
    const adult = 24 + (agent.o > 0 ? 0 : 0) + (agent.originClass - 2) * 11 + rng.gaussian(0, 8);
    const techBoost = 36;
    const progress = clamp((yr - 6) / 16, 0.2, 1);
    agent.education = clamp((22 + techBoost * 0 + adult) * (yr < 22 ? progress : 1), 3, 97);
  }
  agent.skill = clamp(agent.education * 0.62 + agent.c * 0.26 + rng.gaussian(0, 6), 5, 98);
  agent.health = clamp(78 - Math.max(0, yr - 48) * 0.5 + rng.gaussian(0, 6), 20, 97);
  agent.criminality = clamp(
    0.08 + 0.28 * (1 - agent.a / 100) + 0.16 * (agent.n / 100) + 0.14 * (1 - agent.c / 100) - 0.12 * (agent.education / 100) + rng.gaussian(0, 0.03),
    0.02,
    0.86,
  );
  agent.economicLean = clamp((50 - agent.a) * 0.25 + (agent.originClass - 2) * 14 - (agent.o - 50) * 0.12 + rng.gaussian(0, 11), -100, 100);
  agent.socialLean = clamp((50 - agent.o) * 0.85 + agent.religiosity * 0.32 + (agent.c - 50) * 0.1 + rng.gaussian(0, 9), -100, 100);
}

function assignWealth(agents: Agent[], rng: Rng, giniTarget: number, tech: number): void {
  const g = clamp(giniTarget, 0.18, 0.86);
  const alpha = (1 / g + 1) / 2;
  const raw: number[] = [];
  for (let i = 0; i < agents.length; i++) {
    const u = clamp(rng.next(), 0.004, 0.996);
    raw.push(Math.pow(1 - u, -1 / alpha));
  }
  const avg = raw.reduce((s, v) => s + v, 0) / Math.max(1, raw.length);
  const targetMean = 2200 * (0.45 + tech);
  for (let i = 0; i < agents.length; i++) {
    const agent = agents[i]!;
    agent.wealth = ((raw[i] ?? 1) / avg) * targetMean;
    if (agent.ageMonths < 18 * 12) agent.wealth *= 0.06;
  }
}

function assignQuintiles(agents: Agent[], setOrigin: boolean): void {
  const adults = agents.filter((agent) => agent.alive && agent.ageMonths >= 18 * 12);
  const sorted = adults.slice().sort((a, b) => a.wealth - b.wealth || a.id - b.id);
  const n = sorted.length;
  for (let i = 0; i < n; i++) {
    const q = Math.min(4, Math.floor((i * 5) / Math.max(1, n)));
    sorted[i]!.classNow = q;
    if (setOrigin) sorted[i]!.originClass = q;
  }
}

function ensurePersonalities(agents: Agent[]): void {
  if (agents.length < 64) return;
  const used = new Set<number>();
  const have = new Set(agents.map((agent) => agent.mbti));
  for (const type of MBTI_TYPES) {
    if (have.has(type)) continue;
    const e = type[0] === "E" ? 74 : 26;
    const o = type[1] === "N" ? 74 : 26;
    const a = type[2] === "F" ? 74 : 26;
    const c = type[3] === "J" ? 74 : 26;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < agents.length; i++) {
      if (used.has(i)) continue;
      const agent = agents[i]!;
      const d = Math.abs(agent.o - o) + Math.abs(agent.c - c) + Math.abs(agent.e - e) + Math.abs(agent.a - a);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) continue;
    const agent = agents[best]!;
    agent.o = o;
    agent.c = c;
    agent.e = e;
    agent.a = a;
    agent.mbti = type;
    agent.enneagram = enneagramOf(agent);
    used.add(best);
    have.add(type);
  }
  const haveE = new Set(agents.map((agent) => agent.enneagram));
  let cursor = 0;
  for (let k = 1; k <= 9; k++) {
    if (haveE.has(k)) continue;
    while (cursor < agents.length && used.has(cursor)) cursor++;
    const agent = agents[cursor];
    if (!agent) break;
    agent.enneagram = k;
    used.add(cursor);
    haveE.add(k);
    cursor++;
  }
}

function marryFounders(agents: Agent[], rng: Rng): void {
  for (const region of [0, 1, 2] as const) {
    const women = agents.filter((a) => a.region === region && a.sex === "f" && a.ageMonths >= 22 * 12 && a.ageMonths <= 58 * 12);
    const men = agents.filter((a) => a.region === region && a.sex === "m" && a.ageMonths >= 22 * 12 && a.ageMonths <= 58 * 12);
    women.sort((a, b) => a.ageMonths - b.ageMonths || a.id - b.id);
    men.sort((a, b) => a.ageMonths - b.ageMonths || a.id - b.id);
    const n = Math.min(women.length, men.length);
    for (let i = 0; i < n; i++) {
      const a = women[i]!;
      const b = men[i]!;
      if (Math.abs(a.ageMonths - b.ageMonths) > 16 * 12) continue;
      if (!rng.chance(0.7)) continue;
      a.spouseId = b.id;
      b.spouseId = a.id;
    }
  }
}

function blankState(config: SimConfig, agents: Agent[], rngState: number): SimState {
  const profile = governmentById(config.government);
  let relig = 0;
  for (const agent of agents) relig += agent.religiosity;
  return {
    version: 1,
    config,
    tick: 0,
    rngState,
    status: "running",
    pastEnd: false,
    nextAgentId: agents.length + 1,
    nextFirmId: 1,
    nextEventId: 1,
    agents,
    firms: [],
    government: config.government,
    drift: { welfare: 0, policing: 0, healthcare: 0, education: 0, incomeRate: 0, ubiShare: 0 },
    policy: {
      ...config.policies,
      incomeRate: config.taxation.incomeRate,
      ubiShare: config.taxation.ubiShare,
      wealthRate: config.taxation.wealthRate,
      consumptionRate: config.taxation.consumptionRate,
      landRate: config.taxation.landRate,
      corporateRate: config.taxation.corporateRate,
      incomeModel: config.taxation.incomeModel,
    },
    shocks: [],
    prices: sectorRecord(1),
    sectorSupply: sectorRecord(0),
    cpi: 1,
    prevCpi: 1,
    priceLevel: 1,
    tech: config.technology,
    debt: 0,
    publicCapital: config.population * (28 + 55 * config.technology) * (0.45 + profile.publicSector),
    housingStock: config.population * (1.05 + 0.35 * config.technology),
    housingBill: BALANCE.housingBase,
    stability: profile.stabilityBase,
    protest: 0,
    strike: 0,
    shortage: 0,
    foodShortage: 0,
    incumbent: profile.econ > 15 ? "order" : "reform",
    leaderId: null,
    leaderName: profile.id === "anarchy" ? "No central authority" : "Caretaker council",
    leaderTitle: profile.title,
    monthsToElection: profile.elections === "none" ? -1 : profile.electionMonths,
    austerityMonths: 0,
    defaultCooldown: 0,
    defeatMonths: 0,
    religiosityEma: agents.length ? relig / agents.length : 40,
    medianWage: anchorWage({ tech: config.technology } as SimState),
    happinessMean: 55,
    prevRealGdpPc: 0,
    lastProtestBand: 0,
    lastCapitalFlightTick: -100,
    estateWindfall: 0,
    monthBirths: 0,
    monthDeaths: 0,
    monthCrimes: 0,
    monthArrests: 0,
    monthMarriages: 0,
    monthImmigrants: 0,
    monthEmigrants: 0,
    realGdp: 0,
    nominalGdp: 0,
    revenue: 0,
    spending: 0,
    totals: {
      births: 0,
      deaths: 0,
      crimes: 0,
      arrests: 0,
      marriages: 0,
      revolutions: 0,
      elections: 0,
      businessesFounded: 0,
      bankruptcies: 0,
      immigrants: 0,
      emigrants: 0,
      taxIncome: 0,
      taxWealth: 0,
      taxVat: 0,
      taxLand: 0,
      taxCorporate: 0,
    },
    accumulators: { byMbti: {}, byJob: {}, byEnneagram: {}, byOriginClass: {} },
    recentEvents: [],
    governmentHistory: [],
    initial: zeroHistory(config.government),
    macro: zeroHistory(config.government),
    baseGdpPerCapita: 0,
    policyLag: 0,
    finance: {
      policyRate: 0.04,
      moneyIndex: 100,
      credit: 0,
      bankSolvency: 0.8,
      risk: 0.1,
      crashMonths: 0,
      markets: { sp500: 100, nasdaq: 100, gold: 100, silver: 100, bitcoin: 100 },
    },
    courtBacklog: 0,
    markers: [],
    ai: blankAi(config.ai),
    realm: blankRealm(config.institutions),
  };
}

export function createWorld(raw: SimConfig): SimState {
  reloadLocalTape();
  const config = makeConfig(raw);
  config.name = raw.name ? makeConfig(raw).name : config.name;
  const rng = createRng(config.seed);
  const agents: Agent[] = [];
  const capitalCut = 0.18 + config.resources.urbanization * 0.42;
  const heartCut = capitalCut + 0.34;
  for (let i = 0; i < config.population; i++) {
    const agent = shell(i + 1);
    agent.sex = rng.chance(0.5) ? "f" : "m";
    agent.name = personName(rng, agent.sex);
    const profile = calibrationById(config.calibrationId);
    if (profile) {
      agent.ageMonths = ageMonthsFromProfile(profile, rng.next(), rng.next());
    } else {
      const roll = rng.next();
      let years = 30;
      if (roll < 0.2) years = rng.range(0, 16);
      else if (roll < 0.32) years = rng.range(16, 25);
      else if (roll < 0.6) years = rng.range(25, 45);
      else if (roll < 0.84) years = rng.range(45, 66);
      else years = rng.range(66, 90);
      agent.ageMonths = Math.max(0, Math.round(years * 12));
    }
    const regionRoll = rng.next();
    agent.region = (regionRoll < capitalCut ? 0 : regionRoll < heartCut ? 1 : 2) as 0 | 1 | 2;
    paintPersonality(agent, rng);
    agent.birthTick = 0;
    agents.push(agent);
  }
  assignWealth(agents, rng, config.inequality, config.technology);
  assignQuintiles(agents, true);
  ensurePersonalities(agents);
  for (const agent of agents) {
    const yr = ageOf(agent);
    if (yr < 6) agent.education = clamp(yr * 4, 0, 24);
    else {
      const shaped = 20 + config.technology * 40 + (agent.originClass - 2) * 11 + rng.gaussian(0, 8);
      const progress = clamp((yr - 6) / 16, 0.25, 1);
      agent.education = clamp(shaped * (yr < 22 ? progress : 1), 3, 97);
    }
    agent.skill = clamp(agent.education * 0.62 + agent.c * 0.26 + rng.gaussian(0, 6), 5, 98);
    agent.health = clamp(76 - Math.max(0, yr - 46) * 0.55 + config.technology * 8 + rng.gaussian(0, 6), 18, 97);
    agent.criminality = clamp(
      0.08 +
        0.28 * (1 - agent.a / 100) +
        0.16 * (agent.n / 100) +
        0.14 * (1 - agent.c / 100) -
        0.12 * (agent.education / 100) +
        rng.gaussian(0, 0.03),
      0.02,
      0.86,
    );
    agent.economicLean = clamp((50 - agent.a) * 0.22 + (agent.originClass - 2) * 14 - (agent.o - 50) * 0.1 + rng.gaussian(0, 11), -100, 100);
    agent.socialLean = clamp((50 - agent.o) * 0.82 + agent.religiosity * 0.3 + (agent.c - 50) * 0.1 + rng.gaussian(0, 9), -100, 100);
  }
  const profile = calibrationById(config.calibrationId);
  if (profile) {
    let edu = 0;
    for (const agent of agents) edu += agent.education;
    const delta = profile.educationMean - edu / Math.max(1, agents.length);
    for (const agent of agents) agent.education = clamp(agent.education + delta, 1, 98);
  }
  if (config.socialNetworks) attachNetworks(agents);
  marryFounders(agents, rng);
  const state = blankState(config, agents, rng.state());
  state.finance = blankFinance(state);
  refreshPolicy(state);
  const bootEvents: SimEvent[] = [];
  runEconomy(state, rng, bootEvents);
  updateWellbeing(state);
  finalize(state);
  refreshLeader(state);
  emit(state, bootEvents, {
    severity: "notable",
    type: "founding",
    title: `${config.name} is founded`,
    detail: `${config.population.toLocaleString("en-US")} people begin as a ${governmentById(config.government).name.toLowerCase()} with a ${config.economy} economy. This history is seed ${config.seed}.`,
  });
  state.rngState = rng.state();
  state.initial = snapshot(state);
  return state;
}

function bequeath(state: SimState, dead: Agent): void {
  const firm = state.firms.find((item) => item.id === dead.firmId);
  if (firm && firm.alive) {
    dead.wealth += Math.max(0, firm.capital) * 0.7;
    firm.alive = false;
    firm.capital = 0;
  }
  dead.firmId = null;
  const estate = Math.max(0, dead.wealth);
  dead.wealth = 0;
  const heirs: Agent[] = [];
  if (dead.spouseId != null) {
    const spouse = state.agents.find((agent) => agent.id === dead.spouseId);
    if (spouse) {
      if (spouse.alive) heirs.push(spouse);
      if (spouse.spouseId === dead.id) spouse.spouseId = null;
    }
  }
  dead.spouseId = null;
  for (const other of state.agents) {
    if (other.alive && other.parentIds.includes(dead.id)) heirs.push(other);
  }
  if (!heirs.length) {
    state.estateWindfall += estate;
    return;
  }
  const share = estate / heirs.length;
  for (const heir of heirs) heir.wealth += share;
}

function bear(state: SimState, rng: Rng, mother: Agent): Agent {
  const father = mother.spouseId != null ? state.agents.find((agent) => agent.id === mother.spouseId && agent.alive) : undefined;
  const mix = (x: number, y: number) => clamp((x + y) / 2 + rng.gaussian(0, 8), 4, 96);
  const child = shell(state.nextAgentId++);
  child.sex = rng.chance(0.49) ? "m" : "f";
  child.ageMonths = 0;
  child.region = mother.region;
  child.o = father ? mix(mother.o, father.o) : clamp(mother.o + rng.gaussian(0, 10), 4, 96);
  child.c = father ? mix(mother.c, father.c) : clamp(mother.c + rng.gaussian(0, 10), 4, 96);
  child.e = father ? mix(mother.e, father.e) : clamp(mother.e + rng.gaussian(0, 10), 4, 96);
  child.a = father ? mix(mother.a, father.a) : clamp(mother.a + rng.gaussian(0, 10), 4, 96);
  child.n = father ? mix(mother.n, father.n) : clamp(mother.n + rng.gaussian(0, 10), 4, 96);
  child.mbti = mbtiOf(child.o, child.c, child.e, child.a);
  child.enneagram = enneagramOf(child);
  child.religiosity = clamp((mother.religiosity + (father?.religiosity ?? mother.religiosity)) / 2 + rng.gaussian(0, 8), 0, 100);
  child.economicLean = clamp((mother.economicLean + (father?.economicLean ?? mother.economicLean)) / 2 + rng.gaussian(0, 8), -100, 100);
  child.socialLean = clamp((mother.socialLean + (father?.socialLean ?? mother.socialLean)) / 2 + rng.gaussian(0, 8), -100, 100);
  child.name = `${child.sex === "f" ? personName(rng, "f").split(" ")[0] : personName(rng, "m").split(" ")[0]} ${familyName(father?.name || mother.name)}`;
  child.parentIds = father ? [mother.id, father.id] : [mother.id];
  child.originClass = father ? Math.round((mother.classNow + father.classNow) / 2) : mother.classNow;
  child.classNow = child.originClass;
  child.health = clamp(76 + rng.gaussian(0, 6), 40, 95);
  child.criminality = clamp(0.08 + 0.2 * (1 - child.a / 100) + 0.1 * (child.n / 100), 0.02, 0.7);
  child.birthTick = state.tick;
  child.job = "child";
  mother.childCount++;
  if (father) father.childCount++;
  return child;
}

function demographics(state: SimState, rng: Rng, events: SimEvent[]): void {
  const pandemic = shockLevel(state, "pandemic");
  const war = shockLevel(state, "war");
  const pop = livingCount(state);
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    agent.ageMonths += 1;
    if (agent.prisonMonths > 0) agent.prisonMonths -= 1;
    const disease =
      0.008 * (1.2 - state.policy.healthcare) * (1.15 - state.config.resources.water) * (1 + pandemic);
    if (rng.chance(clamp(disease, 0, 0.2))) agent.health = clamp(agent.health - (pandemic > 0 ? 10 : 6), 1, 99);
  }
  const dying: Agent[] = [];
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const pYear = annualDeathProb(ageOf(agent), agent.health, state.policy.healthcare, pandemic, war, agent.sex);
    if (rng.chance(clamp(pYear / 12, 0, 0.25))) dying.push(agent);
  }
  for (const agent of dying) {
    agent.alive = false;
    agent.deathTick = state.tick;
    agent.job = "dead";
    state.monthDeaths++;
    state.totals.deaths++;
  }
  for (const agent of dying) bequeath(state, agent);

  const cap = popCap(state);
  const density = pop / cap;
  const newborns: Agent[] = [];
  const maternal: Agent[] = [];
  for (const agent of state.agents) {
    if (!agent.alive || agent.sex !== "f" || agent.prisonMonths > 0) continue;
    const yr = ageOf(agent);
    if (yr < 18 || yr > 45 || agent.childCount >= 6) continue;
    let fertility = BALANCE.fertilityPeak * Math.exp(-((yr - 29) ** 2) / 90);
    fertility *= agent.spouseId ? 1 : 0.16;
    fertility *= 0.78 + 0.4 * (agent.happiness / 100);
    fertility *= 1.08 - 0.42 * (agent.education / 100);
    fertility *= 0.88 + 0.22 * state.policy.welfare;
    if (state.macro.unemployment > 0.12) fertility *= 0.9;
    if (pandemic > 0) fertility *= 0.8;
    if (density > 0.85) fertility *= 0.55;
    if (agent.enneagram === 5) fertility *= 0.82;
    if (!rng.chance(clamp(fertility, 0, 0.08))) continue;
    newborns.push(bear(state, rng, agent));
    state.monthBirths++;
    state.totals.births++;
    const maternalRisk = 0.01 * (1.3 - state.policy.healthcare) * (1.05 - state.tech * 0.35);
    if (rng.chance(clamp(maternalRisk, 0, 0.05))) maternal.push(agent);
  }
  for (const child of newborns) state.agents.push(child);
  for (const mother of maternal) {
    if (!mother.alive) continue;
    mother.alive = false;
    mother.deathTick = state.tick;
    mother.job = "dead";
    state.monthDeaths++;
    state.totals.deaths++;
    bequeath(state, mother);
  }

  let marriages = 0;
  const limit = Math.max(1, Math.round(livingCount(state) / 170));
  for (const region of [0, 1, 2] as const) {
    const singles = state.agents.filter(
      (agent) =>
        agent.alive &&
        agent.spouseId == null &&
        agent.prisonMonths <= 0 &&
        agent.region === region &&
        agent.ageMonths >= 21 * 12 &&
        agent.ageMonths <= 55 * 12,
    );
    singles.sort((a, b) => a.ageMonths - b.ageMonths || a.id - b.id);
    for (let i = 0; i + 1 < singles.length && marriages < limit; i++) {
      const a = singles[i]!;
      const b = singles[i + 1]!;
      if (a.spouseId || b.spouseId) continue;
      if (Math.abs(a.ageMonths - b.ageMonths) > 14 * 12) continue;
      let p = 0.2 * ((a.e + b.e) / 160);
      if (a.sex === b.sex) p *= 0.45;
      if (a.enneagram === 5 || b.enneagram === 5) p *= 0.72;
      if (!rng.chance(clamp(p, 0, 0.75))) continue;
      a.spouseId = b.id;
      b.spouseId = a.id;
      marriages++;
      i++;
    }
  }
  state.monthMarriages = marriages;
  state.totals.marriages += marriages;

  const aliveNow = livingCount(state);
  if (state.policy.immigration > 0.05 && state.happinessMean > 48 && state.macro.unemployment < 0.15 && aliveNow < cap * 0.92) {
    const inflow = Math.round(aliveNow * 0.00115 * state.policy.immigration * (state.happinessMean > 58 ? 1.25 : 0.75));
    for (let i = 0; i < inflow; i++) {
      const migrant = shell(state.nextAgentId++);
      migrant.sex = rng.chance(0.5) ? "f" : "m";
      migrant.name = personName(rng, migrant.sex);
      migrant.ageMonths = Math.round(rng.range(22, 36) * 12);
      migrant.region = rng.chance(0.6) ? 0 : rng.chance(0.5) ? 1 : 2;
      paintPersonality(migrant, rng);
      migrant.education = clamp(40 + state.tech * 30 + rng.gaussian(0, 10), 15, 92);
      migrant.skill = clamp(migrant.education * 0.7 + rng.gaussian(0, 6), 10, 95);
      migrant.health = clamp(74 + rng.gaussian(0, 6), 40, 95);
      migrant.wealth = clamp(anchorWage(state) * rng.range(2, 10), 40, 4000);
      migrant.originClass = 1;
      migrant.classNow = 1;
      migrant.birthTick = state.tick;
      migrant.job = "unemployed";
      derivedLeanOnly(migrant);
      state.agents.push(migrant);
      state.monthImmigrants++;
      state.totals.immigrants++;
    }
  }
  if ((state.happinessMean < 44 || state.macro.unemployment > 0.16) && aliveNow > 50) {
    const pressure = (state.happinessMean < 44 ? 0.0014 : 0) + (state.macro.unemployment > 0.16 ? 0.001 : 0);
    let leaving = Math.round(aliveNow * pressure * (1.15 - state.policy.propertyRights * 0.3));
    leaving = Math.min(leaving, 8);
    if (leaving > 0) {
      const candidates = state.agents.filter(
        (agent) => agent.alive && agent.ageMonths > 22 * 12 && agent.ageMonths < 52 * 12 && agent.happiness < 56 && agent.prisonMonths <= 0,
      );
      candidates.sort((a, b) => b.o + b.education - (a.o + a.education) || a.id - b.id);
      for (const agent of candidates.slice(0, leaving)) {
        agent.alive = false;
        agent.emigrated = true;
        agent.deathTick = state.tick;
        if (agent.spouseId != null) {
          const spouse = state.agents.find((other) => other.id === agent.spouseId);
          if (spouse && spouse.spouseId === agent.id) spouse.spouseId = null;
        }
        agent.spouseId = null;
        closeOwnedFirm(state, agent);
        state.monthEmigrants++;
        state.totals.emigrants++;
      }
      if (state.monthEmigrants >= 2) {
        emit(state, events, {
          severity: "info",
          type: "migration",
          title: "People are leaving",
          detail: `${state.monthEmigrants} adults emigrated. The ones who can afford a ticket tend to be the more educated.`,
        });
      }
    }
  }

  const learning = governmentById(state.government);
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const yr = ageOf(agent);
    if (agent.job === "student" || yr < 6) {
      const quality = (0.32 + state.policy.education * 0.9) * learning.efficiency * (1 - state.policy.corruption * 0.4);
      if (yr >= 6) agent.education = clamp(agent.education + quality * (0.65 + 0.4 * (agent.c / 100)), 0, 99);
    } else if (JOB_BY_ID[agent.job] && (JOB_BY_ID[agent.job]?.education ?? 0) >= 60) {
      agent.education = clamp(agent.education + 0.04, 0, 99);
    }
    if (JOB_BY_ID[agent.job]) {
      agent.skill = clamp(agent.skill + 0.11 * (0.55 + agent.c / 100) * (1 - agent.skill / 140), 1, 99);
    }
  }
}

function derivedLeanOnly(agent: Agent): void {
  agent.criminality = clamp(0.1 + 0.2 * (1 - agent.a / 100) + 0.1 * (agent.n / 100) - 0.08 * (agent.education / 100), 0.02, 0.8);
  agent.economicLean = clamp((50 - agent.a) * 0.2 + rngFree(agent.id) * 20, -100, 100);
  agent.socialLean = clamp((50 - agent.o) * 0.5 + (agent.religiosity - 40) * 0.3, -100, 100);
}

function rngFree(id: number): number {
  const x = Math.sin(id * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function closeOwnedFirm(state: SimState, agent: Agent): void {
  const firm = state.firms.find((item) => item.id === agent.firmId);
  if (firm && firm.alive) {
    firm.alive = false;
    firm.capital = 0;
  }
  agent.firmId = null;
}

function society(state: SimState, rng: Rng, events: SimEvent[]): void {
  const profile = governmentById(state.government);
  const pop = Math.max(1, livingCount(state));
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const job = JOB_BY_ID[agent.job];
    const yr = ageOf(agent);
    let target =
      63 +
      state.policy.healthcare * 20 +
      (agent.income > state.medianWage * 0.8 ? 4 : -5) -
      Math.max(0, yr - 58) * 0.45 -
      (job?.hazard ?? 0) * 8 -
      shockLevel(state, "pandemic") * (yr > 60 ? 16 : 7) -
      state.foodShortage * 14 +
      (state.realm?.healthNudge ?? 0);
    target = clamp(target, 8, 96);
    agent.health = clamp(agent.health + (target - agent.health) * 0.12, 1, 99);
  }

  const anchors = state.agents.filter((agent) => agent.alive);
  for (const agent of anchors) {
    if (agent.ageMonths < 16 * 12 || agent.prisonMonths > 0) continue;
    const poor = agent.job === "unemployed" || agent.wealth < anchorWage(state) * 5;
    let p = agent.criminality * BALANCE.crimeMonthly;
    p *= poor ? 1.65 : 0.72;
    p *= 1.12 - state.policy.policing * 0.8;
    if (agent.job === "unemployed") p *= 1.45;
    p *= 1 + state.shortage * 0.7 + state.foodShortage;
    p *= 1.05 - agent.phys / 220;
    if (agent.enneagram === 8 && agent.education < 58) p *= 1.22;
    if (agent.enneagram === 2 || agent.enneagram === 9) p *= 0.78;
    if (profile.id === "anarchy") p *= 1.35;
    if (!rng.chance(clamp(p, 0, 0.2))) continue;
    agent.crimesCommitted++;
    state.monthCrimes++;
    state.totals.crimes++;
    const victim = anchors[rng.int(anchors.length)];
    if (victim && victim.id !== agent.id && victim.alive && victim.wealth > 0) {
      const harm = Math.min(victim.wealth, 20 * state.cpi * (0.6 + rng.next()));
      victim.wealth -= harm;
      agent.wealth += harm * 0.55;
      victim.health = clamp(victim.health - 1.5, 1, 99);
    }
    const catchP = clamp(state.policy.policing * 0.6 * (0.65 + profile.efficiency * 0.45) * (1 - state.policy.corruption * 0.3), 0.02, 0.82);
    if (rng.chance(catchP)) {
      agent.prisonMonths = 5 + rng.int(16);
      agent.timesJailed++;
      agent.wealth *= 0.75;
      state.monthArrests++;
      state.totals.arrests++;
    }
  }

  updateWellbeing(state);
  if (state.monthCrimes / pop * 1000 * 12 > 55 && state.macro.crimeRate < 55) {
    emit(state, events, {
      severity: "notable",
      type: "crime",
      title: "Crime became ordinary",
      detail: "Theft and street violence cleared a threshold the police no longer look able to hold.",
    });
  }
}

function updateWellbeing(state: SimState): void {
  const profile = governmentById(state.government);
  const ranked = state.agents.filter((agent) => agent.alive).sort((a, b) => a.wealth - b.wealth || a.id - b.id);
  const pct = new Map<number, number>();
  const n = ranked.length || 1;
  for (let i = 0; i < ranked.length; i++) pct.set(ranked[i]!.id, n === 1 ? 0.5 : i / (n - 1));
  const crimePressure = clamp((state.monthCrimes / Math.max(1, n)) * 120, 0, 30);
  const mediaControl = clamp(1 - state.policy.speechFreedom * (profile.elections === "none" || profile.elections === "sham" ? 0.45 : 0.85), 0, 1);
  let happySum = 0;
  let relig = 0;
  let happyN = 0;
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    const job = JOB_BY_ID[agent.job];
    const wage = Math.max(1, state.medianWage || anchorWage(state));
    const realIncome = (agent.income + agent.transfer) / Math.max(0.4, state.cpi);
    const subsistence = BALANCE.subsistence;
    let phys = clamp(38 + 46 * Math.tanh(realIncome / subsistence - 0.8) + agent.health * 0.16, 2, 98);
    phys -= state.foodShortage * 28;
    phys -= state.shortage * 8;
    let safety = 28 + state.policy.policing * 24 + agent.health * 0.16 + (agent.job === "unemployed" ? 0 : 10) - crimePressure;
    safety -= shockLevel(state, "war") * 18 + shockLevel(state, "pandemic") * 10;
    safety *= 1 - Math.max(0, agent.n - 50) / 280;
    let belonging = 24 + (agent.spouseId ? 28 : 0) + Math.min(18, agent.childCount * 4) + agent.e * 0.12;
    belonging += (1 - state.protest / 140) * 8;
    if (agent.a > 60) belonging += 4;
    const percentile = pct.get(agent.id) ?? 0.5;
    let esteem = 18 + (job?.prestige ?? 20) * 0.38 + percentile * 28;
    if (agent.firmId != null) esteem += 6;
    if (percentile < 0.25 && state.macro.gini > 0.4) esteem -= (state.macro.gini - 0.4) * 30;
    const autonomy = state.policy.speechFreedom * 0.6 + state.policy.propertyRights * 0.4;
    let actual = 22 + autonomy * 28 + Math.max(0, 40 - Math.abs((job?.education ?? 40) - agent.education)) * 0.3;
    if (agent.job === "student") actual += state.policy.education * 12;
    if (agent.o > 60 && state.policy.speechFreedom < 0.3) actual -= 16;
    if (planningHigh(state) && agent.o > 65) actual -= 8;
    if (agent.enneagram === 4) actual += 3;
    phys = clamp(phys, 0, 100);
    safety = clamp(safety, 0, 100);
    belonging = clamp(belonging, 0, 100);
    esteem = clamp(esteem, 0, 100);
    actual = clamp(actual, 0, 100);
    agent.phys = phys;
    agent.safety = safety;
    agent.belonging = belonging;
    agent.esteem = esteem;
    agent.actualization = actual;
    let happiness = phys * 0.26 + safety * 0.2 + belonging * 0.16 + esteem * 0.2 + actual * 0.18;
    happiness -= (agent.n - 50) * 0.1;
    if (agent.enneagram === 7) happiness += 2.5;
    if (agent.enneagram === 9) happiness += 1.5;
    if (agent.enneagram === 4) happiness -= 2;
    happiness = clamp(happiness, 2, 98);
    agent.happiness = agent.happiness <= 0 ? happiness : agent.happiness * 0.62 + happiness * 0.38;
    const fit = ideologyFit(agent, profile.econ, profile.soc);
    const naive = clamp(1 - agent.education / 140, 0, 1);
    const propaganda = mediaControl * naive * 16 * (0.6 + 0.4 * (1 - agent.o / 100));
    let loyalty = agent.happiness * 0.48 + fit * 0.32 + propaganda;
    if (profile.legitimacy === "fear") loyalty += state.policy.policing * (1 - agent.o / 100) * 10;
    if (agent.enneagram === 6) loyalty += 4;
    if (agent.enneagram === 1 && state.policy.corruption > 0.45) loyalty -= 8;
    loyalty -= Math.max(0, 0.45 - state.policy.speechFreedom) * (agent.o / 100) * 14;
    if (agent.job === "unemployed") loyalty -= 6;
    loyalty = clamp(loyalty, 2, 98);
    agent.loyalty = agent.loyalty <= 0 || state.tick === 0 ? loyalty : agent.loyalty * 0.55 + loyalty * 0.45;
    happySum += agent.happiness;
    relig += agent.religiosity;
    happyN++;
  }
  if (happyN) {
    state.happinessMean = happySum / happyN;
    state.religiosityEma = state.religiosityEma * 0.9 + (relig / happyN) * 0.1;
  }
}

function planningHigh(state: SimState): boolean {
  return state.config.economy === "planned" || state.government === "communism";
}

function ideologyFit(agent: Agent, econ: number, soc: number): number {
  const dist = (Math.abs(agent.economicLean - econ) + Math.abs(agent.socialLean - soc)) / 2;
  return clamp(100 - dist, 0, 100);
}

function politics(state: SimState, rng: Rng, events: SimEvent[]): void {
  spreadBeliefs(state);
  const profile = governmentById(state.government);
  let protestSum = 0;
  let adults = 0;
  for (const agent of state.agents) {
    if (!agent.alive || agent.ageMonths < 18 * 12) continue;
    adults++;
    const grievance = clamp(100 - agent.loyalty, 0, 100) / 100;
    const voice = state.policy.speechFreedom;
    let will = grievance * (0.22 + voice * 0.55 + (1 - voice) * (agent.n / 100) * 0.4);
    will *= 0.65 + agent.e / 220;
    const hook = MBTI_HOOK[agent.mbti];
    if (hook) will += hook.protest * grievance;
    if (agent.enneagram === 9) will *= 0.72;
    if (agent.enneagram === 8) will *= 1.12;
    if (agent.enneagram === 1 && state.policy.corruption > 0.4) will += 0.06;
    protestSum += clamp(will, 0, 1);
  }
  state.protest = adults ? (protestSum / adults) * 100 : 0;
  if ((state.ai?.displacement ?? 0) > 0) {
    const trust = state.ai?.trust ?? 60;
    state.protest = clamp(state.protest + state.ai.displacement * (1 - trust / 100) * 18, 0, 100);
  }
  state.protest = clamp(state.protest + mediaProtestAdd(state.config.institutions), 0, 100);
  state.strike = state.protest > 22 ? clamp((state.protest - 22) / 380, 0, 0.08) : 0;
  const band = state.protest > 60 ? 3 : state.protest > 40 ? 2 : state.protest > 22 ? 1 : 0;
  if (band > state.lastProtestBand) {
    emit(state, events, {
      severity: band >= 3 ? "critical" : "notable",
      type: "protest",
      title: band >= 3 ? "The squares filled" : "Protests spread",
      detail:
        state.policy.speechFreedom < 0.25
          ? "Demonstrations were unlawful, which made them smaller and angrier."
          : "Crowds gathered against prices, pay, or the government itself. Workshops lost days.",
    });
  }
  state.lastProtestBand = band;
  if (state.protest > 38 && state.policy.speechFreedom < 0.25 && rng.chance(0.18)) {
    state.stability = clamp(state.stability - 1.4, 3, 96);
    emit(state, events, {
      severity: "notable",
      type: "crackdown",
      title: "Security forces cleared the streets",
      detail: "The ban on assembly held for the afternoon. It did not repair the grievance underneath it.",
    });
  }

  if (state.defeatMonths > 0) state.defeatMonths--;
  const approval = meanLoyalty(state);
  retargetStability(state, approval);

  if (profile.elections !== "none" && state.monthsToElection > 0) state.monthsToElection--;
  if (profile.elections !== "none" && state.monthsToElection <= 0) {
    holdElection(state, rng, events, profile.elections === "sham", profile.elections === "frequent");
    state.monthsToElection = profile.electionMonths;
  }

  if (state.config.allowRegimeChange) {
    const pressure =
      (100 - state.stability) * 0.46 +
      (100 - approval) * 0.38 +
      state.protest * 0.22 +
      state.defeatMonths * 1.6 +
      (state.foodShortage > 0.14 ? 10 : 0);
    if (pressure > BALANCE.revolutionPressure) {
      const chance = clamp((pressure - BALANCE.revolutionPressure) / 160, 0, 0.14);
      if (rng.chance(chance)) revolution(state, rng, events);
    }
  }
}

function meanLoyalty(state: SimState): number {
  let sum = 0;
  let n = 0;
  for (const agent of state.agents) {
    if (!agent.alive || agent.ageMonths < 18 * 12) continue;
    sum += agent.loyalty;
    n++;
  }
  return n ? sum / n : 50;
}

function retargetStability(state: SimState, approval: number): void {
  const profile = governmentById(state.government);
  let target = profile.stabilityBase;
  target += (state.happinessMean - 52) * 0.28;
  target += (approval - 50) * 0.2;
  target -= state.protest * 0.3;
  target -= state.policy.corruption * 16;
  const debtRatio = state.debt / Math.max(1, state.realGdp * 12);
  target -= Math.max(0, debtRatio - 0.75) * 12;
  target -= shockLevel(state, "war") * 12;
  target -= shockLevel(state, "pandemic") * 4;
  target -= state.foodShortage * 18;
  if (profile.legitimacy === "consent" && state.policy.speechFreedom > 0.45) target += 4;
  if (profile.legitimacy === "fear") target += state.policy.policing * 6;
  if (profile.legitimacy === "faith") target += (state.religiosityEma - 42) * 0.28;
  if (profile.legitimacy === "expertise") target += state.tech * 8 + state.policy.education * 7 - 6;
  if (profile.legitimacy === "results") {
    const pc = state.realGdp / Math.max(1, livingCount(state));
    const growth = state.prevRealGdpPc > 0 ? (pc - state.prevRealGdpPc) / state.prevRealGdpPc : 0;
    target += clamp(growth * 70, -8, 8);
  }
  if (profile.legitimacy === "tradition") target += 3;
  if (profile.legitimacy === "kin") target += 2;
  if (profile.legitimacy === "none") target -= 8;
  if (profile.id === "ai_technocracy") {
    const oversight = state.config.ai?.oversight ?? 0.5;
    const trust = state.ai?.trust ?? 60;
    target += oversight * 14 - (1 - oversight) * 18 + (trust - 55) * 0.12;
    if (oversight < 0.28 && (state.ai?.capability ?? 0) > 0.2) target -= 12;
  }
  if (state.defeatMonths > 0) target -= 10;
  state.stability = clamp(state.stability * 0.82 + clamp(target, 4, 92) * 0.18, 3, 96);
}

function holdElection(state: SimState, rng: Rng, events: SimEvent[], sham: boolean, frequent: boolean): void {
  state.totals.elections++;
  if (sham) {
    for (const agent of state.agents) {
      if (agent.alive && agent.education > 66 && agent.o > 58) agent.loyalty = clamp(agent.loyalty - 5, 0, 100);
    }
    state.stability = clamp(state.stability + 1, 3, 96);
    emit(state, events, {
      severity: "notable",
      type: "election",
      title: "The official vote returned the government",
      detail: `${state.leaderTitle ? state.leaderTitle + " " : ""}${state.leaderName} was credited with an implausible majority. Educated citizens believed less of it than the posters did.`,
    });
    return;
  }
  let reform = 0;
  let order = 0;
  let turnout = 0;
  let eligible = 0;
  for (const agent of state.agents) {
    if (!agent.alive || agent.ageMonths < 18 * 12 || agent.prisonMonths > 0) continue;
    eligible++;
    const pVote = clamp(0.34 + agent.education / 260 + agent.e / 420 + (agent.mbti.startsWith("E") ? 0.05 : 0), 0.15, 0.93);
    if (!rng.chance(pVote)) continue;
    turnout++;
    let reformScore = -agent.economicLean * 0.75 - agent.socialLean * 0.28 + (70 - agent.loyalty) * 0.12;
    let orderScore = agent.economicLean * 0.65 + agent.socialLean * 0.55 + agent.loyalty * 0.04;
    const tilt = mediaVoteTilt(agent, state.config.institutions);
    reformScore += tilt.reform;
    orderScore += tilt.order;
    if (agent.happiness < 46) {
      if (state.incumbent === "reform") orderScore += 22;
      else reformScore += 22;
    }
    if (agent.enneagram === 6) orderScore += 7;
    if (agent.enneagram === 4 || agent.enneagram === 7) reformScore += 5;
    if (reformScore >= orderScore) reform++;
    else order++;
  }
  const winner = reform >= order ? "reform" : "order";
  const changed = winner !== state.incumbent;
  state.incumbent = winner;
  if (state.config.allowPolicyDrift) {
    const step = (frequent ? 0.012 : 0.024) * mediaDriftScale(state.config.institutions);
    if (winner === "reform") {
      state.drift.welfare += step;
      state.drift.healthcare += step * 0.8;
      state.drift.incomeRate += step * 0.6;
      state.drift.ubiShare += step * 0.35;
    } else {
      state.drift.welfare -= step * 0.8;
      state.drift.policing += step;
      state.drift.incomeRate -= step * 0.55;
    }
  }
  refreshPolicy(state);
  refreshLeader(state);
  state.stability = clamp(state.stability + 3, 3, 96);
  const turnoutPct = eligible ? Math.round((turnout / eligible) * 100) : 0;
  emit(state, events, {
    severity: "notable",
    type: "election",
    title: frequent ? `Referendum backed the ${winner} side` : `${winner === "reform" ? "Reformers" : "The order slate"} won`,
    detail: `Turnout was ${turnoutPct}%. ${changed ? "The government changed hands." : "The incumbent side held on."} ${state.leaderTitle ? state.leaderTitle + " " : ""}${state.leaderName} speaks for it now.`,
  });
}

function revolution(state: SimState, rng: Rng, events: SimEvent[]): void {
  const previous = state.government;
  const next = chooseRegime(state, rng);
  if (next === previous) return;
  const old = governmentById(previous);
  const born = governmentById(next);
  if (rng.chance(0.4 + old.coercion * 0.25)) {
    const pop = livingCount(state);
    const kills = 1 + rng.int(Math.max(2, Math.round(pop * 0.004)));
    const adults = state.agents.filter((agent) => agent.alive && agent.ageMonths > 18 * 12);
    for (let i = 0; i < kills && adults.length; i++) {
      const idx = rng.int(adults.length);
      const victim = adults.splice(idx, 1)[0];
      if (!victim) break;
      victim.alive = false;
      victim.deathTick = state.tick;
      victim.job = "dead";
      state.monthDeaths++;
      state.totals.deaths++;
      bequeath(state, victim);
    }
  }
  if (born.econ < -45) {
    const adults = state.agents.filter((agent) => agent.alive && agent.ageMonths >= 18 * 12).sort((a, b) => b.wealth - a.wealth);
    const richN = Math.max(1, Math.floor(adults.length * 0.1));
    const poor = adults.slice(Math.floor(adults.length * 0.5));
    let pool = 0;
    for (let i = 0; i < richN; i++) {
      const agent = adults[i];
      if (!agent) continue;
      const take = Math.max(0, agent.wealth) * 0.28;
      agent.wealth -= take;
      pool += take;
    }
    if (poor.length) {
      const share = pool / poor.length;
      for (const agent of poor) agent.wealth += share;
    }
  }
  state.government = next;
  state.drift = { welfare: 0, policing: 0, healthcare: 0, education: 0, incomeRate: 0, ubiShare: 0 };
  state.stability = clamp(born.stabilityBase * 0.7, 12, 60);
  state.monthsToElection = born.elections === "none" ? -1 : Math.round(born.electionMonths * 0.5);
  state.totals.revolutions++;
  state.governmentHistory.push({ tick: state.tick, from: previous, to: next });
  refreshPolicy(state);
  refreshLeader(state);
  emit(state, events, {
    severity: "critical",
    type: "revolution",
    title: `${old.name} fell`,
    detail: `Authority passed to a ${born.name.toLowerCase()}. ${state.leaderName} is the public face of the new order. The old constitution is a document, not a fact.`,
  });
}

function chooseRegime(state: SimState, rng: Rng): GovernmentId {
  const leans = sampleLeans(state);
  let best: GovernmentId = "representative_democracy";
  let bestScore = -Infinity;
  for (const profile of GOVERNMENTS) {
    if (profile.id === state.government) continue;
    let score = 120 - (Math.abs(profile.econ - leans.econ) + Math.abs(profile.soc - leans.soc)) * 0.55;
    if (state.defeatMonths > 0 && profile.militaryBias > 0.6) score += 16;
    if (leans.relig > 62 && profile.clergyBias > 0.6) score += 18;
    if (leans.edu > 64 && profile.id === "technocracy") score += 12;
    if (profile.id === "ai_technocracy") score += (state.ai?.capability ?? 0) * 40 - 30;
    if (leans.econ < -35 && profile.econ < -40) score += 10;
    if (state.foodShortage > 0.12 && profile.publicSector > 0.6) score += 6;
    if (state.policy.corruption > 0.55 && profile.corruptionBias < 0) score += 8;
    if (state.stability < 28 && profile.id === "anarchy") score += 8;
    score += rng.range(-2.5, 2.5);
    if (score > bestScore) {
      bestScore = score;
      best = profile.id;
    }
  }
  return best;
}

function sampleLeans(state: SimState): { econ: number; soc: number; relig: number; edu: number } {
  const econ: number[] = [];
  const soc: number[] = [];
  let relig = 0;
  let edu = 0;
  for (const agent of state.agents) {
    if (!agent.alive || agent.ageMonths < 18 * 12) continue;
    econ.push(agent.economicLean);
    soc.push(agent.socialLean);
    relig += agent.religiosity;
    edu += agent.education;
  }
  econ.sort((a, b) => a - b);
  soc.sort((a, b) => a - b);
  const n = econ.length || 1;
  return {
    econ: econ[Math.floor(econ.length / 2)] ?? 0,
    soc: soc[Math.floor(soc.length / 2)] ?? 0,
    relig: relig / n,
    edu: edu / n,
  };
}

export function refreshLeader(state: SimState): void {
  const profile = governmentById(state.government);
  if (profile.id === "anarchy") {
    state.leaderId = null;
    state.leaderName = "No central authority";
    state.leaderTitle = "";
    return;
  }
  let best: Agent | null = null;
  let bestScore = -Infinity;
  for (const agent of state.agents) {
    if (!agent.alive || agent.job !== "politician") continue;
    const align = state.incumbent === "order" ? agent.economicLean * 0.55 + agent.socialLean * 0.4 : -agent.economicLean * 0.7 - agent.socialLean * 0.15;
    const score = agent.skill * 0.35 + agent.education * 0.25 + agent.loyalty * 0.2 + align;
    if (score > bestScore) {
      bestScore = score;
      best = agent;
    }
  }
  if (!best) {
    for (const agent of state.agents) {
      if (!agent.alive || agent.ageMonths < 30 * 12) continue;
      if (agent.education + agent.e * 0.2 > bestScore) {
        bestScore = agent.education + agent.e * 0.2;
        best = agent;
      }
    }
  }
  if (best) {
    state.leaderId = best.id;
    state.leaderName = best.name;
    state.leaderTitle = profile.title || "Leader";
  } else {
    state.leaderId = null;
    state.leaderName = "Caretaker council";
    state.leaderTitle = profile.title;
  }
}

function bump(map: Record<string, { ticks: number; happiness: number; income: number; wealth: number }>, key: string, agent: Agent): void {
  let group = map[key];
  if (!group) {
    group = { ticks: 0, happiness: 0, income: 0, wealth: 0 };
    map[key] = group;
  }
  group.ticks++;
  group.happiness += agent.happiness;
  group.income += agent.income + agent.transfer;
  group.wealth += Math.max(0, agent.wealth);
}

function smoothedCrime(state: SimState, pop: number): number {
  const raw = pop ? (state.monthCrimes / pop) * 1000 * 12 : 0;
  if (state.tick <= 1) return raw;
  return state.macro.crimeRate * 0.72 + raw * 0.28;
}

function finalize(state: SimState): void {
  assignQuintiles(state.agents, false);
  let pop = 0;
  let happy = 0;
  let health = 0;
  let labor = 0;
  let unemployed = 0;
  let students = 0;
  let prisoners = 0;
  let up = 0;
  let considered = 0;
  const adultWealth: number[] = [];
  const wages: number[] = [];
  let firms = 0;
  for (const firm of state.firms) if (firm.alive) firms++;
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    pop++;
    happy += agent.happiness;
    health += agent.health;
    if (agent.ageMonths >= 18 * 12) adultWealth.push(agent.wealth);
    if (agent.job === "student") students++;
    if (agent.prisonMonths > 0) prisoners++;
    if (agent.job === "unemployed") {
      labor++;
      unemployed++;
    } else if (JOB_BY_ID[agent.job]) {
      labor++;
      wages.push(agent.income);
    }
    if (agent.ageMonths > 25 * 12) {
      considered++;
      if (agent.classNow > agent.originClass) up++;
    }
    bump(state.accumulators.byMbti, agent.mbti, agent);
    bump(state.accumulators.byJob, agent.job || "none", agent);
    bump(state.accumulators.byEnneagram, String(agent.enneagram), agent);
    bump(state.accumulators.byOriginClass, String(agent.originClass), agent);
  }
  const pc = pop ? state.realGdp / pop : 0;
  if (!(state.baseGdpPerCapita > 0) && pc > 0) state.baseGdpPerCapita = pc;
  const base = state.baseGdpPerCapita > 0 ? state.baseGdpPerCapita : pc || 1;
  const monthlyInflation = state.prevCpi > 0 ? state.cpi / state.prevCpi - 1 : 0;
  const annualGdp = Math.max(1, state.realGdp * 12);
  const clock = clockOf(state.tick);
  const meanHealth = pop ? health / pop : 60;
  state.macro = {
    tick: state.tick,
    year: clock.year,
    month: clock.month,
    population: pop,
    births: state.monthBirths,
    deaths: state.monthDeaths,
    gdp: state.realGdp,
    gdpPerCapita: pc,
    gdpIndex: (pc / base) * 100,
    inflationAnnual: (1 + clamp(monthlyInflation, -0.2, 0.25)) ** 12 - 1,
    unemployment: labor ? unemployed / labor : 0,
    gini: gini(adultWealth),
    happiness: pop ? happy / pop : 0,
    health: meanHealth,
    lifeExpectancy: lifeExpectancy(meanHealth, state.policy.healthcare, shockLevel(state, "pandemic"), shockLevel(state, "war")),
    crimeRate: smoothedCrime(state, pop),
    revenue: state.revenue,
    spending: state.spending,
    balance: state.revenue - state.spending,
    debt: state.debt,
    debtToGdp: state.debt / annualGdp,
    stability: state.stability,
    approval: meanLoyalty(state),
    protest: state.protest,
    housingCost: state.housingBill,
    medianWage: wages.length ? median(wages) : state.medianWage,
    medianWealth: median(adultWealth),
    businesses: firms,
    technology: state.tech,
    government: state.government,
    immigrants: state.monthImmigrants,
    emigrants: state.monthEmigrants,
    marriages: state.monthMarriages,
    students,
    prisoners,
    cpi: state.cpi,
    mobility: considered ? up / considered : 0,
    shortage: state.shortage,
    arrests: state.monthArrests,
    sp500: state.finance?.markets.sp500 ?? 100,
    nasdaq: state.finance?.markets.nasdaq ?? 100,
    gold: state.finance?.markets.gold ?? 100,
    silver: state.finance?.markets.silver ?? 100,
    bitcoin: state.finance?.markets.bitcoin ?? 100,
    policyRate: state.finance?.policyRate ?? 0.04,
    aiCapability: state.ai?.capability ?? 0,
    aiAdoption: state.ai?.adoption ?? 0,
    aiTrust: state.ai?.trust ?? 62,
    aiDisplacement: state.ai?.displacement ?? 0,
    aiProductivity: state.ai?.productivity ?? 1,
    bankSolvency: state.finance?.bankSolvency ?? 0.8,
    credit: state.finance?.credit ?? 0,
    moneyIndex: state.finance?.moneyIndex ?? 100,
    oil: state.realm?.oil ?? 100,
    yield10y: state.realm?.yield10y ?? 5.2,
    dollar: state.realm?.dollar ?? 100,
    institutions: state.macro.institutions,
  };
  updateFinance(state);
  if (state.realm) stampInstitutions(state.macro, state.realm);
  state.prevRealGdpPc = pc;
  state.happinessMean = state.macro.happiness;
}

function openShocks(state: SimState, rng: Rng, events: SimEvent[]): void {
  const clock = clockOf(state.tick);
  for (const scripted of state.config.scriptedEvents) {
    if (scripted.year === clock.year && scripted.month === clock.month) {
      startShock(state, rng, events, scripted.type, scripted.severity, scripted.months);
    }
  }
  const intensity = state.config.events.intensity;
  const roll = (annual: number) => rng.chance(clamp((annual * intensity) / 12, 0, 0.45));
  const candidates: { kind: ShockKind; enabled: boolean; hit: boolean }[] = [
    { kind: "pandemic", enabled: state.config.events.pandemics, hit: roll(0.04) },
    { kind: "disaster", enabled: state.config.events.disasters, hit: roll(0.075 * (1.3 - state.config.resources.climate)) },
    { kind: "war", enabled: state.config.events.wars, hit: roll(0.032 * (1.2 - state.stability / 140)) },
    { kind: "boom", enabled: state.config.events.booms, hit: roll(0.09) },
    { kind: "recession", enabled: state.config.events.recessions, hit: roll(0.09) },
  ];
  if (state.shocks.length >= 2) return;
  for (const candidate of candidates) {
    if (!candidate.enabled || !candidate.hit) continue;
    if (state.shocks.some((shock) => shock.kind === candidate.kind)) continue;
    startShock(state, rng, events, candidate.kind);
    break;
  }
}

function startShock(state: SimState, rng: Rng, events: SimEvent[], kind: ShockKind, severity?: number, months?: number): void {
  if (state.shocks.some((shock) => shock.kind === kind)) return;
  const sev = clamp(severity ?? 0.4 + rng.next() * 0.5, 0.25, 1);
  const len =
    months ??
    (kind === "disaster" ? 1 : kind === "pandemic" ? 8 + rng.int(8) : kind === "war" ? 10 + rng.int(18) : 12 + rng.int(14));
  const shock: Shock = { kind, monthsLeft: len, severity: sev };
  state.shocks.push(shock);
  const word = sev > 0.75 ? "severe" : sev > 0.5 ? "serious" : "moderate";
  if (kind === "disaster") {
    state.housingStock *= 1 - 0.07 * sev;
    state.publicCapital *= 1 - 0.05 * sev;
    for (const firm of state.firms) if (firm.alive) firm.capital *= 1 - 0.06 * sev;
  }
  const copy: Record<ShockKind, { title: string; detail: string }> = {
    pandemic: {
      title: "A fever moved through the towns",
      detail: `A ${word} epidemic began. It should linger about ${len} months. Clinics and older people will take the worst of it.`,
    },
    disaster: {
      title: "A disaster tore up the map",
      detail: `A ${word} flood, quake, or storm destroyed housing and workshop capital. Rebuilding starts from a smaller stock.`,
    },
    war: {
      title: "The society entered a war",
      detail: `A ${word} war opened. Young conscripts and the treasury will carry it, and the political center will be judged on how it ends.`,
    },
    boom: {
      title: "An investment boom",
      detail: `Orders jumped. A ${word} boom should raise output for about ${len} months, and the people who own capital will notice first.`,
    },
    recession: {
      title: "A recession set in",
      detail: `Households pulled back. A ${word} recession will idle workers and close the weaker firms over the next ${len} months.`,
    },
  };
  emit(state, events, { severity: kind === "war" || kind === "pandemic" ? "critical" : "notable", type: kind, ...copy[kind] });
}

function decayShocks(state: SimState, events: SimEvent[]): void {
  const ended = state.shocks.filter((shock) => shock.monthsLeft <= 1);
  for (const shock of state.shocks) shock.monthsLeft -= 1;
  state.shocks = state.shocks.filter((shock) => shock.monthsLeft > 0);
  for (const shock of ended) {
    if (shock.kind === "war") {
      if (state.stability < 48) {
        state.defeatMonths = 8;
        state.stability = clamp(state.stability - 8, 3, 96);
        emit(state, events, {
          severity: "critical",
          type: "war",
          title: "The war ended badly",
          detail: "An exhausted peace settled nothing. The government's authority left with the army.",
        });
      } else {
        emit(state, events, {
          severity: "notable",
          type: "war",
          title: "An armistice was signed",
          detail: "The war ended without a collapse. The bill remains in the debt and in the missing young.",
        });
      }
    } else if (shock.kind === "pandemic") {
      emit(state, events, { severity: "info", type: "pandemic", title: "The epidemic receded", detail: "New cases fell. The loss is now in the age table, not the hospital yard." });
    } else if (shock.kind === "recession") {
      emit(state, events, { severity: "info", type: "recession", title: "The recession loosened", detail: "Orders stopped falling. Hiring will take longer to return than the headlines." });
    } else if (shock.kind === "boom") {
      emit(state, events, { severity: "info", type: "boom", title: "The boom cooled", detail: "The easy orders dried up. What remains is whatever was built while they lasted." });
    }
  }
}

function compact(state: SimState): void {
  const dead = state.agents.filter((agent) => !agent.alive);
  if (dead.length < 2500) return;
  dead.sort((a, b) => (a.deathTick ?? 0) - (b.deathTick ?? 0) || a.id - b.id);
  const drop = new Set(dead.slice(0, dead.length - 1500).map((agent) => agent.id));
  for (const agent of state.agents) {
    if (agent.spouseId != null && drop.has(agent.spouseId)) agent.spouseId = null;
    if (agent.parentIds.some((id) => drop.has(id))) agent.parentIds = agent.parentIds.filter((id) => !drop.has(id));
  }
  state.agents = state.agents.filter((agent) => !drop.has(agent.id));
  state.firms = state.firms.filter((firm) => firm.alive);
}

export function snapshot(state: SimState): HistoryPoint {
  return { ...state.macro };
}

export function digest(state: SimState): string {
  const m = state.macro;
  const first = state.agents[0];
  return [
    state.tick,
    state.rngState,
    m.population,
    m.gdp.toFixed(3),
    m.gini.toFixed(4),
    m.happiness.toFixed(3),
    m.unemployment.toFixed(4),
    m.debt.toFixed(2),
    m.stability.toFixed(3),
    state.government,
    first?.wealth.toFixed(2) ?? "0",
    first?.job ?? "",
    state.agents.reduce((n, agent) => n + (agent.alive ? 1 : 0), 0),
  ].join("|");
}

export function invariantError(state: SimState): string | null {
  const m = state.macro;
  const nums = [m.population, m.gdp, m.gini, m.unemployment, m.happiness, m.lifeExpectancy, m.crimeRate, m.debt, m.stability, m.cpi, state.tech, state.realGdp];
  if (nums.some((n) => !Number.isFinite(n))) return "non-finite metric";
  if (m.population < 1) return "extinct";
  if (m.gini < -0.001 || m.gini > 1.001) return "gini range";
  if (m.unemployment < -0.001 || m.unemployment > 1.001) return "unemployment range";
  if (!(m.cpi > 0)) return "cpi";
  if (m.happiness < 0 || m.happiness > 100) return "happiness range";
  for (const sector of Object.keys(state.prices) as SectorId[]) {
    if (!(state.prices[sector] > 0)) return "price";
  }
  return null;
}

export function step(state: SimState): SimEvent[] {
  if (state.status !== "running") return [];
  const rng = createRng(state.rngState);
  const events: SimEvent[] = [];
  state.tick += 1;
  state.monthBirths = 0;
  state.monthDeaths = 0;
  state.monthCrimes = 0;
  state.monthArrests = 0;
  state.monthMarriages = 0;
  state.monthImmigrants = 0;
  state.monthEmigrants = 0;
  refreshPolicy(state);
  stepAi(state);
  openShocks(state, rng, events);
    demographics(state, rng, events);
    stepInstitutions(state, events);
    runEconomy(state, rng, events);
    applyInstitutionFiscal(state);
    society(state, rng, events);
  politics(state, rng, events);
  finalize(state);
  decayShocks(state, events);
  if (state.tick % 120 === 0) {
    const clock = clockOf(state.tick);
    emit(state, events, {
      severity: "info",
      type: "chronicle",
      title: `Year ${clock.year} closes`,
      detail: `Population ${state.macro.population.toLocaleString("en-US")}. Income index ${state.macro.gdpIndex.toFixed(0)}. Gini ${state.macro.gini.toFixed(2)}. ${governmentById(state.government).name} still the frame.`,
    });
  }
  if (!state.config.openEnded && !state.pastEnd && state.tick >= state.config.years * 12) {
    state.status = "completed";
    emit(state, events, {
      severity: "notable",
      type: "horizon",
      title: "The planned horizon is complete",
      detail: `${state.config.name} has lived the ${state.config.years} years you asked to see. The report is ready. You can also let it continue.`,
    });
  }
  if (state.tick % 120 === 0) compact(state);
  const problem = invariantError(state);
  if (problem) throw new Error(`${problem} at tick ${state.tick}`);
  state.rngState = rng.state();
  return events;
}

export function run(config: SimConfig, months?: number): RunResult {
  const state = createWorld(config);
  const history: HistoryPoint[] = [snapshot(state)];
  const events: SimEvent[] = [...state.recentEvents];
  const horizon = months ?? (config.openEnded ? 12 : config.years * 12);
  for (let i = 0; i < horizon; i++) {
    if (state.status !== "running") break;
    events.push(...step(state));
    history.push(snapshot(state));
  }
  return { state, history, events };
}

export { clockOf };
