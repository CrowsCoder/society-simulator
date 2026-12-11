import { ENNEAGRAM_NAMES, JOB_BY_ID, MBTI_BLURB, REGION_NAMES } from "./catalog.js";
import type { Agent } from "./types.js";
import { years } from "./stats.js";

export function ageYears(agent: Agent): number {
  return Math.floor(years(agent.ageMonths));
}

export function jobTitle(job: string): string {
  if (job === "child") return "Child";
  if (job === "student") return "Student";
  if (job === "unemployed") return "Unemployed";
  if (job === "retired") return "Retired";
  if (job === "prisoner") return "Imprisoned";
  if (job === "dead") return "Dead";
  return JOB_BY_ID[job]?.title ?? "Between jobs";
}

export function classLabel(quintile: number): string {
  return ["Poorest fifth", "Lower middle", "Middle", "Upper middle", "Richest fifth"][quintile] ?? "Unclassed";
}

/** Short dossier lines derived from traits, work, and beliefs. */
export function describeCitizen(agent: Agent): string[] {
  const mbti = MBTI_BLURB[agent.mbti] ?? "hard to read";
  const ennea = ENNEAGRAM_NAMES[agent.enneagram] ?? "untyped";
  const lines = [
    `${agent.name.split(" ")[0]} is ${mbti}. On the five-factor read: openness ${Math.round(agent.o)}, conscientiousness ${Math.round(agent.c)}, extraversion ${Math.round(agent.e)}, agreeableness ${Math.round(agent.a)}, neuroticism ${Math.round(agent.n)}. Enneagram ${agent.enneagram}, the ${ennea}.`,
    workLine(agent),
    beliefLine(agent),
    needLine(agent),
  ];
  return lines;
}

function workLine(agent: Agent): string {
  const title = jobTitle(agent.job);
  const where = REGION_NAMES[agent.region];
  if (agent.emigrated) return `${agent.name.split(" ")[0]} left the society.`;
  if (!agent.alive) return `${agent.name.split(" ")[0]} died at ${ageYears(agent)}, last working as a ${title.toLowerCase()}.`;
  if (agent.prisonMonths > 0) {
    return `Currently imprisoned in the ${where.toLowerCase()} for ${agent.prisonMonths} more months. Recorded offenses: ${agent.crimesCommitted}.`;
  }
  const wealth = Math.round(agent.wealth).toLocaleString("en-US");
  return `${title} in the ${where}, age ${ageYears(agent)}. Monthly earnings near ${Math.round(agent.income).toLocaleString("en-US")} marks, wealth about ${wealth}.`;
}

function beliefLine(agent: Agent): string {
  const econ = agent.economicLean < -25 ? "redistribution" : agent.economicLean > 25 ? "markets and property" : "a mixed economy";
  const soc = agent.socialLean > 30 ? "tradition" : agent.socialLean < -30 ? "a looser social order" : "the social middle";
  return `Politically drawn to ${econ} and to ${soc}. Religiosity ${Math.round(agent.religiosity)}, regime loyalty ${Math.round(agent.loyalty)}.`;
}

function needLine(agent: Agent): string {
  const parts = [
    ["bodily security", agent.phys],
    ["safety", agent.safety],
    ["belonging", agent.belonging],
    ["esteem", agent.esteem],
    ["a sense of purpose", agent.actualization],
  ].sort((a, b) => Number(a[1]) - Number(b[1]));
  const low = parts[0]?.[0];
  const high = parts[parts.length - 1]?.[0];
  return `Happiness sits at ${Math.round(agent.happiness)}. The strongest need right now is ${high}; the thinnest is ${low}.`;
}
