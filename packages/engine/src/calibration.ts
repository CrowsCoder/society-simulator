import { makeConfig, type ConfigPatch } from "./config.js";
import { institutionsFor } from "./institutions.js";
import type { SimConfig } from "./types.js";

export interface AgeBand {
  /** Upper age in years, inclusive. */
  to: number;
  /** Share of the population in (previous, to]. */
  share: number;
}

export interface CalibrationProfile {
  id: string;
  name: string;
  era: string;
  place: string;
  summary: string;
  /** Census-style age structure. Shares should sum to 1. */
  age: { to: number; share: number }[];
  /** Adult education mean the founding population is shifted toward, 0–100. */
  educationMean: number;
  sources: string[];
}

export const CALIBRATIONS: CalibrationProfile[] = [
  {
    id: "usa-2026",
    name: "United States",
    era: "2026",
    place: "United States",
    summary: "A federal republic with a mixed economy, a progressive income tax, no federal VAT, and a 2023–24 age structure carried into 2026.",
    age: [
      { to: 17, share: 0.217 },
      { to: 64, share: 0.61 },
      { to: 95, share: 0.173 },
    ],
    educationMean: 62,
    sources: [
      "U.S. Census Bureau population estimates, 2023–2024 age shares, carried forward because a 2026 census vintage is not what this file is.",
      "BLS household survey unemployment near 4.2% in 2024–2025, used as the labor climate the preset is aiming at.",
      "Federal Reserve SCF 2022 wealth concentration, compressed to this model’s adult-wealth Gini.",
      "Internal Revenue Code: 21% corporate rate, progressive individual income tax, no federal VAT. A 6% consumption tax stands in for typical state sales taxes.",
    ],
  },
  {
    id: "usa-2007",
    name: "United States",
    era: "2007",
    place: "United States",
    summary: "The last year before the financial crisis: low unemployment, a housing boom, and a federal republic that still thought the debt was manageable.",
    age: [
      { to: 17, share: 0.245 },
      { to: 64, share: 0.625 },
      { to: 95, share: 0.13 },
    ],
    educationMean: 58,
    sources: [
      "Census 2007 age structure, rounded.",
      "BLS unemployment about 4.6% in 2007.",
    ],
  },
  {
    id: "germany-2024",
    name: "Germany",
    era: "2024",
    place: "Germany",
    summary: "Parliamentary democracy, a thick welfare state, and a 19% VAT.",
    age: [
      { to: 17, share: 0.18 },
      { to: 64, share: 0.6 },
      { to: 95, share: 0.22 },
    ],
    educationMean: 60,
    sources: [
      "UN World Population Prospects 2024, Germany, rounded age shares.",
      "Destatis / Eurostat unemployment in the mid-single digits in 2024.",
      "Standard VAT rate 19% (UStG).",
    ],
  },
  {
    id: "japan-2024",
    name: "Japan",
    era: "2024",
    place: "Japan",
    summary: "An old population, a constitutional monarchy, and very little immigration.",
    age: [
      { to: 17, share: 0.14 },
      { to: 64, share: 0.57 },
      { to: 95, share: 0.29 },
    ],
    educationMean: 64,
    sources: [
      "Statistics Bureau of Japan: about 29% of the population aged 65 or older in 2024.",
      "Labour Force Survey unemployment near 2.5% in 2024.",
    ],
  },
  {
    id: "brazil-2024",
    name: "Brazil",
    era: "2024",
    place: "Brazil",
    summary: "A younger presidential republic, higher inequality, and a thinner safety net.",
    age: [
      { to: 17, share: 0.27 },
      { to: 64, share: 0.64 },
      { to: 95, share: 0.09 },
    ],
    educationMean: 48,
    sources: [
      "UN World Population Prospects 2024, Brazil, rounded age shares.",
      "IBGE labor and income releases, 2024, for the inequality and unemployment climate.",
    ],
  },
];

const byId = new Map(CALIBRATIONS.map((profile) => [profile.id, profile]));

export function calibrationById(id: string | null | undefined): CalibrationProfile | undefined {
  if (!id) return undefined;
  return byId.get(id);
}

/** Draw an age in months from a published age structure. Uses the caller’s RNG. */
export function ageMonthsFromProfile(profile: CalibrationProfile, draw: number, jitter: number): number {
  let cursor = 0;
  let from = 0;
  for (const band of profile.age) {
    cursor += band.share;
    if (draw <= cursor || band === profile.age[profile.age.length - 1]) {
      const span = Math.max(1, band.to - from);
      const years = from + jitter * span;
      return Math.max(0, Math.round(years * 12));
    }
    from = band.to;
  }
  return 30 * 12;
}

function preset(id: string, patch: ConfigPatch): SimConfig {
  const config = makeConfig({
    ...patch,
    calibrationId: id,
    mode: patch.mode ?? "forward",
    socialNetworks: patch.socialNetworks ?? true,
    households: patch.households ?? true,
    financialSystem: true,
  });
  config.calibrationId = id;
  config.institutions = institutionsFor(id);
  return config;
}

export const COUNTRY_PRESETS: { id: string; pitch: string; config: SimConfig }[] = [
  {
    id: "usa-2026",
    pitch: "Federal republic, Census-shaped ages, progressive tax, corporate 21%, sales tax instead of a VAT.",
    config: preset("usa-2026", {
      name: "United States, 2026",
      seed: 202601,
      startDate: "2026-01",
      mode: "forward",
      population: 900,
      years: 20,
      government: "federal_republic",
      economy: "mixed",
      inequality: 0.7,
      technology: 0.86,
      taxation: { incomeModel: "progressive", incomeRate: 0.37, wealthRate: 0, consumptionRate: 0.06, landRate: 0.008, corporateRate: 0.21, ubiShare: 0 },
      policies: { minimumWage: 0.38, welfare: 0.42, policing: 0.4, speechFreedom: 0.84, propertyRights: 0.82, immigration: 0.36, healthcare: 0.72, education: 0.64, corruption: 0.24 },
      resources: { geography: "continental", arable: 0.72, minerals: 0.55, energy: 0.7, water: 0.62, climate: 0.6, urbanization: 0.82 },
      events: { pandemics: true, disasters: true, wars: false, booms: true, recessions: true, intensity: 0.35 },
    }),
  },
  {
    id: "usa-2007",
    pitch: "Late housing boom. The starting point for a 2008 backtest.",
    config: preset("usa-2007", {
      name: "United States, 2007",
      seed: 200709,
      startDate: "2007-12",
      mode: "forward",
      population: 800,
      years: 8,
      government: "federal_republic",
      economy: "free",
      inequality: 0.62,
      technology: 0.7,
      taxation: { incomeModel: "progressive", incomeRate: 0.35, wealthRate: 0, consumptionRate: 0.06, landRate: 0.006, corporateRate: 0.35, ubiShare: 0 },
      policies: { minimumWage: 0.32, welfare: 0.34, policing: 0.42, speechFreedom: 0.8, propertyRights: 0.86, immigration: 0.4, healthcare: 0.58, education: 0.58, corruption: 0.22 },
      resources: { geography: "continental", arable: 0.7, minerals: 0.55, energy: 0.68, water: 0.62, climate: 0.62, urbanization: 0.8 },
      events: { pandemics: false, disasters: true, wars: false, booms: true, recessions: true, intensity: 0.4 },
    }),
  },
  {
    id: "germany-2024",
    pitch: "Parliamentary social state, 19% VAT, older than the United States.",
    config: preset("germany-2024", {
      name: "Germany, 2024",
      seed: 202401,
      startDate: "2024-01",
      mode: "forward",
      population: 800,
      government: "parliamentary_democracy",
      economy: "mixed",
      inequality: 0.46,
      technology: 0.8,
      taxation: { incomeModel: "progressive", incomeRate: 0.45, wealthRate: 0.004, consumptionRate: 0.19, landRate: 0.01, corporateRate: 0.3, ubiShare: 0.02 },
      policies: { minimumWage: 0.52, welfare: 0.74, policing: 0.36, speechFreedom: 0.78, propertyRights: 0.7, immigration: 0.48, healthcare: 0.8, education: 0.72, corruption: 0.14 },
      resources: { geography: "continental", arable: 0.55, minerals: 0.28, energy: 0.42, water: 0.66, climate: 0.64, urbanization: 0.77 },
    }),
  },
  {
    id: "japan-2024",
    pitch: "Nearly 30% of the population is 65 or older. Immigration is a trickle.",
    config: preset("japan-2024", {
      name: "Japan, 2024",
      seed: 202406,
      startDate: "2024-06",
      mode: "forward",
      population: 800,
      government: "constitutional_monarchy",
      economy: "mixed",
      inequality: 0.4,
      technology: 0.84,
      taxation: { incomeModel: "progressive", incomeRate: 0.4, wealthRate: 0.002, consumptionRate: 0.1, landRate: 0.012, corporateRate: 0.3, ubiShare: 0 },
      policies: { minimumWage: 0.42, welfare: 0.58, policing: 0.34, speechFreedom: 0.72, propertyRights: 0.74, immigration: 0.08, healthcare: 0.78, education: 0.7, corruption: 0.16 },
      resources: { geography: "island", arable: 0.22, minerals: 0.12, energy: 0.28, water: 0.7, climate: 0.62, urbanization: 0.9 },
    }),
  },
  {
    id: "brazil-2024",
    pitch: "Younger, more unequal, presidential.",
    config: preset("brazil-2024", {
      name: "Brazil, 2024",
      seed: 202403,
      startDate: "2024-03",
      mode: "forward",
      population: 900,
      government: "presidential_republic",
      economy: "mixed",
      inequality: 0.68,
      technology: 0.58,
      taxation: { incomeModel: "progressive", incomeRate: 0.34, wealthRate: 0.004, consumptionRate: 0.17, landRate: 0.006, corporateRate: 0.34, ubiShare: 0.04 },
      policies: { minimumWage: 0.4, welfare: 0.36, policing: 0.48, speechFreedom: 0.62, propertyRights: 0.58, immigration: 0.12, healthcare: 0.48, education: 0.46, corruption: 0.46 },
      resources: { geography: "continental", arable: 0.62, minerals: 0.7, energy: 0.55, water: 0.72, climate: 0.58, urbanization: 0.72 },
    }),
  },
];
