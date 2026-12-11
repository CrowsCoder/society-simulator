export interface WorldSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: "running" | "paused" | "completed";
  speed: number;
  runToEnd: boolean;
  seed: number;
  mode?: "sandbox" | "backtest" | "forward";
  startDate?: string;
  scenarioId?: string | null;
  openEnded: boolean;
  years: number;
  government: string;
  governmentName: string;
  leaderName: string;
  leaderTitle: string;
  incumbent: "reform" | "order";
  tick: number;
  clock: { year: number; month: number; monthName: string; label: string };
  shocks: { kind: string; monthsLeft: number; severity: number }[];
  austerity: boolean;
  population: number;
  gdpIndex: number;
  gini: number;
  unemployment: number;
  happiness: number;
  health: number;
  lifeExpectancy: number;
  crimeRate: number;
  debtToGdp: number;
  stability: number;
  approval: number;
  protest: number;
  inflationAnnual: number;
  technology: number;
  businesses: number;
  housingCost: number;
  medianWage: number;
  births: number;
  deaths: number;
  mobility: number;
  shortage: number;
  aiCapability?: number;
  aiAdoption?: number;
  aiTrust?: number;
  aiDisplacement?: number;
  aiProductivity?: number;
  marketSources?: Partial<Record<"sp500" | "nasdaq" | "gold" | "silver" | "bitcoin", string>> | null;
  ai?: {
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
  } | null;
}

export interface HistoryPoint {
  tick: number;
  year: number;
  month: number;
  population: number;
  gdpIndex: number;
  gini: number;
  unemployment: number;
  happiness: number;
  lifeExpectancy: number;
  crimeRate: number;
  debtToGdp: number;
  stability: number;
  approval: number;
  inflationAnnual: number;
  births: number;
  deaths: number;
  government: string;
  technology: number;
  mobility: number;
  sp500?: number;
  nasdaq?: number;
  gold?: number;
  silver?: number;
  bitcoin?: number;
  policyRate?: number;
  oil?: number;
  yield10y?: number;
  dollar?: number;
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

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || response.statusText);
  }
  return response.json() as Promise<T>;
}

export function listWorlds() {
  return json<{ worlds: WorldSummary[] }>("/api/worlds");
}

export function createWorld(config: unknown) {
  return json<WorldSummary>("/api/worlds", { method: "POST", body: JSON.stringify(config) });
}

export function getWorld(id: string) {
  return json<{ summary: WorldSummary; recentEvents: SimEvent[] }>(`/api/worlds/${id}`);
}

export function controlWorld(id: string, body: { action: string; speed?: number; kind?: string; policies?: Record<string, number>; lag?: number; ai?: Record<string, number> }) {
  return json<WorldSummary>(`/api/worlds/${id}/control`, { method: "POST", body: JSON.stringify(body) });
}

export function getHistory(id: string) {
  return json<{ history: HistoryPoint[] }>(`/api/worlds/${id}/history`);
}

export function getEvents(id: string, limit = 80) {
  return json<{ events: SimEvent[] }>(`/api/worlds/${id}/events?limit=${limit}`);
}

export function getMosaic(id: string) {
  return json<{ cells: { id: number; h: number; s: number; w: number }[] }>(`/api/worlds/${id}/mosaic`);
}

export function getCitizens(id: string, params: URLSearchParams) {
  return json<{
    total: number;
    page: number;
    citizens: {
      id: number;
      name: string;
      alive: boolean;
      emigrated: boolean;
      age: number;
      job: string;
      title: string;
      mbti: string;
      enneagram: number;
      wealth: number;
      happiness: number;
      health: number;
      region: number;
    }[];
  }>(`/api/worlds/${id}/citizens?${params.toString()}`);
}

export function getCitizen(id: string, citizenId: number) {
  return json<{
    agent: Record<string, unknown> & {
      id: number;
      name: string;
      alive: boolean;
      sex: string;
      ageMonths: number;
      health: number;
      education: number;
      skill: number;
      wealth: number;
      income: number;
      job: string;
      mbti: string;
      enneagram: number;
      o: number;
      c: number;
      e: number;
      a: number;
      n: number;
      happiness: number;
      phys: number;
      safety: number;
      belonging: number;
      esteem: number;
      actualization: number;
      criminality: number;
      economicLean: number;
      socialLean: number;
      religiosity: number;
      loyalty: number;
      childCount: number;
      crimesCommitted: number;
      timesJailed: number;
      prisonMonths: number;
      region: number;
      classNow: number;
      originClass: number;
    };
    title: string;
    lines: string[];
    spouse: { id: number; name: string; alive: boolean } | null;
    children: { id: number; name: string; alive: boolean }[];
    parents: { id: number; name: string; alive: boolean }[];
  }>(`/api/worlds/${id}/citizens/${citizenId}`);
}

export function getReport(id: string, query = "") {
  const suffix = query ? `?${query}` : "";
  return json<import("@polity/engine/types.ts").Report>(`/api/worlds/${id}/report${suffix}`);
}

export function deleteWorld(id: string) {
  return json<{ ok: boolean }>(`/api/worlds/${id}`, { method: "DELETE" });
}

export function compareWorlds(ids: string[]) {
  return json<{
    comparison: import("@polity/engine/types.ts").Comparison;
    runs: { id: string; name: string; history: HistoryPoint[] }[];
  }>(`/api/compare?ids=${ids.map(encodeURIComponent).join(",")}`);
}
