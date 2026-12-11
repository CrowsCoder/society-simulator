import type { InstitutionPoint, InstitutionsConfig, RealmState } from "./institutions.js";

export type { InstitutionPoint, InstitutionsConfig, RealmState };

/** Founding snapshot before a realm is stamped. Neutral levels, not a quote. */
export const EMPTY_INSTITUTION_POINT: InstitutionPoint = {
  coverage: 0.62,
  waitMonths: 0,
  healthSpend: 0,
  oopShare: 0,
  drugPrice: 100,
  chronic: 0.12,
  mental: 0.08,
  addiction: 0.04,
  uninsured: 0,
  insurerReserves: 1,
  underwriting: 0,
  insurerIndex: 100,
  medicalBankruptcies: 0,
  payrollTax: 0,
  trustFundYears: 0,
  retireeShare: 0,
  privateSaving: 0,
  rentIndex: 100,
  homePrice: 100,
  mortgageRate: 0.06,
  foreclosureRate: 0,
  oil: 100,
  food: 100,
  yield10y: 5.2,
  creditSpread: 1.1,
  dollar: 100,
  exports: 100,
  trust: 0.6,
  misinfo: 0.2,
  warming: 0,
  disasterDamage: 0,
};

export const SECTORS = [
  "agriculture",
  "extraction",
  "manufacturing",
  "construction",
  "utilities",
  "logistics",
  "hospitality",
  "retail",
  "finance",
  "professional",
  "technology",
  "science",
  "education",
  "health",
  "public",
  "security",
  "military",
  "culture",
  "personal",
  "religion",
] as const;

export type SectorId = (typeof SECTORS)[number];

export type GovernmentId =
  | "direct_democracy"
  | "representative_democracy"
  | "parliamentary_democracy"
  | "presidential_republic"
  | "federal_republic"
  | "constitutional_monarchy"
  | "absolute_monarchy"
  | "dictatorship"
  | "military_junta"
  | "oligarchy"
  | "theocracy"
  | "technocracy"
  | "communism"
  | "socialism"
  | "anarchy"
  | "one_party_state"
  | "tribal_chiefdom"
  | "corporatism"
  | "minarchy"
  | "confederation"
  | "ai_technocracy";

export interface AiConfig {
  capability: number;
  improvement: number;
  adoption: number;
  automation: number;
  regulation: number;
  safety: number;
  corporateOwnership: number;
  stateOwnership: number;
  dividend: number;
  aiTax: number;
  oversight: number;
}

export interface AiState {
  capability: number;
  adoption: number;
  trust: number;
  displacement: number;
  productivity: number;
  breakthroughMonths: number;
  incidentMonths: number;
}

export type EconomyModel = "free" | "mixed" | "planned";
export type IncomeTaxModel = "flat" | "progressive" | "regressive";
export type GeographyKind = "coastal" | "landlocked" | "island" | "continental";
export type ShockKind = "pandemic" | "disaster" | "war" | "boom" | "recession";
export type Legitimacy =
  | "consent"
  | "tradition"
  | "fear"
  | "faith"
  | "expertise"
  | "results"
  | "kin"
  | "none";

export interface TaxConfig {
  incomeModel: IncomeTaxModel;
  /** Top marginal rate for progressive, headline rate for flat, top-of-bottom rate for regressive. 0–0.7 */
  incomeRate: number;
  /** Annual wealth tax. */
  wealthRate: number;
  /** VAT / consumption tax. */
  consumptionRate: number;
  /** Annual land-value tax applied to housing wealth. */
  landRate: number;
  corporateRate: number;
  /** UBI as a share of the median monthly wage, paid to every living person. */
  ubiShare: number;
}

export interface PolicyConfig {
  /** 0 = no floor. 1 = floor at the anchor median wage. */
  minimumWage: number;
  welfare: number;
  policing: number;
  speechFreedom: number;
  propertyRights: number;
  immigration: number;
  healthcare: number;
  education: number;
  corruption: number;
}

export interface ResourceConfig {
  geography: GeographyKind;
  arable: number;
  minerals: number;
  energy: number;
  water: number;
  climate: number;
  urbanization: number;
}

export interface EventToggles {
  pandemics: boolean;
  disasters: boolean;
  wars: boolean;
  booms: boolean;
  recessions: boolean;
  /** 0–1 multiplier on random shock odds. */
  intensity: number;
}

export interface ScriptedEvent {
  /** 1-based simulation year. */
  year: number;
  /** 1–12. */
  month: number;
  type: ShockKind;
  severity?: number;
  months?: number;
}

export interface SimConfig {
  name: string;
  seed: number;
  population: number;
  government: GovernmentId;
  economy: EconomyModel;
  taxation: TaxConfig;
  policies: PolicyConfig;
  resources: ResourceConfig;
  /** Target adult-wealth Gini at founding, about 0.18–0.7. */
  inequality: number;
  /** 0 agrarian … 1 advanced. */
  technology: number;
  events: EventToggles;
  scriptedEvents: ScriptedEvent[];
  /** Horizon in years. Ignored while openEnded is set. */
  years: number;
  openEnded: boolean;
  allowRegimeChange: boolean;
  allowPolicyDrift: boolean;
  /** sandbox keeps the original free-form world. backtest and forward use bundled history. */
  mode: "sandbox" | "backtest" | "forward";
  /** YYYY-MM. Sandbox ignores it. Forward and backtest start the calendar and the asset tape here. */
  startDate: string;
  calibrationId: string | null;
  scenarioId: string | null;
  /** Friend links spread loyalty. Off unless a preset turns it on. */
  socialNetworks: boolean;
  /** Spouses pool part of their pay before tax. Off unless a preset turns it on. */
  households: boolean;
  /** Central bank, credit, and the five asset prices. On by default; it does not rewrite people's wealth. */
  financialSystem: boolean;
  /** Capability, adoption, and governance of AI. Zeros leave jobs and prices on the old path. */
  ai: AiConfig;
  /** Healthcare, insurance, retirement, housing, energy, bonds, media, and climate. Neutral numbers leave the old path. */
  institutions: InstitutionsConfig;
}

export interface JobDef {
  id: string;
  title: string;
  sector: SectorId;
  prestige: number;
  education: number;
  /** Relative productivity. 1 is an ordinary wage. */
  baseWage: number;
  /** Share of the sector's labor demand. Sums to 1 within each sector. */
  demand: number;
  publicBias: number;
  hazard: number;
  creativity: number;
}

export interface GovernmentProfile {
  id: GovernmentId;
  name: string;
  blurb: string;
  elections: "none" | "sham" | "periodic" | "frequent";
  electionMonths: number;
  speechFloor: number;
  speechCap: number;
  propertyFloor: number;
  propertyCap: number;
  corruptionBias: number;
  coercion: number;
  efficiency: number;
  innovation: number;
  stabilityBase: number;
  legitimacy: Legitimacy;
  publicSector: number;
  militaryBias: number;
  clergyBias: number;
  entrepreneurship: number;
  /** -100 left … 100 right */
  econ: number;
  /** -100 cosmopolitan … 100 traditional */
  soc: number;
  title: string;
}

export interface PolicyState extends PolicyConfig {
  incomeRate: number;
  ubiShare: number;
  wealthRate: number;
  consumptionRate: number;
  landRate: number;
  corporateRate: number;
  incomeModel: IncomeTaxModel;
}

export interface Drift {
  welfare: number;
  policing: number;
  healthcare: number;
  education: number;
  incomeRate: number;
  ubiShare: number;
}

export interface Agent {
  id: number;
  name: string;
  alive: boolean;
  emigrated: boolean;
  sex: "f" | "m";
  ageMonths: number;
  health: number;
  education: number;
  skill: number;
  wealth: number;
  income: number;
  transfer: number;
  job: string;
  employer: "private" | "public" | "self" | "none";
  makework: boolean;
  firmId: number | null;
  lastSector: SectorId | null;
  o: number;
  c: number;
  e: number;
  a: number;
  n: number;
  mbti: string;
  enneagram: number;
  happiness: number;
  phys: number;
  safety: number;
  belonging: number;
  esteem: number;
  actualization: number;
  /** Stable propensity, 0–1. Situational crime uses this plus poverty and policing. */
  criminality: number;
  economicLean: number;
  socialLean: number;
  religiosity: number;
  loyalty: number;
  spouseId: number | null;
  parentIds: number[];
  originClass: number;
  classNow: number;
  region: 0 | 1 | 2;
  prisonMonths: number;
  crimesCommitted: number;
  timesJailed: number;
  childCount: number;
  birthTick: number;
  deathTick: number | null;
  /** Neighbor ids. Empty unless social networks are on. */
  links: number[];
}

export interface Firm {
  id: number;
  ownerId: number;
  sector: SectorId;
  capital: number;
  profit: number;
  foundedTick: number;
  alive: boolean;
}

export interface Shock {
  kind: ShockKind;
  monthsLeft: number;
  severity: number;
}

export interface HistoryPoint {
  tick: number;
  year: number;
  month: number;
  population: number;
  births: number;
  deaths: number;
  gdp: number;
  gdpPerCapita: number;
  gdpIndex: number;
  inflationAnnual: number;
  unemployment: number;
  gini: number;
  happiness: number;
  health: number;
  lifeExpectancy: number;
  crimeRate: number;
  revenue: number;
  spending: number;
  balance: number;
  debt: number;
  debtToGdp: number;
  stability: number;
  approval: number;
  protest: number;
  housingCost: number;
  medianWage: number;
  medianWealth: number;
  businesses: number;
  technology: number;
  government: GovernmentId;
  immigrants: number;
  emigrants: number;
  marriages: number;
  students: number;
  prisoners: number;
  cpi: number;
  mobility: number;
  shortage: number;
  arrests: number;
  sp500: number;
  nasdaq: number;
  gold: number;
  silver: number;
  bitcoin: number;
  policyRate: number;
  aiCapability: number;
  aiAdoption: number;
  aiTrust: number;
  aiDisplacement: number;
  aiProductivity: number;
  bankSolvency: number;
  credit: number;
  moneyIndex: number;
  /** Simulated oil index. 100 is the calm start. Not a recorded quote. */
  oil: number;
  /** 10-year yield in percent. 4.2 means 4.2%. */
  yield10y: number;
  /** Trade-weighted dollar index. 100 is the calm start. */
  dollar: number;
  institutions: InstitutionPoint;
}

/** Where a starting price came from. Synthetic and index paths are not recorded quotes. */
export type TapeSource = "shiller" | "world-bank" | "local" | "index" | "synthetic";

export interface FinanceState {
  policyRate: number;
  moneyIndex: number;
  credit: number;
  bankSolvency: number;
  risk: number;
  crashMonths: number;
  markets: {
    sp500: number;
    nasdaq: number;
    gold: number;
    silver: number;
    bitcoin: number;
  };
  /** Present on worlds created after the public tape. Older saves omit it. */
  sources?: Record<"sp500" | "nasdaq" | "gold" | "silver" | "bitcoin", TapeSource>;
  anchors?: { sp500: number; nasdaq: number; gold: number; silver: number; bitcoin: number };
  earningsBase?: number;
  prevPolicyRate?: number;
  prevInflation?: number;
  prevUnemployment?: number;
  prevCorporateRate?: number;
}

export interface SimEvent {
  id: number;
  tick: number;
  year: number;
  month: number;
  severity: "info" | "notable" | "critical";
  type: string;
  title: string;
  detail: string;
}

export interface GroupAccumulator {
  ticks: number;
  happiness: number;
  income: number;
  wealth: number;
}

export interface Accumulators {
  byMbti: Record<string, GroupAccumulator>;
  byJob: Record<string, GroupAccumulator>;
  byEnneagram: Record<string, GroupAccumulator>;
  byOriginClass: Record<string, GroupAccumulator>;
}

export interface Totals {
  births: number;
  deaths: number;
  crimes: number;
  arrests: number;
  marriages: number;
  revolutions: number;
  elections: number;
  businessesFounded: number;
  bankruptcies: number;
  immigrants: number;
  emigrants: number;
  taxIncome: number;
  taxWealth: number;
  taxVat: number;
  taxLand: number;
  taxCorporate: number;
}

export interface SimState {
  version: 1;
  config: SimConfig;
  tick: number;
  rngState: number;
  status: "running" | "paused" | "completed";
  pastEnd: boolean;
  nextAgentId: number;
  nextFirmId: number;
  nextEventId: number;
  agents: Agent[];
  firms: Firm[];
  government: GovernmentId;
  drift: Drift;
  policy: PolicyState;
  shocks: Shock[];
  prices: Record<SectorId, number>;
  sectorSupply: Record<SectorId, number>;
  cpi: number;
  prevCpi: number;
  /** Permanent price-level shift from defaults and similar breaks. Background inflation is applied on top. */
  priceLevel: number;
  tech: number;
  debt: number;
  publicCapital: number;
  housingStock: number;
  housingBill: number;
  stability: number;
  protest: number;
  strike: number;
  shortage: number;
  foodShortage: number;
  incumbent: "reform" | "order";
  leaderId: number | null;
  leaderName: string;
  leaderTitle: string;
  monthsToElection: number;
  austerityMonths: number;
  defaultCooldown: number;
  defeatMonths: number;
  religiosityEma: number;
  medianWage: number;
  happinessMean: number;
  prevRealGdpPc: number;
  lastProtestBand: number;
  lastCapitalFlightTick: number;
  estateWindfall: number;
  monthBirths: number;
  monthDeaths: number;
  monthCrimes: number;
  monthArrests: number;
  monthMarriages: number;
  monthImmigrants: number;
  monthEmigrants: number;
  realGdp: number;
  nominalGdp: number;
  revenue: number;
  spending: number;
  totals: Totals;
  accumulators: Accumulators;
  recentEvents: SimEvent[];
  governmentHistory: { tick: number; from: GovernmentId; to: GovernmentId }[];
  initial: HistoryPoint;
  macro: HistoryPoint;
  baseGdpPerCapita: number;
  policyLag: number;
  finance: FinanceState;
  courtBacklog: number;
  markers: { tick: number; label: string }[];
  ai: AiState;
  realm: RealmState;
}

export interface ReportGroup {
  kind: "job" | "mbti" | "enneagram" | "class";
  key: string;
  label: string;
  happiness: number;
  income: number;
  wealth: number;
  people: number;
}

export interface ReportCause {
  setting: string;
  effect: string;
}

export interface NotableCitizen {
  id: number;
  name: string;
  role: string;
  detail: string;
}

export interface Report {
  title: string;
  society: string;
  interim: boolean;
  yearsElapsed: number;
  summary: string;
  verdict: string;
  highlights: string[];
  causes: ReportCause[];
  winners: ReportGroup[];
  losers: ReportGroup[];
  classes: ReportGroup[];
  personalities: ReportGroup[];
  enneagrams: ReportGroup[];
  notableEvents: SimEvent[];
  notableCitizens: NotableCitizen[];
  governmentPath: string;
  start: HistoryPoint;
  end: HistoryPoint;
  averages: {
    happiness: number;
    unemployment: number;
    gini: number;
    inflation: number;
    crime: number;
    stability: number;
    growth: number;
  };
  series: HistoryPoint[];
  totals: Totals;
  markets: { label: string; start: number; end: number; change: number }[];
  realism: {
    score: number;
    notes: string[];
    series: { asset: string; label: string; sim: number[]; actual: number[]; labels: string[] }[];
  } | null;
  ai: {
    capability: number;
    adoption: number;
    trust: number;
    displacement: number;
    productivity: number;
    oversight: number;
    note: string;
  };
  sections: ReportSection[];
  monteCarlo: {
    seeds: number;
    months: number;
    population: number;
    rows: { metric: string; p10: number; p50: number; p90: number }[];
  } | null;
  window: { from: string; to: string; months: number };
}

export interface ReportMetric {
  label: string;
  start: number;
  end: number;
  change: number;
  unit: "number" | "percent" | "index" | "points" | "rate";
}

export interface ReportSection {
  id: string;
  title: string;
  narrative: string;
  metrics: ReportMetric[];
  series?: { name: string; values: number[] };
}

export interface Comparison {
  names: string[];
  settingDiffs: { field: string; values: string[] }[];
  metrics: {
    metric: string;
    hint: string;
    values: number[];
    bestIndex: number;
    higherIsBetter: boolean;
    format: "number" | "index" | "gini" | "percent" | "years";
  }[];
  narrative: string;
}
