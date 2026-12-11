import { hash01 } from "./stats.js";
import type { Agent, SimState } from "./types.js";

/** Four deterministic neighbors. No use of the simulation RNG, so old seeds stay on their old stream. */
export function attachNetworks(agents: Agent[]): void {
  const n = agents.length;
  if (n < 8) return;
  for (let i = 0; i < n; i++) {
    const agent = agents[i]!;
    const links: number[] = [];
    for (let k = 1; k <= 4; k++) {
      const slot = Math.floor(hash01(agent.id, k * 17) * n);
      const other = agents[slot === i ? (slot + 1) % n : slot];
      if (other && other.id !== agent.id && !links.includes(other.id)) links.push(other.id);
    }
    agent.links = links;
  }
}

/** Beliefs and unrest lean a little toward friends. Small on purpose. */
export function spreadBeliefs(state: SimState): void {
  if (!state.config.socialNetworks) return;
  const byId = new Map(state.agents.map((agent) => [agent.id, agent]));
  const nextLoyalty = new Map<number, number>();
  const nextLean = new Map<number, number>();
  for (const agent of state.agents) {
    if (!agent.alive || !agent.links?.length) continue;
    let loyalty = 0;
    let lean = 0;
    let count = 0;
    for (const id of agent.links) {
      const friend = byId.get(id);
      if (!friend?.alive) continue;
      loyalty += friend.loyalty;
      lean += friend.economicLean;
      count++;
    }
    if (!count) continue;
    nextLoyalty.set(agent.id, agent.loyalty * 0.96 + (loyalty / count) * 0.04);
    nextLean.set(agent.id, agent.economicLean * 0.98 + (lean / count) * 0.02);
    const fear = (100 - loyalty / count) / 100;
    if (fear > 0.55 && agent.region === 0) agent.loyalty -= fear * 0.4;
  }
  for (const agent of state.agents) {
    const loyalty = nextLoyalty.get(agent.id);
    const lean = nextLean.get(agent.id);
    if (loyalty != null) agent.loyalty = Math.max(2, Math.min(98, loyalty));
    if (lean != null) agent.economicLean = Math.max(-100, Math.min(100, lean));
  }
}
