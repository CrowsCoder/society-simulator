import { aiState } from "./ai.js";
import { emit } from "./sim-helpers.js";
import { clamp } from "./stats.js";
import type { PolicyConfig, ShockKind, SimState, TaxConfig } from "./types.js";

export type Circumstance = ShockKind | "crash" | "breakthrough" | "drought" | "ai_breakthrough" | "ai_incident";

/** Drop a shock into a running world without touching the main random stream. */
export function injectShock(state: SimState, circumstance: Circumstance, severity = 0.7): void {
  if (circumstance === "ai_breakthrough" || circumstance === "ai_incident") {
    const ai = aiState(state);
    const scare = circumstance === "ai_incident";
    if (scare) {
      ai.incidentMonths = Math.max(ai.incidentMonths, 8);
      ai.trust = clamp(ai.trust - 18, 0, 100);
    } else {
      ai.breakthroughMonths = Math.max(ai.breakthroughMonths, 8);
      ai.capability = clamp(ai.capability + 0.05, 0, 0.98);
      if (state.config.ai) state.config.ai.capability = Math.max(state.config.ai.capability, ai.capability);
    }
    const kind: ShockKind = scare ? "recession" : "boom";
    if (!state.shocks.some((shock) => shock.kind === kind)) {
      state.shocks.push({ kind, monthsLeft: 6, severity: clamp(severity, 0.2, 1) });
    }
    if (state.finance && scare) state.finance.crashMonths = Math.max(state.finance.crashMonths, 3);
    emit(state, [], {
      severity: "critical",
      type: circumstance,
      title: scare ? "An AI incident" : "An AI breakthrough",
      detail: scare
        ? "A model failed in public. Trust drops, gold is bid, and the growth stocks give some of it back."
        : "Capability jumped. The next months adopt faster, and the parts of the economy that use the tools get a lift.",
    });
    state.markers = state.markers ?? [];
  state.markers.push({ tick: state.tick, label: scare ? "AI incident" : "AI breakthrough" });
    return;
  }
  if (!state.finance) return;
  let kind: ShockKind = circumstance === "crash" || circumstance === "breakthrough" || circumstance === "drought" ? "recession" : circumstance;
  if (circumstance === "drought" || circumstance === "crash") kind = circumstance === "drought" ? "disaster" : "recession";
  if (circumstance === "breakthrough") {
    kind = "boom";
    state.tech = clamp(state.tech + 0.02, 0.02, 0.985);
  }
  if (circumstance === "crash") state.finance.crashMonths = Math.max(state.finance.crashMonths, 6);
  if (!state.shocks.some((shock) => shock.kind === kind)) {
    const months = kind === "disaster" ? 2 : 8;
    state.shocks.push({ kind, monthsLeft: months, severity: clamp(severity, 0.2, 1) });
    if (kind === "disaster") {
      state.housingStock *= 1 - 0.06 * severity;
      state.publicCapital *= 1 - 0.04 * severity;
    }
  }
  const titles: Record<Circumstance, string> = {
    pandemic: "A pandemic is declared",
    disaster: "A disaster is reported",
    drought: "A drought sets in",
    war: "The society enters a war",
    boom: "A boom is called",
    recession: "A recession is called",
    crash: "Markets are breaking",
    breakthrough: "A technology breakthrough",
    ai_breakthrough: "An AI breakthrough",
    ai_incident: "An AI incident",
  };
  emit(state, [], {
    severity: circumstance === "crash" || circumstance === "war" || circumstance === "pandemic" ? "critical" : "notable",
    type: kind,
    title: titles[circumstance],
    detail: "Triggered from the console while the society was already running. The next months use this shock.",
  });
  state.markers.push({ tick: state.tick, label: titles[circumstance] });
}

export function applyAiSettings(state: SimState, patch: Partial<SimState["config"]["ai"]>): void {
  if (!state.config.ai) state.config.ai = { capability: 0, improvement: 0, adoption: 0, automation: 0.45, regulation: 0.3, safety: 0.4, corporateOwnership: 0, stateOwnership: 0, dividend: 0, aiTax: 0, oversight: 0.5 };
  Object.assign(state.config.ai, patch);
  const ai = aiState(state);
  if (patch.capability != null) ai.capability = clamp(patch.capability, 0, 0.98);
  emit(state, [], {
    severity: "notable",
    type: "policy",
    title: "AI settings changed",
    detail: "Capability, adoption, automation, or the rules around them were changed from the console. The next month uses the new settings.",
  });
  state.markers = state.markers ?? [];
  state.markers.push({ tick: state.tick, label: "AI settings" });
}

export function applyLivePolicy(
  state: SimState,
  patch: { policies?: Partial<PolicyConfig>; taxation?: Partial<TaxConfig> },
  lagMonths = 6,
): void {
  if (patch.policies) Object.assign(state.config.policies, patch.policies);
  if (patch.taxation) Object.assign(state.config.taxation, patch.taxation);
  state.policyLag = Math.max(1, Math.round(lagMonths));
  emit(state, [], {
    severity: "notable",
    type: "policy",
    title: "Policy is changing",
    detail: `The new settings take about ${state.policyLag} months to show up in pay, transfers, and policing. The months before the change stay on the chart.`,
  });
  state.markers.push({ tick: state.tick, label: "Policy change" });
}
