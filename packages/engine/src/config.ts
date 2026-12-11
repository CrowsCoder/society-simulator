import { defaultAi } from "./ai.js";
import { governmentById } from "./catalog.js";
import { cleanInstitutions, defaultInstitutions } from "./institutions.js";
import { normalizeSeed } from "./rng.js";
import { clamp } from "./stats.js";
import type {
  EconomyModel,
  EventToggles,
  GeographyKind,
  GovernmentId,
  IncomeTaxModel,
  AiConfig,
  InstitutionsConfig,
  PolicyConfig,
  ResourceConfig,
  ScriptedEvent,
  ShockKind,
  SimConfig,
  TaxConfig,
} from "./types.js";

const GOVERNMENT_IDS = new Set<GovernmentId>([
  "direct_democracy",
  "representative_democracy",
  "parliamentary_democracy",
  "presidential_republic",
  "federal_republic",
  "constitutional_monarchy",
  "absolute_monarchy",
  "dictatorship",
  "military_junta",
  "oligarchy",
  "theocracy",
  "technocracy",
  "communism",
  "socialism",
  "anarchy",
  "one_party_state",
  "tribal_chiefdom",
  "corporatism",
  "minarchy",
  "confederation",
  "ai_technocracy",
]);

const ECONOMIES = new Set<EconomyModel>(["free", "mixed", "planned"]);
const TAXES = new Set<IncomeTaxModel>(["flat", "progressive", "regressive"]);
const GEOS = new Set<GeographyKind>(["coastal", "landlocked", "island", "continental"]);
const SHOCKS = new Set<ShockKind>(["pandemic", "disaster", "war", "boom", "recession"]);

export function defaultConfig(): SimConfig {
  return {
    name: "New Society",
    seed: 48291,
    population: 800,
    government: "representative_democracy",
    economy: "mixed",
    taxation: {
      incomeModel: "progressive",
      incomeRate: 0.36,
      wealthRate: 0.006,
      consumptionRate: 0.14,
      landRate: 0.012,
      corporateRate: 0.18,
      ubiShare: 0.04,
    },
    policies: {
      minimumWage: 0.5,
      welfare: 0.55,
      policing: 0.45,
      speechFreedom: 0.75,
      propertyRights: 0.72,
      immigration: 0.4,
      healthcare: 0.62,
      education: 0.6,
      corruption: 0.22,
    },
    resources: {
      geography: "coastal",
      arable: 0.62,
      minerals: 0.48,
      energy: 0.55,
      water: 0.7,
      climate: 0.68,
      urbanization: 0.58,
    },
    inequality: 0.36,
    technology: 0.62,
    events: {
      pandemics: true,
      disasters: true,
      wars: true,
      booms: true,
      recessions: true,
      intensity: 0.55,
    },
    scriptedEvents: [],
    years: 40,
    openEnded: false,
    allowRegimeChange: true,
    allowPolicyDrift: true,
    mode: "sandbox",
    startDate: "2026-01",
    calibrationId: null,
    scenarioId: null,
    socialNetworks: false,
    households: false,
    financialSystem: true,
    ai: defaultAi(),
    institutions: defaultInstitutions(),
  };
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function cleanName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const t = value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60);
  return t || fallback;
}

export function sanitizeConfig(input: unknown): SimConfig {
  const d = defaultConfig();
  const src = input && typeof input === "object" ? (input as Partial<SimConfig>) : {};
  const tax = { ...d.taxation, ...(src.taxation ?? {}) };
  const pol = { ...d.policies, ...(src.policies ?? {}) };
  const res = { ...d.resources, ...(src.resources ?? {}) };
  const ev = { ...d.events, ...(src.events ?? {}) };
  const government = GOVERNMENT_IDS.has(src.government as GovernmentId) ? (src.government as GovernmentId) : d.government;
  const economy = ECONOMIES.has(src.economy as EconomyModel) ? (src.economy as EconomyModel) : d.economy;
  const geography = GEOS.has(res.geography) ? res.geography : d.resources.geography;
  const incomeModel = TAXES.has(tax.incomeModel) ? tax.incomeModel : d.taxation.incomeModel;

  const scripted: ScriptedEvent[] = [];
  if (Array.isArray(src.scriptedEvents)) {
    for (const item of src.scriptedEvents.slice(0, 6)) {
      if (!item || typeof item !== "object") continue;
      const e = item as ScriptedEvent;
      if (!SHOCKS.has(e.type)) continue;
      scripted.push({
        year: Math.round(num(e.year, 1, 1, 400)),
        month: Math.round(num(e.month, 1, 1, 12)),
        type: e.type,
        severity: e.severity == null ? undefined : num(e.severity, 0.6, 0.2, 1),
        months: e.months == null ? undefined : Math.round(num(e.months, 6, 1, 48)),
      });
    }
  }

  return {
    name: cleanName(src.name, d.name),
    seed: normalizeSeed(num(src.seed, d.seed, 1, 2147483646)),
    population: Math.round(num(src.population, d.population, 40, 5000)),
    government,
    economy,
    taxation: {
      incomeModel,
      incomeRate: num(tax.incomeRate, d.taxation.incomeRate, 0, 0.7),
      wealthRate: num(tax.wealthRate, d.taxation.wealthRate, 0, 0.08),
      consumptionRate: num(tax.consumptionRate, d.taxation.consumptionRate, 0, 0.4),
      landRate: num(tax.landRate, d.taxation.landRate, 0, 0.08),
      corporateRate: num(tax.corporateRate, d.taxation.corporateRate, 0, 0.55),
      ubiShare: num(tax.ubiShare, d.taxation.ubiShare, 0, 0.45),
    },
    policies: {
      minimumWage: num(pol.minimumWage, d.policies.minimumWage, 0, 1),
      welfare: num(pol.welfare, d.policies.welfare, 0, 1),
      policing: num(pol.policing, d.policies.policing, 0, 1),
      speechFreedom: num(pol.speechFreedom, d.policies.speechFreedom, 0, 1),
      propertyRights: num(pol.propertyRights, d.policies.propertyRights, 0, 1),
      immigration: num(pol.immigration, d.policies.immigration, 0, 1),
      healthcare: num(pol.healthcare, d.policies.healthcare, 0, 1),
      education: num(pol.education, d.policies.education, 0, 1),
      corruption: num(pol.corruption, d.policies.corruption, 0, 1),
    },
    resources: {
      geography,
      arable: num(res.arable, d.resources.arable, 0, 1),
      minerals: num(res.minerals, d.resources.minerals, 0, 1),
      energy: num(res.energy, d.resources.energy, 0, 1),
      water: num(res.water, d.resources.water, 0, 1),
      climate: num(res.climate, d.resources.climate, 0, 1),
      urbanization: num(res.urbanization, d.resources.urbanization, 0, 1),
    },
    inequality: num(src.inequality, d.inequality, 0.18, 0.86),
    technology: num(src.technology, d.technology, 0.05, 0.95),
    events: {
      pandemics: bool(ev.pandemics, d.events.pandemics),
      disasters: bool(ev.disasters, d.events.disasters),
      wars: bool(ev.wars, d.events.wars),
      booms: bool(ev.booms, d.events.booms),
      recessions: bool(ev.recessions, d.events.recessions),
      intensity: num(ev.intensity, d.events.intensity, 0, 1),
    },
    scriptedEvents: scripted,
    years: Math.round(num(src.years, d.years, 1, 200)),
    openEnded: bool(src.openEnded, d.openEnded),
    allowRegimeChange: bool(src.allowRegimeChange, d.allowRegimeChange),
    allowPolicyDrift: bool(src.allowPolicyDrift, d.allowPolicyDrift),
    mode: src.mode === "backtest" || src.mode === "forward" || src.mode === "sandbox" ? src.mode : d.mode,
    startDate: typeof src.startDate === "string" && /^\d{4}-\d{2}$/.test(src.startDate) ? src.startDate : d.startDate,
    calibrationId: typeof src.calibrationId === "string" ? src.calibrationId.slice(0, 40) : null,
    scenarioId: typeof src.scenarioId === "string" ? src.scenarioId.slice(0, 40) : null,
    socialNetworks: bool(src.socialNetworks, d.socialNetworks),
    households: bool(src.households, d.households),
    financialSystem: bool(src.financialSystem, d.financialSystem),
    ai: cleanAi(src.ai, d.ai),
    institutions: cleanInstitutions(src.institutions, d.institutions),
  };
}

function cleanAi(value: Partial<AiConfig> | undefined, fallback: AiConfig): AiConfig {
  const src = value ?? {};
  return {
    capability: num(src.capability, fallback.capability, 0, 1),
    improvement: num(src.improvement, fallback.improvement, 0, 0.03),
    adoption: num(src.adoption, fallback.adoption, 0, 1),
    automation: num(src.automation, fallback.automation, 0, 1),
    regulation: num(src.regulation, fallback.regulation, 0, 1),
    safety: num(src.safety, fallback.safety, 0, 1),
    corporateOwnership: num(src.corporateOwnership, fallback.corporateOwnership, 0, 1),
    stateOwnership: num(src.stateOwnership, fallback.stateOwnership, 0, 1),
    dividend: num(src.dividend, fallback.dividend, 0, 1),
    aiTax: num(src.aiTax, fallback.aiTax, 0, 0.4),
    oversight: num(src.oversight, fallback.oversight, 0, 1),
  };
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export interface ConfigPatch {
  name?: string;
  seed?: number;
  population?: number;
  government?: GovernmentId;
  economy?: EconomyModel;
  taxation?: Partial<TaxConfig>;
  policies?: Partial<PolicyConfig>;
  resources?: Partial<ResourceConfig>;
  inequality?: number;
  technology?: number;
  events?: Partial<EventToggles>;
  scriptedEvents?: ScriptedEvent[];
  years?: number;
  openEnded?: boolean;
  allowRegimeChange?: boolean;
  allowPolicyDrift?: boolean;
  mode?: SimConfig["mode"];
  startDate?: string;
  calibrationId?: string | null;
  scenarioId?: string | null;
  socialNetworks?: boolean;
  households?: boolean;
  financialSystem?: boolean;
  ai?: Partial<AiConfig>;
  institutions?: InstitutionsConfig;
}

export function makeConfig(patch: ConfigPatch = {}): SimConfig {
  const d = defaultConfig();
  return sanitizeConfig({
    ...d,
    ...patch,
    taxation: { ...d.taxation, ...patch.taxation },
    policies: { ...d.policies, ...patch.policies },
    resources: { ...d.resources, ...patch.resources },
    events: { ...d.events, ...patch.events },
    scriptedEvents: patch.scriptedEvents ?? [],
    institutions: patch.institutions ?? d.institutions,
  });
}

export interface Preset {
  id: string;
  name: string;
  pitch: string;
  config: SimConfig;
}

export const PRESETS: Preset[] = [
  {
    id: "ai-technocracy",
    name: "Lattice",
    pitch: "An AI technocracy. Models draft the budget. Humans keep a veto, a dividend, and the switch.",
    config: makeConfig({
      name: "Lattice",
      seed: 202611,
      government: "ai_technocracy",
      economy: "mixed",
      inequality: 0.4,
      technology: 0.84,
      population: 800,
      years: 24,
      taxation: { incomeModel: "progressive", incomeRate: 0.34, wealthRate: 0.004, consumptionRate: 0.1, landRate: 0.01, corporateRate: 0.18, ubiShare: 0.06 },
      policies: { minimumWage: 0.42, welfare: 0.58, policing: 0.36, speechFreedom: 0.62, propertyRights: 0.7, immigration: 0.4, healthcare: 0.74, education: 0.8, corruption: 0.12 },
      ai: {
        capability: 0.64,
        improvement: 0.004,
        adoption: 0.72,
        automation: 0.42,
        regulation: 0.58,
        safety: 0.74,
        corporateOwnership: 0.22,
        stateOwnership: 0.4,
        dividend: 0.38,
        aiTax: 0.1,
        oversight: 0.66,
      },
      events: { pandemics: true, disasters: true, wars: false, booms: true, recessions: true, intensity: 0.3 },
    }),
  },
  {
    id: "nordic",
    name: "Nordmark",
    pitch: "High-trust parliamentary democracy, progressive taxes, and a thick welfare state.",
    config: makeConfig({
      name: "Nordmark",
      seed: 12041,
      government: "parliamentary_democracy",
      economy: "mixed",
      inequality: 0.28,
      technology: 0.74,
      population: 900,
      years: 40,
      taxation: { incomeModel: "progressive", incomeRate: 0.48, wealthRate: 0.008, consumptionRate: 0.22, landRate: 0.015, corporateRate: 0.22, ubiShare: 0.05 },
      policies: { minimumWage: 0.48, welfare: 0.82, policing: 0.38, speechFreedom: 0.88, propertyRights: 0.7, immigration: 0.48, healthcare: 0.9, education: 0.88, corruption: 0.08 },
      resources: { geography: "coastal", arable: 0.48, minerals: 0.35, energy: 0.5, water: 0.8, climate: 0.62, urbanization: 0.72 },
    }),
  },
  {
    id: "laissez",
    name: "Port Liberty",
    pitch: "A minarchy with flat taxes, open trade, and very little standing between a person and the market.",
    config: makeConfig({
      name: "Port Liberty",
      seed: 90812,
      government: "minarchy",
      economy: "free",
      inequality: 0.48,
      technology: 0.7,
      population: 800,
      taxation: { incomeModel: "flat", incomeRate: 0.12, wealthRate: 0, consumptionRate: 0.05, landRate: 0.004, corporateRate: 0.08, ubiShare: 0 },
      policies: { minimumWage: 0, welfare: 0.12, policing: 0.28, speechFreedom: 0.95, propertyRights: 0.95, immigration: 0.62, healthcare: 0.22, education: 0.28, corruption: 0.1 },
      resources: { geography: "coastal", arable: 0.4, minerals: 0.45, energy: 0.6, water: 0.66, climate: 0.7, urbanization: 0.78 },
    }),
  },
  {
    id: "developmental",
    name: "High Meridian",
    pitch: "A one-party developmental state. Speech is narrow, investment is not, corruption is hunted.",
    config: makeConfig({
      name: "High Meridian",
      seed: 44190,
      government: "one_party_state",
      economy: "mixed",
      inequality: 0.4,
      technology: 0.48,
      population: 1100,
      taxation: { incomeModel: "flat", incomeRate: 0.22, wealthRate: 0.004, consumptionRate: 0.12, landRate: 0.01, corporateRate: 0.16, ubiShare: 0.01 },
      policies: { minimumWage: 0.2, welfare: 0.28, policing: 0.62, speechFreedom: 0.18, propertyRights: 0.55, immigration: 0.15, healthcare: 0.48, education: 0.7, corruption: 0.16 },
      resources: { geography: "continental", arable: 0.55, minerals: 0.6, energy: 0.58, water: 0.5, climate: 0.6, urbanization: 0.5 },
    }),
  },
  {
    id: "absolutism",
    name: "Crownvale",
    pitch: "An absolute monarchy with a full treasury, a quiet press, and a long memory.",
    config: makeConfig({
      name: "Crownvale",
      seed: 33012,
      government: "absolute_monarchy",
      economy: "mixed",
      inequality: 0.5,
      technology: 0.34,
      population: 700,
      taxation: { incomeModel: "regressive", incomeRate: 0.2, wealthRate: 0.002, consumptionRate: 0.1, landRate: 0.02, corporateRate: 0.1, ubiShare: 0 },
      policies: { minimumWage: 0.05, welfare: 0.22, policing: 0.55, speechFreedom: 0.2, propertyRights: 0.48, immigration: 0.12, healthcare: 0.3, education: 0.28, corruption: 0.28 },
      resources: { geography: "continental", arable: 0.72, minerals: 0.3, energy: 0.35, water: 0.64, climate: 0.66, urbanization: 0.28 },
    }),
  },
  {
    id: "theocracy",
    name: "Saint Orval",
    pitch: "Clergy hold the seal. Legitimacy depends on whether the people actually believe.",
    config: makeConfig({
      name: "Saint Orval",
      seed: 67110,
      government: "theocracy",
      economy: "mixed",
      inequality: 0.42,
      technology: 0.36,
      population: 800,
      taxation: { incomeModel: "flat", incomeRate: 0.18, wealthRate: 0.004, consumptionRate: 0.08, landRate: 0.012, corporateRate: 0.1, ubiShare: 0.02 },
      policies: { minimumWage: 0.12, welfare: 0.4, policing: 0.5, speechFreedom: 0.16, propertyRights: 0.45, immigration: 0.18, healthcare: 0.42, education: 0.4, corruption: 0.24 },
      resources: { geography: "landlocked", arable: 0.5, minerals: 0.28, energy: 0.4, water: 0.42, climate: 0.5, urbanization: 0.4 },
    }),
  },
  {
    id: "planned",
    name: "Red Harvest",
    pitch: "A party-state with a planned economy. Work is guaranteed. So are the shortages.",
    config: makeConfig({
      name: "Red Harvest",
      seed: 22008,
      government: "communism",
      economy: "planned",
      inequality: 0.22,
      technology: 0.5,
      population: 1000,
      taxation: { incomeModel: "flat", incomeRate: 0.18, wealthRate: 0.02, consumptionRate: 0.08, landRate: 0, corporateRate: 0.4, ubiShare: 0.06 },
      policies: { minimumWage: 0.4, welfare: 0.7, policing: 0.68, speechFreedom: 0.08, propertyRights: 0.12, immigration: 0.08, healthcare: 0.72, education: 0.74, corruption: 0.32 },
      resources: { geography: "continental", arable: 0.66, minerals: 0.7, energy: 0.62, water: 0.55, climate: 0.48, urbanization: 0.46 },
    }),
  },
  {
    id: "technocracy",
    name: "The Atelier",
    pitch: "A coastal city run by specialists. Schools, labs, and sewers come before speeches.",
    config: makeConfig({
      name: "The Atelier",
      seed: 51515,
      government: "technocracy",
      economy: "mixed",
      inequality: 0.34,
      technology: 0.84,
      population: 700,
      taxation: { incomeModel: "progressive", incomeRate: 0.4, wealthRate: 0.01, consumptionRate: 0.12, landRate: 0.02, corporateRate: 0.16, ubiShare: 0.04 },
      policies: { minimumWage: 0.36, welfare: 0.48, policing: 0.4, speechFreedom: 0.6, propertyRights: 0.78, immigration: 0.55, healthcare: 0.8, education: 0.92, corruption: 0.06 },
      resources: { geography: "island", arable: 0.22, minerals: 0.2, energy: 0.48, water: 0.6, climate: 0.74, urbanization: 0.9 },
    }),
  },
  {
    id: "anarchy",
    name: "Open Reach",
    pitch: "The center has already gone. Watch what fills the space: mutual aid, or a protection racket.",
    config: makeConfig({
      name: "Open Reach",
      seed: 77701,
      government: "anarchy",
      economy: "free",
      inequality: 0.58,
      technology: 0.4,
      population: 650,
      taxation: { incomeModel: "flat", incomeRate: 0.08, wealthRate: 0, consumptionRate: 0.02, landRate: 0, corporateRate: 0.02, ubiShare: 0 },
      policies: { minimumWage: 0, welfare: 0.08, policing: 0.08, speechFreedom: 0.9, propertyRights: 0.3, immigration: 0.5, healthcare: 0.12, education: 0.15, corruption: 0.55 },
      resources: { geography: "landlocked", arable: 0.45, minerals: 0.35, energy: 0.3, water: 0.4, climate: 0.42, urbanization: 0.35 },
      events: { intensity: 0.7 },
    }),
  },
  {
    id: "petro",
    name: "Cinder Oligarchy",
    pitch: "Minerals and fuel under a closed circle. The capital shines. The frontier extracts.",
    config: makeConfig({
      name: "Cinder Oligarchy",
      seed: 64020,
      government: "oligarchy",
      economy: "free",
      inequality: 0.62,
      technology: 0.58,
      population: 800,
      taxation: { incomeModel: "regressive", incomeRate: 0.16, wealthRate: 0, consumptionRate: 0.08, landRate: 0.004, corporateRate: 0.1, ubiShare: 0 },
      policies: { minimumWage: 0.08, welfare: 0.16, policing: 0.58, speechFreedom: 0.22, propertyRights: 0.82, immigration: 0.35, healthcare: 0.28, education: 0.3, corruption: 0.62 },
      resources: { geography: "coastal", arable: 0.18, minerals: 0.92, energy: 0.95, water: 0.28, climate: 0.4, urbanization: 0.66 },
    }),
  },
  {
    id: "agrarian",
    name: "Greenmarch",
    pitch: "A young constitutional monarchy, still mostly fields, with a parliament learning its job.",
    config: makeConfig({
      name: "Greenmarch",
      seed: 19191,
      government: "constitutional_monarchy",
      economy: "mixed",
      inequality: 0.4,
      technology: 0.22,
      population: 900,
      taxation: { incomeModel: "flat", incomeRate: 0.14, wealthRate: 0.002, consumptionRate: 0.06, landRate: 0.02, corporateRate: 0.08, ubiShare: 0 },
      policies: { minimumWage: 0.08, welfare: 0.24, policing: 0.32, speechFreedom: 0.55, propertyRights: 0.6, immigration: 0.2, healthcare: 0.32, education: 0.34, corruption: 0.26 },
      resources: { geography: "continental", arable: 0.88, minerals: 0.25, energy: 0.3, water: 0.75, climate: 0.7, urbanization: 0.22 },
    }),
  },
  {
    id: "federal",
    name: "Federal Vesper",
    pitch: "A rich federal republic. High technology, restless inequality, and elections that still count.",
    config: makeConfig({
      name: "Federal Vesper",
      seed: 80808,
      government: "federal_republic",
      economy: "free",
      inequality: 0.45,
      technology: 0.8,
      population: 1000,
      taxation: { incomeModel: "progressive", incomeRate: 0.32, wealthRate: 0.004, consumptionRate: 0.08, landRate: 0.01, corporateRate: 0.18, ubiShare: 0.02 },
      policies: { minimumWage: 0.28, welfare: 0.35, policing: 0.42, speechFreedom: 0.86, propertyRights: 0.86, immigration: 0.58, healthcare: 0.5, education: 0.66, corruption: 0.18 },
      resources: { geography: "continental", arable: 0.6, minerals: 0.55, energy: 0.7, water: 0.62, climate: 0.66, urbanization: 0.7 },
    }),
  },
  {
    id: "junta",
    name: "Iron Directorate",
    pitch: "The army took the radio station. Budgets, courts, and promotions now run through the barracks.",
    config: makeConfig({
      name: "Iron Directorate",
      seed: 30303,
      government: "military_junta",
      economy: "mixed",
      inequality: 0.46,
      technology: 0.42,
      population: 850,
      taxation: { incomeModel: "flat", incomeRate: 0.16, wealthRate: 0.002, consumptionRate: 0.1, landRate: 0.006, corporateRate: 0.12, ubiShare: 0 },
      policies: { minimumWage: 0.1, welfare: 0.18, policing: 0.75, speechFreedom: 0.1, propertyRights: 0.4, immigration: 0.1, healthcare: 0.3, education: 0.32, corruption: 0.48 },
      resources: { geography: "coastal", arable: 0.4, minerals: 0.5, energy: 0.45, water: 0.5, climate: 0.55, urbanization: 0.48 },
      events: { wars: true, intensity: 0.65 },
    }),
  },
  {
    id: "assembly",
    name: "The Assembly",
    pitch: "Direct democracy with a land tax and a real basic income. Expect referendums and arguments.",
    config: makeConfig({
      name: "The Assembly",
      seed: 42424,
      government: "direct_democracy",
      economy: "mixed",
      inequality: 0.3,
      technology: 0.66,
      population: 600,
      taxation: { incomeModel: "progressive", incomeRate: 0.34, wealthRate: 0.012, consumptionRate: 0.1, landRate: 0.035, corporateRate: 0.2, ubiShare: 0.12 },
      policies: { minimumWage: 0.4, welfare: 0.6, policing: 0.3, speechFreedom: 0.92, propertyRights: 0.58, immigration: 0.45, healthcare: 0.74, education: 0.7, corruption: 0.12 },
      resources: { geography: "island", arable: 0.48, minerals: 0.22, energy: 0.4, water: 0.7, climate: 0.72, urbanization: 0.55 },
    }),
  },
  {
    id: "socialist",
    name: "Commonweal",
    pitch: "Elected socialists, a large public sector, and private shops that still open in the morning.",
    config: makeConfig({
      name: "Commonweal",
      seed: 15151,
      government: "socialism",
      economy: "mixed",
      inequality: 0.3,
      technology: 0.6,
      population: 850,
      taxation: { incomeModel: "progressive", incomeRate: 0.5, wealthRate: 0.015, consumptionRate: 0.16, landRate: 0.02, corporateRate: 0.28, ubiShare: 0.06 },
      policies: { minimumWage: 0.55, welfare: 0.78, policing: 0.36, speechFreedom: 0.72, propertyRights: 0.48, immigration: 0.36, healthcare: 0.86, education: 0.8, corruption: 0.2 },
      resources: { geography: "coastal", arable: 0.58, minerals: 0.4, energy: 0.52, water: 0.68, climate: 0.64, urbanization: 0.6 },
    }),
  },
];

export interface BriefNote {
  tone: "info" | "warn";
  text: string;
}

/** Plain-language tensions between the chosen institutions and the chosen policies. */
export function previewBrief(config: SimConfig): BriefNote[] {
  const cfg = sanitizeConfig(config);
  const g = governmentById(cfg.government);
  const notes: BriefNote[] = [];
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  notes.push({
    tone: "info",
    text: `${g.name} draws legitimacy from ${legitimacyPhrase(g.legitimacy)}. ${g.blurb}`,
  });

  if (cfg.policies.speechFreedom > g.speechCap + 0.04) {
    notes.push({
      tone: "warn",
      text: `${g.name} will not leave speech as open as you set it. The institution caps expression near ${pct(g.speechCap)}, and propaganda fills what the press cannot say.`,
    });
  }
  if (cfg.policies.propertyRights > g.propertyCap + 0.04) {
    notes.push({
      tone: "warn",
      text: `Property rights are written down at ${pct(cfg.policies.propertyRights)}, but ${g.name} only enforces them up to about ${pct(g.propertyCap)}.`,
    });
  }
  if (cfg.policies.propertyRights + 0.04 < g.propertyFloor) {
    notes.push({
      tone: "warn",
      text: `${g.name} protects property more firmly than your slider. Expect the floor near ${pct(g.propertyFloor)}.`,
    });
  }
  if (g.id === "anarchy" && (cfg.taxation.incomeRate > 0.1 || cfg.taxation.ubiShare > 0.02 || cfg.policies.welfare > 0.2)) {
    notes.push({
      tone: "warn",
      text: "Anarchy cannot reliably collect the taxes funding these transfers. The treasury will be thin, and private order will do the rest.",
    });
  }
  if (cfg.economy === "planned" && (g.id === "minarchy" || g.id === "anarchy")) {
    notes.push({
      tone: "warn",
      text: "A planned economy needs a planner. This government will not staff one, so the plan mostly becomes confusion.",
    });
  }
  if (cfg.economy === "free" && (g.id === "communism" || g.id === "one_party_state")) {
    notes.push({
      tone: "info",
      text: "You asked for a free market inside a party-state. The party still owns the commanding heights; markets survive at the edge.",
    });
  }
  if (cfg.policies.minimumWage > 0.6 && cfg.economy === "free") {
    notes.push({
      tone: "warn",
      text: "A high wage floor in a free market prices out low-productivity jobs. Unemployment should rise even if the people who keep work earn more.",
    });
  }
  const transferWeight = cfg.taxation.ubiShare * 1.6 + cfg.policies.welfare * 0.7 + cfg.policies.healthcare * 0.35 + cfg.policies.education * 0.3;
  if (transferWeight > 1.15 && cfg.taxation.incomeRate < 0.2 && cfg.taxation.consumptionRate < 0.08) {
    notes.push({
      tone: "warn",
      text: "Transfers and public services are heavy relative to the tax rates. Expect deficits, then austerity or a default.",
    });
  }
  if (cfg.events.pandemics && cfg.policies.healthcare < 0.25) {
    notes.push({
      tone: "warn",
      text: "Pandemics are enabled and public health is thin. A fever year will show up in the death table.",
    });
  }
  if (g.id === "theocracy") {
    notes.push({
      tone: "info",
      text: "A theocracy is steady only while religiosity stays high. Belief is emergent from personalities, not a slider, and it can drift.",
    });
  }
  if (g.id === "technocracy" && cfg.policies.education < 0.4) {
    notes.push({
      tone: "warn",
      text: "Technocracy runs on schooling. Education funding this low starves the legitimacy it claims.",
    });
  }
  if (cfg.taxation.incomeModel === "regressive" && cfg.policies.welfare < 0.2 && cfg.inequality > 0.45) {
    notes.push({
      tone: "info",
      text: "Regressive taxes on an already unequal founding will widen the gap unless a boom lifts the floor, which it usually does not.",
    });
  }
  if (cfg.taxation.landRate > 0.02) {
    notes.push({
      tone: "info",
      text: "The land-value tax falls on housing wealth rather than effort. It should lean against rents without the same work disincentive as a high income tax.",
    });
  }
  if (!cfg.openEnded) {
    notes.push({
      tone: "info",
      text: `The book closes after ${cfg.years} years and writes a report. Leave it open-ended if you want a society that keeps living until you pause it.`,
    });
  } else {
    notes.push({
      tone: "info",
      text: "This run stays alive after you leave the page. Pause it, speed it up, or write an interim report whenever you want.",
    });
  }
  return notes;
}

function legitimacyPhrase(kind: string): string {
  switch (kind) {
    case "consent":
      return "elections and consent";
    case "tradition":
      return "custom and the crown";
    case "fear":
      return "coercion";
    case "faith":
      return "religious authority";
    case "expertise":
      return "competence";
    case "results":
      return "growth and order";
    case "kin":
      return "kinship";
    default:
      return "nothing in particular";
  }
}
