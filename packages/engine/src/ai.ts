import { clamp } from "./stats.js";
import type { AiConfig, AiState, JobDef, SimState } from "./types.js";

export type { AiConfig, AiState };

export function defaultAi(): AiConfig {
  return {
    capability: 0,
    improvement: 0,
    adoption: 0,
    automation: 0.45,
    regulation: 0.3,
    safety: 0.4,
    corporateOwnership: 0,
    stateOwnership: 0,
    dividend: 0,
    aiTax: 0,
    oversight: 0.5,
  };
}

export function blankAi(config?: AiConfig): AiState {
  return {
    capability: config?.capability ?? 0,
    adoption: 0,
    trust: 62,
    displacement: 0,
    productivity: 1,
    breakthroughMonths: 0,
    incidentMonths: 0,
  };
}

export function aiConfig(state: SimState): AiConfig {
  return state.config.ai ?? defaultAi();
}

export function aiState(state: SimState): AiState {
  if (!state.ai) state.ai = blankAi(state.config.ai);
  return state.ai;
}

/** True when AI can change jobs, pay, or prices. A zero capability world stays on the old path. */
export function aiLive(state: SimState): boolean {
  const cfg = state.config.ai;
  const ai = state.ai;
  if (!cfg && !ai) return false;
  const capability = Math.max(cfg?.capability ?? 0, ai?.capability ?? 0);
  const improvement = cfg?.improvement ?? 0;
  return capability > 0.004 || improvement > 0 || (ai?.breakthroughMonths ?? 0) > 0 || (ai?.incidentMonths ?? 0) > 0;
}

/** Routine, low-skill work is easier to automate. Care, craft, and research are not. */
export function jobAutomation(job: JobDef): number {
  const routine = 1 - job.creativity * 0.72 - (job.education / 100) * 0.22;
  const hands = job.hazard > 0.45 ? 0.08 : 0;
  return clamp(routine + hands, 0.04, 0.96);
}

/** Tools help jobs that already take judgment, design, or technical skill. */
export function jobAugmentation(job: JobDef): number {
  const skilled = job.creativity * 0.55 + (job.education / 100) * 0.35;
  const technical = job.sector === "technology" || job.sector === "science" || job.sector === "professional" ? 0.18 : 0;
  return clamp(0.12 + skilled + technical, 0.08, 0.95);
}

export function slotFactor(state: SimState, job: JobDef): number {
  if (!aiLive(state)) return 1;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  const cut = ai.adoption * cfg.automation * jobAutomation(job) * (1 - cfg.regulation * 0.5);
  const scare = ai.incidentMonths > 0 ? 0.55 : 1;
  return clamp(1 - cut * scare, 0.32, 1);
}

export function productivityFactor(state: SimState, job: JobDef): number {
  if (!aiLive(state)) return 1;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  const tools = ai.adoption * ai.capability * (0.14 + (1 - cfg.automation) * jobAugmentation(job) * 0.32);
  const scare = ai.incidentMonths > 0 ? 0.07 : 0;
  return clamp(1 + tools - scare, 0.84, 1.6);
}

export function wageFactor(state: SimState, job: JobDef): number {
  if (!aiLive(state)) return 1;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  const tilt = ai.adoption * (jobAugmentation(job) * (1 - cfg.automation) * 0.22 - jobAutomation(job) * cfg.automation * 0.34);
  return clamp(1 + tilt, 0.58, 1.4);
}

/** Advance capability, adoption, trust, and displacement. No calls into the main random stream. */
export function stepAi(state: SimState): void {
  if (!aiLive(state)) return;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  const burst = ai.breakthroughMonths > 0 ? 2.3 : 1;
  ai.capability = clamp(ai.capability + cfg.improvement * burst * (1 - ai.capability) + (ai.breakthroughMonths > 0 ? 0.004 : 0), 0, 0.98);
  if (cfg.capability > ai.capability) ai.capability = cfg.capability;
  const spread = ai.capability * (0.3 + cfg.adoption * 0.7) * (1 - cfg.regulation * 0.38);
  const speed = 0.06 + cfg.adoption * 0.22;
  const scared = ai.incidentMonths > 0 ? 0.45 : 1;
  ai.adoption = clamp(ai.adoption + (spread * scared - ai.adoption) * speed, 0, 1);
  let trust = ai.trust;
  trust += cfg.safety * 0.55 + cfg.oversight * 0.25 + cfg.dividend * 0.45;
  trust -= cfg.automation * ai.adoption * 0.9;
  trust -= (cfg.corporateOwnership + cfg.stateOwnership > 1.15 ? 0.35 : 0);
  if (ai.incidentMonths > 0) trust -= 3.2;
  if (ai.breakthroughMonths > 0) trust += 0.35;
  if (state.government === "ai_technocracy" && cfg.oversight < 0.3) trust -= 1.4;
  ai.trust = clamp(trust, 0, 100);
  const retraining = state.policy?.education ?? cfg.oversight;
  ai.displacement = clamp(ai.adoption * cfg.automation * (1 - retraining * 0.5) * (1 - cfg.dividend * 0.55), 0, 1);
  ai.productivity = 1 + ai.adoption * ai.capability * (0.2 + (1 - cfg.automation) * 0.16);
  if (ai.breakthroughMonths > 0) {
    state.tech = clamp(state.tech + 0.002, 0.02, 0.985);
    ai.breakthroughMonths -= 1;
  }
  if (ai.incidentMonths > 0) ai.incidentMonths -= 1;
  if (ai.displacement > 0.2 && state.policy) {
    for (const agent of state.agents) {
      if (!agent.alive || agent.job !== "unemployed" || agent.education < 36) continue;
      agent.skill = clamp(agent.skill + 0.35 * state.policy.education * cfg.adoption, 0, 100);
    }
  }
}

export function aiDividend(state: SimState, medianWage: number): number {
  if (!aiLive(state) || !(medianWage > 0)) return 0;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  return cfg.dividend * Math.max(0, ai.productivity - 1) * medianWage * 0.85;
}

export function aiProfitTilt(state: SimState): number {
  if (!aiLive(state)) return 1;
  const cfg = aiConfig(state);
  const ai = aiState(state);
  const owners = clamp(cfg.corporateOwnership - cfg.stateOwnership, -1, 1);
  return clamp(1 + ai.adoption * owners * 0.45 + (ai.productivity - 1) * 0.25, 0.7, 1.45);
}

export function aiTaxExtra(state: SimState): number {
  if (!aiLive(state)) return 0;
  return aiConfig(state).aiTax * aiState(state).adoption;
}

/** Market tilt from AI earnings and from a scare. Zeros leave asset returns unchanged. */
export function aiMarketTilt(state: SimState): { aiBoost: number; aiScare: number } {
  if (!state.ai || !aiLive(state)) return { aiBoost: 0, aiScare: 0 };
  const cfg = aiConfig(state);
  const ai = state.ai;
  const boost = ai.adoption * ai.capability * (1 - cfg.regulation * 0.25) * (ai.incidentMonths > 0 ? 0.35 : 1);
  const scare = ai.incidentMonths > 0 ? clamp(0.45 + (1 - ai.trust / 100) * 0.5, 0, 1) : 0;
  return { aiBoost: boost, aiScare: scare };
}
