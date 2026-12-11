import { defaultAi } from "./ai.js";
import { ENNEAGRAM_NAMES, JOB_BY_ID, MBTI_TYPES, governmentById } from "./catalog.js";
import { ASSETS, scoreBacktest } from "./markets.js";
import { ageYears, classLabel, jobTitle } from "./people.js";
import { buildSections } from "./report-sections.js";
import type { HistoryPoint, Report, ReportGroup, SimEvent, SimState } from "./types.js";

function num(value: number, digits = 0): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function signed(value: number, digits = 0): string {
  const body = num(Math.abs(value), digits);
  if (value > 0.05) return `up ${body}`;
  if (value < -0.05) return `down ${body}`;
  return "flat";
}

export function downsample<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items.slice();
  const out: T[] = [];
  const step = (items.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(items[Math.round(i * step)]!);
  return out;
}

function avg(history: HistoryPoint[], pick: (point: HistoryPoint) => number): number {
  if (!history.length) return 0;
  let sum = 0;
  for (const point of history) sum += pick(point);
  return sum / history.length;
}

interface Ranked {
  key: string;
  label: string;
  kind: ReportGroup["kind"];
  happiness: number;
  income: number;
  wealth: number;
  people: number;
}

function ranks(
  map: Record<string, { ticks: number; happiness: number; income: number; wealth: number }>,
  kind: ReportGroup["kind"],
  labelOf: (key: string) => string,
  months: number,
  minPeople: number,
): Ranked[] {
  const rows: Ranked[] = [];
  for (const [key, value] of Object.entries(map)) {
    if (value.ticks <= 0) continue;
    const people = value.ticks / Math.max(1, months);
    if (people < minPeople) continue;
    rows.push({
      key,
      kind,
      label: labelOf(key),
      happiness: value.happiness / value.ticks,
      income: value.income / value.ticks,
      wealth: value.wealth / value.ticks,
      people,
    });
  }
  return rows;
}

function toGroup(row: Ranked): ReportGroup {
  return {
    kind: row.kind,
    key: row.key,
    label: row.label,
    happiness: row.happiness,
    income: row.income,
    wealth: row.wealth,
    people: row.people,
  };
}

export function buildReport(
  state: SimState,
  history: HistoryPoint[],
  events: SimEvent[],
  options?: { fromTick?: number; toTick?: number; monteCarlo?: Report["monteCarlo"] },
): Report {
  let series = history.length ? history : [state.macro];
  if (options?.fromTick != null || options?.toTick != null) {
    const from = options.fromTick ?? Number.NEGATIVE_INFINITY;
    const to = options.toTick ?? Number.POSITIVE_INFINITY;
    const sliced = series.filter((point) => point.tick >= from && point.tick <= to);
    if (sliced.length >= 1) series = sliced;
  }
  const start = series[0] ?? state.initial;
  const end = series[series.length - 1] ?? state.macro;
  const months = Math.max(1, series.length - 1);
  const yearsElapsed = months / 12;
  const interim = state.status !== "completed";
  const govStart = governmentById(start.government);
  const govEnd = governmentById(end.government);
  const changed = state.governmentHistory.length > 0 || start.government !== end.government;
  const averages = {
    happiness: avg(series, (p) => p.happiness),
    unemployment: avg(series, (p) => p.unemployment),
    gini: avg(series, (p) => p.gini),
    inflation: avg(series, (p) => p.inflationAnnual),
    crime: avg(series, (p) => p.crimeRate),
    stability: avg(series, (p) => p.stability),
    growth: yearsElapsed > 0.2 ? (Math.pow(Math.max(0.01, end.gdpIndex) / Math.max(0.01, start.gdpIndex), 1 / yearsElapsed) - 1) * 100 : 0,
  };

  const jobRows = ranks(state.accumulators.byJob, "job", (key) => jobTitle(key), months, Math.max(2, state.config.population * 0.004)).filter(
    (row) => row.key !== "child" && row.key !== "dead",
  );
  const byWealth = jobRows.slice().sort((a, b) => b.wealth - a.wealth);
  const byHappyJobs = jobRows.slice().sort((a, b) => b.happiness - a.happiness);
  const mbtiRows = ranks(state.accumulators.byMbti, "mbti", (key) => key, months, 1).sort((a, b) => b.happiness - a.happiness);
  const enneaRows = ranks(
    state.accumulators.byEnneagram,
    "enneagram",
    (key) => `${key} ${ENNEAGRAM_NAMES[Number(key)] ?? ""}`.trim(),
    months,
    1,
  ).sort((a, b) => b.happiness - a.happiness);
  const classRows = ranks(
    state.accumulators.byOriginClass,
    "class",
    (key) => classLabel(Number(key)),
    months,
    1,
  ).sort((a, b) => Number(a.key) - Number(b.key));

  const winners = [...byWealth.slice(0, 3), ...mbtiRows.slice(0, 2)].map(toGroup);
  const losers = [...byWealth.slice(-3).reverse(), ...mbtiRows.slice(-2).reverse()].map(toGroup);
  const verdict = judge(start, end, changed);
  const summary = writeSummary(state, start, end, averages, yearsElapsed, govStart.name, govEnd.name, changed, interim);
  const causes = explain(state, start, end, averages, events);
  const highlights = [
    `Population ${num(start.population)} → ${num(end.population)} (${signed(end.population - start.population)}).`,
    `Real income index ${num(start.gdpIndex)} → ${num(end.gdpIndex)}, about ${num(averages.growth, 1)}% a year.`,
    `Adult wealth Gini ${start.gini.toFixed(2)} → ${end.gini.toFixed(2)}. Mean over the run ${averages.gini.toFixed(2)}.`,
    `Happiness averaged ${num(averages.happiness)} and ended at ${num(end.happiness)}. Life expectancy ended near ${num(end.lifeExpectancy)} years.`,
    `Unemployment averaged ${num(averages.unemployment * 100, 1)}%. Crime averaged ${num(averages.crime, 1)} per 1,000 people a year.`,
    changed
      ? `The regime changed ${state.governmentHistory.length || 1} time(s), ending as a ${govEnd.name.toLowerCase()}.`
      : `${govEnd.name} lasted the whole run. Stability ended at ${num(end.stability)}.`,
  ];

  const result: Report = {
    title: interim ? `Interim report — ${state.config.name}` : `Report — ${state.config.name}`,
    society: state.config.name,
    interim,
    yearsElapsed,
    summary,
    verdict,
    highlights,
    causes,
    winners,
    losers,
    classes: classRows.map(toGroup),
    personalities: mbtiRows.map(toGroup),
    enneagrams: enneaRows.map(toGroup),
    notableEvents: events.filter((event) => event.severity !== "info").slice(-24),
    notableCitizens: notables(state),
    governmentPath: changed
      ? `${govStart.name} → ${state.governmentHistory.map((item) => governmentById(item.to).name).join(" → ")}`
      : govEnd.name,
    start,
    end,
    averages,
    series: downsample(series, 360),
    totals: { ...state.totals },
    markets: ASSETS.map((asset) => {
      const open = start[asset.id] || 0;
      const close = end[asset.id] || 0;
      return { label: asset.label, start: open, end: close, change: open > 0 ? close / open - 1 : 0 };
    }),
    realism: state.config.mode === "backtest" ? scoreBacktest(state, series) : null,
    ai: aiBrief(state),
    sections: [],
    monteCarlo: options?.monteCarlo ?? null,
    window: {
      from: start.year === 0 ? "Founding" : `Year ${start.year}, month ${start.month}`,
      to: end.year === 0 ? "Founding" : `Year ${end.year}, month ${end.month}`,
      months: Math.max(0, series.length - 1),
    },
  };
  result.sections = buildSections(state, series, events, causes, result.realism ? result.realism.notes.join(" ") : null, result.monteCarlo);
  return result;
}

function aiBrief(state: SimState): Report["ai"] {
  const cfg = state.config.ai ?? defaultAi();
  const ai = state.ai;
  const capability = ai?.capability ?? 0;
  const adoption = ai?.adoption ?? 0;
  const idle = capability < 0.02 && adoption < 0.02;
  const government = state.government === "ai_technocracy"
    ? `This was an AI technocracy. Human oversight sat at ${Math.round(cfg.oversight * 100)}.`
    : "The government stayed human.";
  const note = idle
    ? "AI was not in use, so jobs, pay, and prices followed the model without it."
    : `${government} Capability ${capability.toFixed(2)}, adoption ${Math.round(adoption * 100)}%, trust ${(ai?.trust ?? 0).toFixed(0)}. About ${Math.round((ai?.displacement ?? 0) * 100)}% of automatable work was displaced. Productivity index ${(ai?.productivity ?? 1).toFixed(2)}. Automation ${Math.round(cfg.automation * 100)}, dividend ${Math.round(cfg.dividend * 100)}, AI tax ${Math.round(cfg.aiTax * 100)}%.`;
  return {
    capability,
    adoption,
    trust: ai?.trust ?? 62,
    displacement: ai?.displacement ?? 0,
    productivity: ai?.productivity ?? 1,
    oversight: cfg.oversight,
    note,
  };
}

function judge(start: HistoryPoint, end: HistoryPoint, changed: boolean): string {
  if (end.population < start.population * 0.55 || end.stability < 18) return "The society came apart.";
  if (end.happiness >= 62 && end.gdpIndex >= 110 && end.stability >= 55 && end.debtToGdp < 1.2) return "This was a thriving run.";
  if (end.stability < 38 || end.happiness < 42 || end.debtToGdp > 1.6 || (changed && end.stability < 48)) return "The run ended in crisis.";
  if (end.gdpIndex < 92 || end.unemployment > 0.14 || end.gini > start.gini + 0.08) return "The society held, but it was strained.";
  return "The society stayed intact.";
}

function writeSummary(
  state: SimState,
  start: HistoryPoint,
  end: HistoryPoint,
  averages: Report["averages"],
  years: number,
  govStart: string,
  govEnd: string,
  changed: boolean,
  interim: boolean,
): string {
  const cfg = state.config;
  const horizon = years < 0.2 ? "a few months" : `${years.toFixed(years < 3 ? 1 : 0)} years`;
  const open = interim ? "This is an interim report. The society is still in motion." : "This is the closing report.";
  const regime = changed
    ? `It was founded as a ${govStart.toLowerCase()} and is now a ${govEnd.toLowerCase()}.`
    : `It remained a ${govEnd.toLowerCase()} for the whole period.`;
  const income =
    end.gdpIndex >= start.gdpIndex + 8
      ? `Real income per person rose (index ${num(start.gdpIndex)} to ${num(end.gdpIndex)}).`
      : end.gdpIndex <= start.gdpIndex - 8
        ? `Real income per person fell (index ${num(start.gdpIndex)} to ${num(end.gdpIndex)}).`
        : `Real income per person barely moved (index ${num(end.gdpIndex)}).`;
  const gap =
    end.gini < start.gini - 0.03
      ? `Inequality eased, from a Gini of ${start.gini.toFixed(2)} to ${end.gini.toFixed(2)}.`
      : end.gini > start.gini + 0.03
        ? `Inequality widened, from a Gini of ${start.gini.toFixed(2)} to ${end.gini.toFixed(2)}.`
        : `The wealth gap held near a Gini of ${end.gini.toFixed(2)}.`;
  const health = `Life expectancy ended near ${num(end.lifeExpectancy)} years. Mean happiness was ${num(averages.happiness)}, unemployment ${num(averages.unemployment * 100, 1)}%, and political stability ${num(averages.stability)}.`;
  const money =
    end.debtToGdp > 1
      ? `Public debt closed at ${num(end.debtToGdp * 100)}% of annual output.`
      : end.debtToGdp < 0
        ? "The treasury ended with net assets rather than debt."
        : `Public debt closed at ${num(Math.max(0, end.debtToGdp) * 100)}% of annual output.`;
  const rules = `The chosen frame was a ${cfg.economy} economy, ${cfg.taxation.incomeModel} income tax at a headline rate of ${num(cfg.taxation.incomeRate * 100)}%, welfare ${num(cfg.policies.welfare * 100)} and healthcare ${num(cfg.policies.healthcare * 100)}.`;
  return `${open} ${cfg.name} has been alive for ${horizon}, from a founding population of ${num(start.population)} to ${num(end.population)}. ${regime} ${income} ${gap} ${health} ${money} ${rules}`;
}

function explain(state: SimState, start: HistoryPoint, end: HistoryPoint, averages: Report["averages"], events: SimEvent[]): Report["causes"] {
  const cfg = state.config;
  const gov = governmentById(state.government);
  const causes: Report["causes"] = [];
  causes.push({
    setting: gov.name,
    effect: `${gov.blurb} Effective speech settled near ${num(state.policy.speechFreedom * 100)}% and property near ${num(state.policy.propertyRights * 100)}%, after institutional caps.`,
  });
  if (cfg.taxation.incomeModel === "progressive" && end.gini <= start.gini + 0.01) {
    causes.push({
      setting: "Progressive income tax",
      effect: "Higher brackets took more from high earners. That, plus any transfers, is why the Gini did not run away.",
    });
  } else if (cfg.taxation.incomeModel === "regressive" && end.gini >= start.gini - 0.01) {
    causes.push({
      setting: "Regressive income tax",
      effect: "The rate fell as income rose, so the burden sat on ordinary wages and the wealth gap had room to widen.",
    });
  } else if (cfg.taxation.incomeModel === "flat") {
    causes.push({
      setting: "Flat income tax",
      effect: `Everyone faced the same headline rate near ${num(cfg.taxation.incomeRate * 100)}%. Inequality then depended on capital income, welfare, and job mix rather than the bracket table.`,
    });
  }
  if (cfg.taxation.ubiShare >= 0.08 || cfg.policies.welfare >= 0.65) {
    causes.push({
      setting: "Transfers",
      effect: `UBI at ${num(cfg.taxation.ubiShare * 100)}% of the median wage and welfare at ${num(cfg.policies.welfare * 100)} supported the bottom of the distribution and the treasury. Debt ended at ${num(end.debtToGdp * 100)}% of output.`,
    });
  }
  if (cfg.taxation.landRate >= 0.015) {
    causes.push({
      setting: "Land-value tax",
      effect: "Housing wealth was taxed without a direct penalty on work hours. That leans against rents rather than against skill.",
    });
  }
  if (events.some((event) => event.type === "pandemic")) {
    causes.push({
      setting: "Pandemic and healthcare",
      effect:
        cfg.policies.healthcare >= 0.6
          ? "A fever year arrived. Public health was strong enough to cut the death rate relative to a neglected system, at a visible budget cost."
          : "A fever year arrived while public health was thin. Mortality and fear did more of the work than the clinics.",
    });
  }
  causes.push({
    setting: "Policing and crime",
    effect: `Policing at ${num(cfg.policies.policing * 100)} and corruption at ${num(state.policy.corruption * 100)} left the average crime rate at ${num(averages.crime, 1)} offenses per 1,000 people a year. ${state.totals.arrests.toLocaleString("en-US")} arrests were recorded.`,
  });
  causes.push({
    setting: `${cfg.economy} economy`,
    effect:
      cfg.economy === "planned" || gov.id === "communism"
        ? "Planning compressed wages and kept more people on a payroll, including make-work. Shortages and slower technical change are the other side of that."
        : cfg.economy === "free"
          ? "Markets moved labor toward expensive sectors and let owners keep more of the surplus. Unemployment was the slack that planning would have hidden."
          : "The mixed economy kept a public payroll beside private firms. Prices moved, but not as freely as in a pure market.",
  });
  if (cfg.policies.minimumWage >= 0.5 && cfg.economy !== "planned") {
    causes.push({
      setting: "Minimum wage",
      effect: `The wage floor was ${num(cfg.policies.minimumWage * 100)}% of the anchor wage. Low-productivity private jobs became scarcer, which shows up in unemployment more than in the Gini.`,
    });
  }
  if (cfg.policies.education >= 0.6) {
    causes.push({
      setting: "Education",
      effect: `Schooling at ${num(cfg.policies.education * 100)} fed the skill pipeline. Technology moved from ${start.technology.toFixed(2)} to ${end.technology.toFixed(2)}.`,
    });
  }
  if (events.some((event) => event.type === "revolution")) {
    causes.push({
      setting: "Regime change",
      effect: "Loyalty, protest, and a shock lined up long enough for the constitution to be replaced. The new order resets drift and can expropriate if it arrives from the left.",
    });
  } else if (!cfg.allowRegimeChange) {
    causes.push({
      setting: "Locked institutions",
      effect: "Regime change was switched off, so unrest could hurt output and stability without replacing the government. That keeps comparisons cleaner.",
    });
  }
  if (events.some((event) => event.type === "default")) {
    causes.push({
      setting: "Sovereign default",
      effect: "Deficits outran the tax base. The default cut the debt, marked down private wealth, and knocked legitimacy.",
    });
  }
  if (cfg.policies.speechFreedom < 0.3 || gov.speechCap < 0.3) {
    causes.push({
      setting: "Speech and media",
      effect: "A narrow press props up measured loyalty among the less educated and stores up sharper breaks when the numbers turn.",
    });
  }
  const bottom = state.accumulators.byOriginClass["0"];
  const top = state.accumulators.byOriginClass["4"];
  if (bottom && top && bottom.ticks && top.ticks) {
    const b = bottom.wealth / bottom.ticks;
    const t = top.wealth / top.ticks;
    causes.push({
      setting: "Class",
      effect: `People who started in the richest fifth held about ${num(t)} marks on average across the run, against ${num(b)} for those who started in the poorest fifth. Upward steps from one's starting class covered ${num(end.mobility * 100)}% of adults by the end.`,
    });
  }
  return causes;
}

function notables(state: SimState): Report["notableCitizens"] {
  const alive = state.agents.filter((agent) => agent.alive);
  if (!alive.length) return [];
  const richest = alive.slice().sort((a, b) => b.wealth - a.wealth)[0]!;
  const oldest = alive.slice().sort((a, b) => b.ageMonths - a.ageMonths)[0]!;
  const happiest = alive.slice().sort((a, b) => b.happiness - a.happiness)[0]!;
  const offender = alive.slice().sort((a, b) => b.crimesCommitted - a.crimesCommitted || b.timesJailed - a.timesJailed)[0]!;
  const leader = state.leaderId != null ? state.agents.find((agent) => agent.id === state.leaderId) : undefined;
  const rows: Report["notableCitizens"] = [
    {
      id: richest.id,
      name: richest.name,
      role: "Richest living citizen",
      detail: `${jobTitle(richest.job)} in the ${["capital", "heartland", "frontier"][richest.region]}. Wealth ${num(richest.wealth)} marks. ${richest.mbti}, enneagram ${richest.enneagram}.`,
    },
    {
      id: oldest.id,
      name: oldest.name,
      role: "Oldest living citizen",
      detail: `${ageYears(oldest)} years old, health ${num(oldest.health)}, ${jobTitle(oldest.job).toLowerCase()}.`,
    },
    {
      id: happiest.id,
      name: happiest.name,
      role: "Happiest living citizen",
      detail: `Happiness ${num(happiest.happiness)}. ${jobTitle(happiest.job)}. Needs are strongest around ${happiest.actualization > happiest.phys ? "purpose" : "material security"}.`,
    },
  ];
  if (offender.crimesCommitted > 0) {
    rows.push({
      id: offender.id,
      name: offender.name,
      role: "Most recorded offenses",
      detail: `${offender.crimesCommitted} offenses, jailed ${offender.timesJailed} time(s). Propensity was ${(offender.criminality * 100).toFixed(0)} on a 100-point scale.`,
    });
  }
  if (leader && leader.alive) {
    rows.push({
      id: leader.id,
      name: leader.name,
      role: state.leaderTitle || "Head of government",
      detail: `${jobTitle(leader.job)}. Loyalty ${num(leader.loyalty)}. ${leader.mbti}.`,
    });
  }
  return rows;
}

function formatMetric(value: number, unit: Report["sections"][number]["metrics"][number]["unit"]): string {
  if (unit === "percent" || unit === "rate") return `${(value * 100).toFixed(1)}%`;
  if (unit === "points") return value.toFixed(2);
  if (Math.abs(value) >= 100) return value.toFixed(0);
  return value.toFixed(2);
}

export function reportToMarkdown(report: Report): string {
  const lines: string[] = [];
  lines.push(`# ${report.title}`);
  lines.push("");
  lines.push(`**${report.verdict}**`);
  lines.push("");
  lines.push(report.summary);
  lines.push("");
  lines.push(`Window: ${report.window.from} to ${report.window.to} (${report.window.months} months). Seed ${report.society}.`);
  lines.push("");
  for (const section of report.sections) {
    lines.push(`## ${section.title}`);
    lines.push("");
    lines.push(section.narrative);
    lines.push("");
    for (const row of section.metrics) {
      lines.push(`- ${row.label}: ${formatMetric(row.start, row.unit)} → ${formatMetric(row.end, row.unit)}`);
    }
    if (section.metrics.length) lines.push("");
  }
  lines.push(`Government path: ${report.governmentPath}.`);
  lines.push("");
  lines.push("## Highlights");
  for (const item of report.highlights) lines.push(`- ${item}`);
  lines.push("");
  lines.push("## What the settings did");
  for (const cause of report.causes) {
    lines.push(`- **${cause.setting}.** ${cause.effect}`);
  }
  lines.push("");
  lines.push("## Winners");
  for (const row of report.winners) {
    lines.push(`- ${row.label} (${row.kind}): happiness ${row.happiness.toFixed(0)}, income ${row.income.toFixed(0)} marks, wealth ${row.wealth.toFixed(0)} marks.`);
  }
  lines.push("");
  lines.push("## Losers");
  for (const row of report.losers) {
    lines.push(`- ${row.label} (${row.kind}): happiness ${row.happiness.toFixed(0)}, income ${row.income.toFixed(0)} marks, wealth ${row.wealth.toFixed(0)} marks.`);
  }
  lines.push("");
  lines.push("## By starting class");
  for (const row of report.classes) {
    lines.push(`- ${row.label}: happiness ${row.happiness.toFixed(0)}, wealth ${row.wealth.toFixed(0)} marks, about ${row.people.toFixed(0)} people.`);
  }
  lines.push("");
  lines.push("## Personality");
  const mbti = report.personalities.slice().sort((a, b) => b.happiness - a.happiness);
  for (const row of mbti) {
    if (!MBTI_TYPES.includes(row.key as (typeof MBTI_TYPES)[number]) && !row.label) continue;
    lines.push(`- ${row.label}: happiness ${row.happiness.toFixed(0)}, wealth ${row.wealth.toFixed(0)}.`);
  }
  lines.push("");
  lines.push("## Notable citizens");
  for (const citizen of report.notableCitizens) lines.push(`- **${citizen.name}** — ${citizen.role}. ${citizen.detail}`);
  lines.push("");
  lines.push("## Notable events");
  for (const event of report.notableEvents) {
    lines.push(`- Year ${event.year}${event.month ? `, month ${event.month}` : ""}: ${event.title}. ${event.detail}`);
  }
  lines.push("");
  lines.push("## End of period");
  lines.push(`- Population: ${num(report.end.population)}`);
  lines.push(`- Income index: ${num(report.end.gdpIndex)}`);
  lines.push(`- Gini: ${report.end.gini.toFixed(2)}`);
  lines.push(`- Unemployment: ${num(report.end.unemployment * 100, 1)}%`);
  lines.push(`- Happiness: ${num(report.end.happiness)}`);
  lines.push(`- Life expectancy: ${num(report.end.lifeExpectancy)}`);
  lines.push(`- Crime per 1,000: ${num(report.end.crimeRate, 1)}`);
  lines.push(`- Debt / GDP: ${num(report.end.debtToGdp * 100)}%`);
  lines.push(`- Stability: ${num(report.end.stability)}`);
  lines.push("");
  lines.push("## AI");
  lines.push(report.ai.note);
  lines.push("");
  lines.push("## Markets");
  for (const market of report.markets) {
    lines.push(`- ${market.label}: ${market.start.toFixed(1)} → ${market.end.toFixed(1)} (${(market.change * 100).toFixed(1)}%).`);
  }
  if (report.realism) {
    lines.push("");
    lines.push("## Backtest");
    for (const note of report.realism.notes) lines.push(`- ${note}`);
  }
  lines.push("");
  lines.push("_Polity is a stylized causal model, not a forecast. The same seed and settings reproduce the same history. Asset paths are driven by the simulated macro state and a seeded noise term. They are not a trading system._");
  lines.push("");
  return lines.join("\n");
}

void JOB_BY_ID;
