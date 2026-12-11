import { hash01, clamp } from "./stats.js";
import { anchorWage, emit, shockLevel } from "./sim-helpers.js";
import type { Agent, Firm, HistoryPoint, SimEvent, SimState } from "./types.js";

export type HealthSystem = "single_payer" | "employer" | "bismarck" | "out_of_pocket";

export interface HealthcareConfig {
  system: HealthSystem;
  /** Share of people the system actually reaches. */
  coverage: number;
  /** Beds and clinics relative to a just-adequate system. 1 is enough in a calm month. */
  capacity: number;
  /** Doctors and nurses relative to those beds. Staffing, not buildings, is the limit. */
  workforce: number;
  /** 1 is the model's ordinary drug price. */
  drugPrices: number;
  chronic: number;
  mental: number;
  addiction: number;
}

export interface InsuranceConfig {
  healthTakeup: number;
  lifeTakeup: number;
  propertyTakeup: number;
  unemploymentTakeup: number;
  /** Starting reserve index. 1 is a full ordinary buffer. */
  reserves: number;
}

export interface RetirementConfig {
  /** Employee-side payroll tax. 0 leaves the budget on the old path. */
  payrollTax: number;
  /** Benefit as a share of the median wage. */
  replacement: number;
  retirementAge: number;
  /** Share of wealth that earns the equity return. 0 leaves wealth untouched. */
  privateSave: number;
  /** Opening trust fund, in years of current benefits. */
  trustFundYears: number;
}

export interface HousingConfig {
  ownership: number;
  /** Loan-to-value on a new mortgage. */
  ltv: number;
  /** 1 is tight underwriting. 0 is no standard at all. */
  standards: number;
  /** 0 is no boom. Higher values lift prices and, with loose standards, foreclosures. */
  bubble: number;
  /** 1 builds just enough to replace the stock. */
  construction: number;
}

export interface EnergyConfig {
  /** 0 holds the oil index at 100. 1 is a severe, persistent supply shock. */
  supplyShock: number;
  foodShock: number;
  /** Share of a rise in the oil index that passes into the CPI level. 0 leaves CPI on the old path. */
  oilCpiWeight: number;
  foodCpiWeight: number;
}

export interface BondsConfig {
  /** Added to the policy rate. About one percentage point in a calm market. */
  termPremium: number;
  /** Yield points per point of inflation above 2%. */
  inflationBeta: number;
  /** Yield points per point of debt/GDP above 60%. */
  fiscalBeta: number;
  /** How fast the dollar index answers the real rate. 0 holds the index at 100. */
  dollarBeta: number;
  /** Share of a weaker dollar that passes into the CPI level. */
  importShare: number;
}

export interface MediaConfig {
  /** 0 is a wide press. 1 is a few owners. */
  concentration: number;
  /** 0.2 is the neutral misinformation level. Higher moves protest, votes, and the risk premium. */
  misinfo: number;
  /** 0.6 is the neutral institutional trust. */
  trust: number;
}

export interface ClimateConfig {
  /** Degrees above the model's calm baseline. 0 adds no heat, no crop loss, and no extra disasters. */
  warming: number;
  /** Extra disasters per year before warming. 0 adds none. */
  disasterFrequency: number;
}

export interface InstitutionsConfig {
  healthcare: HealthcareConfig;
  insurance: InsuranceConfig;
  retirement: RetirementConfig;
  housing: HousingConfig;
  energy: EnergyConfig;
  bonds: BondsConfig;
  media: MediaConfig;
  climate: ClimateConfig;
}

export interface RealmState {
  coverage: number;
  waitMonths: number;
  healthSpend: number;
  oopShare: number;
  drugPrice: number;
  chronic: number;
  mental: number;
  addiction: number;
  healthNudge: number;
  uninsured: number;
  insurerReserves: number;
  underwriting: number;
  insurerIndex: number;
  medicalBankruptcies: number;
  lifeClaims: number;
  payrollTax: number;
  trustFundYears: number;
  retireeShare: number;
  privateSaving: number;
  rentIndex: number;
  homePrice: number;
  mortgageRate: number;
  foreclosureRate: number;
  oil: number;
  food: number;
  prevOil: number;
  yield10y: number;
  creditSpread: number;
  dollar: number;
  exports: number;
  trust: number;
  misinfo: number;
  warming: number;
  disasterDamage: number;
  appliedShock: number;
  insolvent: boolean;
  lastEquityReturn: number;
  pendingBenefits: number;
  pendingPayroll: number;
}

export interface InstitutionPoint {
  coverage: number;
  waitMonths: number;
  healthSpend: number;
  oopShare: number;
  drugPrice: number;
  chronic: number;
  mental: number;
  addiction: number;
  uninsured: number;
  insurerReserves: number;
  underwriting: number;
  insurerIndex: number;
  medicalBankruptcies: number;
  payrollTax: number;
  trustFundYears: number;
  retireeShare: number;
  privateSaving: number;
  rentIndex: number;
  homePrice: number;
  mortgageRate: number;
  foreclosureRate: number;
  oil: number;
  food: number;
  yield10y: number;
  creditSpread: number;
  dollar: number;
  exports: number;
  trust: number;
  misinfo: number;
  warming: number;
  disasterDamage: number;
}

const SYSTEMS = new Set<HealthSystem>(["single_payer", "employer", "bismarck", "out_of_pocket"]);

const LOAD: Record<HealthSystem, number> = {
  single_payer: 0.95,
  employer: 1.25,
  bismarck: 1,
  out_of_pocket: 0.7,
};
const OOP: Record<HealthSystem, number> = {
  single_payer: 0.08,
  employer: 0.11,
  bismarck: 0.12,
  out_of_pocket: 0.5,
};
const PUBLIC: Record<HealthSystem, number> = {
  single_payer: 0.86,
  employer: 0.48,
  bismarck: 0.77,
  out_of_pocket: 0.22,
};
const EMPLOYER: Record<HealthSystem, number> = {
  single_payer: 0.02,
  employer: 0.42,
  bismarck: 0.36,
  out_of_pocket: 0.02,
};

export function defaultHealthcare(): HealthcareConfig {
  return {
    system: "employer",
    coverage: 0.62,
    capacity: 1,
    workforce: 1,
    drugPrices: 1,
    chronic: 0.12,
    mental: 0.08,
    addiction: 0.04,
  };
}

export function defaultInstitutions(): InstitutionsConfig {
  return {
    healthcare: defaultHealthcare(),
    insurance: { healthTakeup: 1, lifeTakeup: 0, propertyTakeup: 0, unemploymentTakeup: 0, reserves: 1 },
    retirement: { payrollTax: 0, replacement: 0.4, retirementAge: 67, privateSave: 0, trustFundYears: 0 },
    housing: { ownership: 0.5, ltv: 0.8, standards: 0.7, bubble: 0, construction: 1 },
    energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0, foodCpiWeight: 0 },
    bonds: { termPremium: 0.012, inflationBeta: 0, fiscalBeta: 0, dollarBeta: 0, importShare: 0 },
    media: { concentration: 0.4, misinfo: 0.2, trust: 0.6 },
    climate: { warming: 0, disasterFrequency: 0 },
  };
}

export function institutionsFor(id: string): InstitutionsConfig {
  const base = defaultInstitutions();
  if (id === "usa-2026") {
    return {
      healthcare: { system: "employer", coverage: 0.92, capacity: 0.95, workforce: 0.9, drugPrices: 1.4, chronic: 0.18, mental: 0.12, addiction: 0.08 },
      insurance: { healthTakeup: 0.92, lifeTakeup: 0.54, propertyTakeup: 0.88, unemploymentTakeup: 0.28, reserves: 1 },
      retirement: { payrollTax: 0.062, replacement: 0.4, retirementAge: 67, privateSave: 0.05, trustFundYears: 2.7 },
      housing: { ownership: 0.66, ltv: 0.8, standards: 0.62, bubble: 0.12, construction: 1 },
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0.04, foodCpiWeight: 0.13 },
      bonds: { termPremium: 0.011, inflationBeta: 0.35, fiscalBeta: 0.025, dollarBeta: 0.6, importShare: 0.12 },
      media: { concentration: 0.45, misinfo: 0.28, trust: 0.34 },
      climate: { warming: 1.2, disasterFrequency: 0.04 },
    };
  }
  if (id === "usa-2007") {
    return {
      healthcare: { system: "employer", coverage: 0.85, capacity: 1.05, workforce: 0.95, drugPrices: 1.2, chronic: 0.16, mental: 0.1, addiction: 0.07 },
      insurance: { healthTakeup: 0.85, lifeTakeup: 0.6, propertyTakeup: 0.9, unemploymentTakeup: 0.25, reserves: 1.05 },
      retirement: { payrollTax: 0.062, replacement: 0.42, retirementAge: 66, privateSave: 0.04, trustFundYears: 3.5 },
      housing: { ownership: 0.68, ltv: 0.97, standards: 0.34, bubble: 0.72, construction: 1.12 },
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0.05, foodCpiWeight: 0.14 },
      bonds: { termPremium: 0.012, inflationBeta: 0.3, fiscalBeta: 0.02, dollarBeta: 0.5, importShare: 0.12 },
      media: { concentration: 0.4, misinfo: 0.18, trust: 0.42 },
      climate: { warming: 0.8, disasterFrequency: 0.03 },
    };
  }
  if (id === "germany-2024") {
    return {
      healthcare: { system: "bismarck", coverage: 0.995, capacity: 1.15, workforce: 1.1, drugPrices: 0.7, chronic: 0.2, mental: 0.1, addiction: 0.05 },
      insurance: { healthTakeup: 0.995, lifeTakeup: 0.46, propertyTakeup: 0.72, unemploymentTakeup: 0.7, reserves: 1.1 },
      retirement: { payrollTax: 0.093, replacement: 0.48, retirementAge: 67, privateSave: 0.02, trustFundYears: 1.2 },
      housing: { ownership: 0.47, ltv: 0.7, standards: 0.78, bubble: 0.05, construction: 0.92 },
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0.06, foodCpiWeight: 0.12 },
      bonds: { termPremium: 0.008, inflationBeta: 0.3, fiscalBeta: 0.02, dollarBeta: 0.25, importShare: 0.18 },
      media: { concentration: 0.32, misinfo: 0.16, trust: 0.55 },
      climate: { warming: 1.3, disasterFrequency: 0.05 },
    };
  }
  if (id === "japan-2024") {
    return {
      healthcare: { system: "single_payer", coverage: 0.99, capacity: 1.2, workforce: 1.05, drugPrices: 0.62, chronic: 0.22, mental: 0.08, addiction: 0.02 },
      insurance: { healthTakeup: 0.99, lifeTakeup: 0.72, propertyTakeup: 0.62, unemploymentTakeup: 0.35, reserves: 1.15 },
      retirement: { payrollTax: 0.091, replacement: 0.5, retirementAge: 65, privateSave: 0.04, trustFundYears: 2 },
      housing: { ownership: 0.61, ltv: 0.72, standards: 0.82, bubble: 0.02, construction: 0.86 },
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0.07, foodCpiWeight: 0.14 },
      bonds: { termPremium: 0.006, inflationBeta: 0.25, fiscalBeta: 0.004, dollarBeta: 0.2, importShare: 0.16 },
      media: { concentration: 0.38, misinfo: 0.14, trust: 0.48 },
      climate: { warming: 1.2, disasterFrequency: 0.06 },
    };
  }
  if (id === "brazil-2024") {
    return {
      healthcare: { system: "single_payer", coverage: 0.78, capacity: 0.64, workforce: 0.55, drugPrices: 0.9, chronic: 0.14, mental: 0.1, addiction: 0.04 },
      insurance: { healthTakeup: 0.25, lifeTakeup: 0.15, propertyTakeup: 0.22, unemploymentTakeup: 0.12, reserves: 0.7 },
      retirement: { payrollTax: 0.08, replacement: 0.42, retirementAge: 65, privateSave: 0.02, trustFundYears: 0.6 },
      housing: { ownership: 0.73, ltv: 0.62, standards: 0.5, bubble: 0.08, construction: 0.84 },
      energy: { supplyShock: 0, foodShock: 0, oilCpiWeight: 0.04, foodCpiWeight: 0.18 },
      bonds: { termPremium: 0.035, inflationBeta: 0.5, fiscalBeta: 0.03, dollarBeta: 0.15, importShare: 0.11 },
      media: { concentration: 0.55, misinfo: 0.34, trust: 0.32 },
      climate: { warming: 1.1, disasterFrequency: 0.08 },
    };
  }
  return base;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function cleanInstitutions(value: unknown, fallback: InstitutionsConfig): InstitutionsConfig {
  const src = value && typeof value === "object" ? (value as Partial<InstitutionsConfig>) : {};
  const h = { ...fallback.healthcare, ...(src.healthcare ?? {}) };
  const ins = { ...fallback.insurance, ...(src.insurance ?? {}) };
  const r = { ...fallback.retirement, ...(src.retirement ?? {}) };
  const house = { ...fallback.housing, ...(src.housing ?? {}) };
  const e = { ...fallback.energy, ...(src.energy ?? {}) };
  const b = { ...fallback.bonds, ...(src.bonds ?? {}) };
  const m = { ...fallback.media, ...(src.media ?? {}) };
  const c = { ...fallback.climate, ...(src.climate ?? {}) };
  const system = SYSTEMS.has(h.system as HealthSystem) ? (h.system as HealthSystem) : fallback.healthcare.system;
  return {
    healthcare: {
      system,
      coverage: num(h.coverage, fallback.healthcare.coverage, 0, 1),
      capacity: num(h.capacity, fallback.healthcare.capacity, 0.15, 2),
      workforce: num(h.workforce, fallback.healthcare.workforce, 0.15, 2),
      drugPrices: num(h.drugPrices, fallback.healthcare.drugPrices, 0.3, 3),
      chronic: num(h.chronic, fallback.healthcare.chronic, 0, 0.6),
      mental: num(h.mental, fallback.healthcare.mental, 0, 0.5),
      addiction: num(h.addiction, fallback.healthcare.addiction, 0, 0.4),
    },
    insurance: {
      healthTakeup: num(ins.healthTakeup, fallback.insurance.healthTakeup, 0, 1),
      lifeTakeup: num(ins.lifeTakeup, fallback.insurance.lifeTakeup, 0, 1),
      propertyTakeup: num(ins.propertyTakeup, fallback.insurance.propertyTakeup, 0, 1),
      unemploymentTakeup: num(ins.unemploymentTakeup, fallback.insurance.unemploymentTakeup, 0, 1),
      reserves: num(ins.reserves, fallback.insurance.reserves, 0.2, 2),
    },
    retirement: {
      payrollTax: num(r.payrollTax, fallback.retirement.payrollTax, 0, 0.25),
      replacement: num(r.replacement, fallback.retirement.replacement, 0, 0.9),
      retirementAge: num(r.retirementAge, fallback.retirement.retirementAge, 50, 75),
      privateSave: num(r.privateSave, fallback.retirement.privateSave, 0, 0.4),
      trustFundYears: num(r.trustFundYears, fallback.retirement.trustFundYears, 0, 12),
    },
    housing: {
      ownership: num(house.ownership, fallback.housing.ownership, 0, 1),
      ltv: num(house.ltv, fallback.housing.ltv, 0.3, 1.1),
      standards: num(house.standards, fallback.housing.standards, 0, 1),
      bubble: num(house.bubble, fallback.housing.bubble, 0, 1),
      construction: num(house.construction, fallback.housing.construction, 0.3, 1.8),
    },
    energy: {
      supplyShock: num(e.supplyShock, fallback.energy.supplyShock, 0, 1),
      foodShock: num(e.foodShock, fallback.energy.foodShock, 0, 1),
      oilCpiWeight: num(e.oilCpiWeight, fallback.energy.oilCpiWeight, 0, 0.8),
      foodCpiWeight: num(e.foodCpiWeight, fallback.energy.foodCpiWeight, 0, 0.5),
    },
    bonds: {
      termPremium: num(b.termPremium, fallback.bonds.termPremium, 0, 0.06),
      inflationBeta: num(b.inflationBeta, fallback.bonds.inflationBeta, 0, 1.2),
      fiscalBeta: num(b.fiscalBeta, fallback.bonds.fiscalBeta, 0, 0.08),
      dollarBeta: num(b.dollarBeta, fallback.bonds.dollarBeta, 0, 2),
      importShare: num(b.importShare, fallback.bonds.importShare, 0, 0.45),
    },
    media: {
      concentration: num(m.concentration, fallback.media.concentration, 0, 1),
      misinfo: num(m.misinfo, fallback.media.misinfo, 0, 1),
      trust: num(m.trust, fallback.media.trust, 0, 1),
    },
    climate: {
      warming: num(c.warming, fallback.climate.warming, 0, 4),
      disasterFrequency: num(c.disasterFrequency, fallback.climate.disasterFrequency, 0, 2),
    },
  };
}

export function blankRealm(config: InstitutionsConfig = defaultInstitutions()): RealmState {
  const health = healthAccounts(config.healthcare);
  return {
    coverage: config.healthcare.coverage,
    waitMonths: 0,
    healthSpend: health.spendShare,
    oopShare: health.oopShare,
    drugPrice: config.healthcare.drugPrices * 100,
    chronic: config.healthcare.chronic,
    mental: config.healthcare.mental,
    addiction: config.healthcare.addiction,
    healthNudge: 0,
    uninsured: 1 - config.insurance.healthTakeup,
    insurerReserves: config.insurance.reserves,
    underwriting: 0,
    insurerIndex: 100,
    medicalBankruptcies: 0,
    lifeClaims: 0,
    payrollTax: config.retirement.payrollTax,
    trustFundYears: config.retirement.trustFundYears,
    retireeShare: 0,
    privateSaving: 0,
    rentIndex: 100,
    homePrice: 100,
    mortgageRate: 0.06,
    foreclosureRate: 0,
    oil: 100,
    food: 100,
    prevOil: 100,
    yield10y: (0.04 + config.bonds.termPremium) * 100,
    creditSpread: 1.1,
    dollar: 100,
    exports: 100,
    trust: config.media.trust,
    misinfo: config.media.misinfo,
    warming: config.climate.warming,
    disasterDamage: 0,
    appliedShock: 0,
    insolvent: false,
    lastEquityReturn: 0,
    pendingBenefits: 0,
    pendingPayroll: 0,
  };
}

export function blankInstitutionPoint(config?: InstitutionsConfig): InstitutionPoint {
  const realm = blankRealm(config);
  return pointFromRealm(realm);
}

function pointFromRealm(realm: RealmState): InstitutionPoint {
  return {
    coverage: realm.coverage,
    waitMonths: realm.waitMonths,
    healthSpend: realm.healthSpend,
    oopShare: realm.oopShare,
    drugPrice: realm.drugPrice,
    chronic: realm.chronic,
    mental: realm.mental,
    addiction: realm.addiction,
    uninsured: realm.uninsured,
    insurerReserves: realm.insurerReserves,
    underwriting: realm.underwriting,
    insurerIndex: realm.insurerIndex,
    medicalBankruptcies: realm.medicalBankruptcies,
    payrollTax: realm.payrollTax,
    trustFundYears: realm.trustFundYears,
    retireeShare: realm.retireeShare,
    privateSaving: realm.privateSaving,
    rentIndex: realm.rentIndex,
    homePrice: realm.homePrice,
    mortgageRate: realm.mortgageRate,
    foreclosureRate: realm.foreclosureRate,
    oil: realm.oil,
    food: realm.food,
    yield10y: realm.yield10y,
    creditSpread: realm.creditSpread,
    dollar: realm.dollar,
    exports: realm.exports,
    trust: realm.trust,
    misinfo: realm.misinfo,
    warming: realm.warming,
    disasterDamage: realm.disasterDamage,
  };
}

export function stampInstitutions(macro: HistoryPoint, realm: RealmState): void {
  macro.institutions = pointFromRealm(realm);
  macro.oil = realm.oil;
  macro.yield10y = realm.yield10y;
  macro.dollar = realm.dollar;
}

export function institutionsOf(config: { institutions?: InstitutionsConfig }): InstitutionsConfig {
  return config.institutions ?? defaultInstitutions();
}

export function ensureRealm(state: SimState): RealmState {
  if (!state.config.institutions) state.config.institutions = defaultInstitutions();
  if (!state.realm) state.realm = blankRealm(state.config.institutions);
  return state.realm;
}

/** Medical spending, out-of-pocket share, and the public slice. Levels, not the budget delta. */
export function healthAccounts(h: HealthcareConfig): { spendShare: number; oopShare: number; publicShare: number; employerShare: number } {
  const drug = 0.7 + 0.3 * h.drugPrices;
  const spendShare = (0.05 + h.coverage * 0.08) * LOAD[h.system] * drug;
  const gap = Math.max(0, 0.9 - h.coverage);
  const oopShare = clamp(OOP[h.system] * drug * (1 + gap * 0.85), 0.02, 0.8);
  return {
    spendShare,
    oopShare,
    publicShare: spendShare * PUBLIC[h.system],
    employerShare: spendShare * EMPLOYER[h.system],
  };
}

export function carePressure(h: HealthcareConfig, pandemic: number, warming: number): { nudge: number; waitMonths: number } {
  const staffed = Math.min(h.capacity, h.workforce);
  const illness = h.chronic * 0.35 + h.mental * 0.22 + h.addiction * 0.18;
  const base = defaultHealthcare();
  const baseIllness = base.chronic * 0.35 + base.mental * 0.22 + base.addiction * 0.18;
  const load = 0.62 + illness + pandemic * 0.9 + warming * 0.05;
  const overflow = Math.max(0, load - staffed);
  const waitMonths = overflow * 7.5;
  let nudge = (h.coverage - base.coverage) * 9 + (staffed - 1) * 5 - (illness - baseIllness) * 8;
  nudge -= Math.max(0, h.drugPrices - 1) * (1 - h.coverage) * 2;
  if (pandemic > 0 || warming > 0) nudge -= overflow * 5 + warming * 0.6;
  return { nudge, waitMonths };
}

export function yieldQuote(input: {
  policyRate: number;
  inflation: number;
  debtToGdp: number;
  termPremium: number;
  inflationBeta: number;
  fiscalBeta: number;
}): number {
  const inf = Math.max(0, input.inflation - 0.02) * input.inflationBeta;
  const fiscal = Math.max(0, input.debtToGdp - 0.6) * input.fiscalBeta;
  return input.policyRate + input.termPremium + inf + fiscal;
}

/** Multiplier on the pinned CPI path. 1 at the neutral settings and at an oil index of 100. */
export function pricePassThrough(state: SimState): number {
  const inst = institutionsOf(state.config);
  const realm = state.realm;
  if (!realm) return 1;
  const oilGap = realm.oil / 100 - 1;
  const foodGap = realm.food / 100 - 1;
  const fxGap = 1 - realm.dollar / 100;
  const pass = 1 + inst.energy.oilCpiWeight * oilGap + inst.energy.foodCpiWeight * foodGap + inst.bonds.importShare * fxGap;
  return clamp(pass, 0.55, 2.4);
}

function wage(state: SimState): number {
  return state.medianWage > 0 ? state.medianWage : anchorWage(state);
}

function financeFirms(state: SimState): Firm[] {
  return state.firms.filter((firm) => firm.alive && firm.sector === "finance");
}

function costFirms(state: SimState): Firm[] {
  return state.firms.filter((firm) => firm.alive && (firm.sector === "manufacturing" || firm.sector === "logistics" || firm.sector === "utilities" || firm.sector === "agriculture"));
}

export function stepInstitutions(state: SimState, events: SimEvent[]): void {
  const inst = institutionsOf(state.config);
  const realm = ensureRealm(state);
  const pandemic = shockLevel(state, "pandemic");
  const disaster = shockLevel(state, "disaster");
  const war = shockLevel(state, "war");
  const recession = shockLevel(state, "recession");
  const care = carePressure(inst.healthcare, pandemic, inst.climate.warming);
  const accounts = healthAccounts(inst.healthcare);
  const baseline = healthAccounts(defaultHealthcare());
  realm.coverage = inst.healthcare.coverage;
  realm.waitMonths = care.waitMonths;
  realm.healthSpend = accounts.spendShare;
  realm.oopShare = accounts.oopShare;
  realm.drugPrice = inst.healthcare.drugPrices * 100;
  realm.chronic = inst.healthcare.chronic;
  realm.mental = inst.healthcare.mental;
  realm.addiction = inst.healthcare.addiction;
  realm.healthNudge = care.nudge;
  realm.uninsured = 1 - inst.insurance.healthTakeup;
  realm.payrollTax = inst.retirement.payrollTax;
  realm.warming = inst.climate.warming;
  realm.misinfo = inst.media.misinfo;
  realm.trust = clamp(inst.media.trust * (1 - inst.media.misinfo * 0.15) - (state.policy?.corruption ?? 0) * 0.04, 0.02, 0.98);

  maybeClimateDisaster(state, events, inst);

  const climateSev = inst.climate.warming * 0.04 + disaster * 0.35;
  realm.disasterDamage += climateSev;

  realm.appliedShock += (inst.energy.supplyShock - realm.appliedShock) * 0.42;
  const oilGrowth = realm.appliedShock * 0.014 + war * 0.01;
  realm.prevOil = realm.oil;
  realm.oil = clamp(realm.oil * (1 + oilGrowth), 35, 900);
  const foodGrowth = inst.energy.foodShock * 0.012 + disaster * 0.015 + inst.climate.warming * 0.004 + Math.max(0, realm.oil / realm.prevOil - 1) * 0.25;
  realm.food = clamp(realm.food * (1 + foodGrowth), 40, 600);

  const rate = (state.finance?.policyRate ?? 0.04) + 0.02 + (0.8 - inst.housing.standards) * 0.012 + Math.max(0, inst.housing.ltv - 0.8) * 0.01;
  realm.mortgageRate = rate;
  const loose = inst.housing.bubble > 0.15 || inst.housing.standards < 0.55;
  const bust = loose ? inst.housing.bubble * Math.max(0.15, 0.75 - inst.housing.standards) * (0.2 + recession) : 0;
  realm.foreclosureRate = bust * 0.025;
  const build = (inst.housing.construction - 1) * 0.004;
  realm.homePrice = clamp(realm.homePrice * (1 + inst.housing.bubble * 0.005 - (rate - 0.06) * 0.06 + build), 40, 400);
  if (inst.housing.construction !== 1) state.housingStock *= 1 + (inst.housing.construction - 1) * 0.003;
  realm.rentIndex = realm.homePrice * (0.62 + (1 - inst.housing.ownership) * 0.25);

  const loss =
    0.97 +
    pandemic * 0.38 * (0.35 + inst.insurance.healthTakeup * 0.65) +
    disaster * 0.5 * (0.25 + inst.insurance.propertyTakeup * 0.75) +
    climateSev * 0.45 * (0.3 + inst.insurance.propertyTakeup) +
    realm.foreclosureRate * 6 +
    Math.max(0, (state.macro?.unemployment ?? 0.05) - 0.05) * 1.1 * inst.insurance.unemploymentTakeup;
  realm.underwriting = 0.97 - loss;
  realm.insurerReserves = clamp(realm.insurerReserves + realm.underwriting * 0.06, 0, 2.2);
  const investment = (state.finance?.policyRate ?? 0.04) / 12;
  realm.insurerIndex = Math.max(1, realm.insurerIndex * (1 + realm.lastEquityReturn * 0.45 + realm.underwriting * 0.12 + investment * 0.35));
  if (realm.insurerReserves < 0.28 && !realm.insolvent) {
    realm.insolvent = true;
    emit(state, events, {
      severity: "critical",
      type: "insolvency",
      title: "An insurer ran out of reserves",
      detail: "Claims outran premiums and the investment book. The remaining cover is thin, and the banks that lent to the book feel it.",
    });
  }

  const oopExtra = accounts.oopShare * accounts.spendShare - baseline.oopShare * baseline.spendShare;
  const employerExtra = accounts.employerShare - baseline.employerShare;
  const ageCut = inst.retirement.retirementAge * 12;
  let retirees = 0;
  let adults = 0;
  let workers = 0;
  let bankruptcies = 0;
  let privatePot = 0;
  const pay = wage(state);
  for (const agent of state.agents) {
    if (!agent.alive) continue;
    if (agent.ageMonths >= 18 * 12) adults++;
    if (agent.ageMonths >= ageCut) retirees++;
    const working = agent.job !== "unemployed" && agent.job !== "student" && agent.job !== "retired" && agent.income > 0;
    if (working && agent.ageMonths < ageCut) workers++;
    if (Math.abs(oopExtra) > 1e-8) agent.wealth -= agent.income * oopExtra * 0.35;
    const uncovered = hash01(agent.id, 5) > inst.insurance.healthTakeup;
    const medicalBill = pandemic > 0.4 || agent.health < 42;
    if (uncovered && medicalBill && hash01(agent.id, state.tick + 19) < (pandemic > 0.4 ? 0.08 : 0.02) * (1.2 - inst.healthcare.coverage)) {
      agent.wealth -= pay * 3.5;
      bankruptcies++;
      state.totals.bankruptcies += 1;
    }
    if (agent.job === "unemployed" && hash01(agent.id, 11) < inst.insurance.unemploymentTakeup) {
      agent.wealth += pay * 0.18;
    }
    if (inst.retirement.privateSave > 0 && agent.wealth > 0) {
      const pot = agent.wealth * Math.min(0.55, inst.retirement.privateSave * 3);
      agent.wealth += pot * realm.lastEquityReturn;
      privatePot += pot;
    }
    if (realm.foreclosureRate > 0 && hash01(agent.id, 13) < inst.housing.ownership && hash01(agent.id, state.tick + 29) < realm.foreclosureRate) {
      agent.wealth -= pay * (8 + inst.housing.ltv * 6);
      agent.happiness = clamp(agent.happiness - 6, 1, 99);
    }
    if (climateSev > 0.2 && hash01(agent.id, 17) < inst.insurance.propertyTakeup && hash01(agent.id, state.tick + 41) < climateSev * 0.15) {
      agent.wealth += pay * 2.2;
    }
    if (realm.disasterDamage > 0.35 && hash01(agent.id, state.tick + 53) < Math.min(0.01, climateSev * 0.008) && agent.ageMonths > 20 * 12 && agent.ageMonths < 60 * 12) {
      agent.alive = false;
      agent.emigrated = true;
      agent.deathTick = state.tick;
      state.monthEmigrants++;
      state.totals.emigrants++;
    }
  }
  realm.medicalBankruptcies += bankruptcies;
  realm.retireeShare = adults ? retirees / adults : 0;
  realm.privateSaving = privatePot;

  const benefits = inst.retirement.payrollTax > 0 || realm.trustFundYears > 0.05 ? retirees * pay * inst.retirement.replacement : 0;
  const payroll = workers * pay * inst.retirement.payrollTax;
  realm.pendingBenefits = benefits;
  realm.pendingPayroll = payroll;
  if (benefits > 1) {
    const yearsFlow = (payroll - benefits) / benefits;
    realm.trustFundYears = clamp(realm.trustFundYears + yearsFlow, 0, 20);
  }

  if (Math.abs(employerExtra) > 1e-6) {
    for (const firm of state.firms) {
      if (!firm.alive || firm.sector === "public" || firm.sector === "military") continue;
      firm.capital *= clamp(1 - employerExtra * 0.04, 0.97, 1.03);
    }
  }
  const oilGap = realm.oil / 100 - 1;
  if (oilGap > 0.02 && inst.energy.oilCpiWeight > 0) {
    const nick = oilGap * inst.energy.oilCpiWeight * 0.05;
    for (const firm of costFirms(state)) firm.capital *= clamp(1 - nick, 0.9, 1);
  }
  if (realm.underwriting < -0.02) {
    const nick = Math.min(0.04, -realm.underwriting * 0.03);
    for (const firm of financeFirms(state)) firm.capital *= 1 - nick;
  }
  if (realm.foreclosureRate > 0) {
    const nick = Math.min(0.03, realm.foreclosureRate * 4);
    for (const firm of state.firms) {
      if (firm.alive && (firm.sector === "finance" || firm.sector === "construction")) firm.capital *= 1 - nick;
    }
  }

  for (const agent of state.agents) {
    if (agent.alive || agent.emigrated || agent.deathTick !== state.tick) continue;
    if (hash01(agent.id, 23) >= inst.insurance.lifeTakeup) continue;
    const heir = agent.spouseId != null ? state.agents.find((other) => other.id === agent.spouseId && other.alive) : undefined;
    if (heir) {
      heir.wealth += pay * 18;
      realm.lifeClaims += 1;
    }
  }
}

export function applyInstitutionFiscal(state: SimState): void {
  const inst = institutionsOf(state.config);
  const realm = ensureRealm(state);
  const accounts = healthAccounts(inst.healthcare);
  const baseline = healthAccounts(defaultHealthcare());
  const healthBill = (accounts.publicShare - baseline.publicShare) * Math.max(0, state.realGdp);
  const benefits = realm.pendingBenefits;
  const payroll = realm.pendingPayroll;
  if (healthBill === 0 && benefits === 0 && payroll === 0) return;
  state.spending += healthBill + benefits;
  state.revenue += payroll;
  state.debt += healthBill + benefits - payroll;
}

export function finishMarkets(state: SimState): { oilChange: number; underwriting: number; trustRisk: number } {
  const inst = institutionsOf(state.config);
  const realm = ensureRealm(state);
  const oilChange = realm.prevOil > 0 ? realm.oil / realm.prevOil - 1 : 0;
  const misBite = Math.max(0, inst.media.misinfo - 0.2) * (0.55 + inst.media.concentration);
  const trustGap = Math.max(0, 0.6 - inst.media.trust);
  const trustRisk = misBite * 0.8 + trustGap * 0.4;
  const yieldDec = yieldQuote({
    policyRate: state.finance?.policyRate ?? 0.04,
    inflation: state.macro.inflationAnnual || 0,
    debtToGdp: state.macro.debtToGdp || 0,
    termPremium: inst.bonds.termPremium,
    inflationBeta: inst.bonds.inflationBeta,
    fiscalBeta: inst.bonds.fiscalBeta,
  });
  realm.yield10y = yieldDec * 100;
  const spread =
    0.011 +
    Math.max(0, (state.macro.unemployment || 0) - 0.045) * 0.85 +
    Math.max(0, 0.82 - (state.finance?.bankSolvency ?? 0.8)) * 0.22 +
    realm.foreclosureRate * 1.4 +
    trustRisk * 0.01;
  realm.creditSpread = spread * 100;
  if (inst.bonds.dollarBeta > 0) {
    const real = (state.finance?.policyRate ?? 0.04) - (state.macro.inflationAnnual || 0);
    const target = 100 * Math.exp(clamp(inst.bonds.dollarBeta * real * 0.8 - inst.bonds.dollarBeta * Math.max(0, (state.macro.inflationAnnual || 0) - 0.03) * 0.35, -0.35, 0.35));
    realm.dollar = clamp(realm.dollar + (target - realm.dollar) * 0.18, 50, 180);
  }
  realm.exports = 100 * Math.pow(100 / Math.max(40, realm.dollar), 0.35);
  if (realm.foreclosureRate > 0 && state.finance) {
    state.finance.bankSolvency = Math.max(0.15, state.finance.bankSolvency - realm.foreclosureRate * 1.6);
  }
  if (realm.insolvent && state.finance) {
    state.finance.bankSolvency = Math.max(0.15, state.finance.bankSolvency - 0.004);
  }
  stampInstitutions(state.macro, realm);
  return { oilChange, underwriting: realm.underwriting, trustRisk };
}

export function rememberEquityReturn(state: SimState, equityReturn: number): void {
  const realm = ensureRealm(state);
  realm.lastEquityReturn = clamp(equityReturn, -0.4, 0.4);
}

function maybeClimateDisaster(state: SimState, events: SimEvent[], inst: InstitutionsConfig): void {
  const freq = inst.climate.disasterFrequency * (1 + inst.climate.warming * 0.4);
  const p = Math.min(0.8, freq / 12);
  if (!(p > 0)) return;
  if (state.shocks.some((shock) => shock.kind === "disaster")) return;
  if (hash01(state.config.seed, state.tick + 7919) >= p) return;
  const sev = clamp(0.32 + hash01(state.config.seed, state.tick + 7900) * 0.55, 0.25, 0.95);
  const months = 1 + Math.floor(hash01(state.config.seed, state.tick + 7907) * 3);
  state.shocks.push({ kind: "disaster", monthsLeft: months, severity: sev });
  state.housingStock *= 1 - 0.07 * sev;
  state.publicCapital *= 1 - 0.05 * sev;
  for (const firm of state.firms) if (firm.alive) firm.capital *= 1 - 0.06 * sev;
  emit(state, events, {
    severity: sev > 0.7 ? "critical" : "notable",
    type: "disaster",
    title: "Heat, flood, or storm hit the map",
    detail: `A climate disaster of this warmth and frequency tore up housing, crops, and insurer balance sheets. It should fade in about ${months} months.`,
  });
}

export function mediaVoteTilt(agent: Agent, inst: InstitutionsConfig): { reform: number; order: number } {
  const mis = (inst.media.misinfo - 0.2) * (0.6 + inst.media.concentration);
  const wobble = hash01(agent.id, 77) * 2 - 1;
  return { reform: mis * wobble * 8, order: (inst.media.trust - 0.6) * 5 };
}

export function mediaDriftScale(inst: InstitutionsConfig): number {
  return clamp(inst.media.trust / 0.6, 0.15, 1.6);
}

export function mediaProtestAdd(inst: InstitutionsConfig): number {
  return (inst.media.misinfo - 0.2) * (0.6 + inst.media.concentration) * 16 * (1.2 - inst.media.trust);
}
