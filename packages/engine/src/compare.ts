import { governmentById } from "./catalog.js";
import type { Comparison, HistoryPoint, Report, SimConfig } from "./types.js";

export interface CompareInput {
  name: string;
  config: SimConfig;
  history: HistoryPoint[];
  report: Report;
}

function endOf(run: CompareInput): HistoryPoint {
  return run.history[run.history.length - 1] ?? run.report.end;
}

function fmt(config: SimConfig, field: string): string {
  switch (field) {
    case "Government":
      return governmentById(config.government).name;
    case "Economy":
      return config.economy;
    case "Income tax":
      return `${config.taxation.incomeModel} ${Math.round(config.taxation.incomeRate * 100)}%`;
    case "Wealth tax":
      return `${(config.taxation.wealthRate * 100).toFixed(1)}%`;
    case "Consumption tax":
      return `${Math.round(config.taxation.consumptionRate * 100)}%`;
    case "Land tax":
      return `${(config.taxation.landRate * 100).toFixed(1)}%`;
    case "Corporate tax":
      return `${Math.round(config.taxation.corporateRate * 100)}%`;
    case "UBI":
      return `${Math.round(config.taxation.ubiShare * 100)}% of median wage`;
    case "Welfare":
      return `${Math.round(config.policies.welfare * 100)}`;
    case "Healthcare":
      return `${Math.round(config.policies.healthcare * 100)}`;
    case "Education":
      return `${Math.round(config.policies.education * 100)}`;
    case "Policing":
      return `${Math.round(config.policies.policing * 100)}`;
    case "Speech":
      return `${Math.round(config.policies.speechFreedom * 100)}`;
    case "Property":
      return `${Math.round(config.policies.propertyRights * 100)}`;
    case "Corruption":
      return `${Math.round(config.policies.corruption * 100)}`;
    case "Minimum wage":
      return `${Math.round(config.policies.minimumWage * 100)}`;
    case "Immigration":
      return `${Math.round(config.policies.immigration * 100)}`;
    case "Inequality at founding":
      return config.inequality.toFixed(2);
    case "Technology":
      return config.technology.toFixed(2);
    case "Population":
      return String(config.population);
    case "Seed":
      return String(config.seed);
    case "Horizon":
      return config.openEnded ? "open-ended" : `${config.years} years`;
    default:
      return "";
  }
}

export function compareRuns(runs: CompareInput[]): Comparison {
  const names = runs.map((run) => run.name);
  const fields = [
    "Government",
    "Economy",
    "Income tax",
    "Wealth tax",
    "Consumption tax",
    "Land tax",
    "Corporate tax",
    "UBI",
    "Welfare",
    "Healthcare",
    "Education",
    "Policing",
    "Speech",
    "Property",
    "Corruption",
    "Minimum wage",
    "Immigration",
    "Inequality at founding",
    "Technology",
    "Population",
    "Seed",
    "Horizon",
  ];
  const settingDiffs = fields
    .map((field) => ({ field, values: runs.map((run) => fmt(run.config, field)) }))
    .filter((row) => new Set(row.values).size > 1);

  const specs: { metric: string; hint: string; pick: (p: HistoryPoint) => number; higherIsBetter: boolean; format: Comparison["metrics"][number]["format"] }[] = [
    { metric: "Income index", hint: "Real output per person, 100 at each society's own founding.", pick: (p) => p.gdpIndex, higherIsBetter: true, format: "index" },
    { metric: "Gini", hint: "Adult wealth. Lower is more equal.", pick: (p) => p.gini, higherIsBetter: false, format: "gini" },
    { metric: "Unemployment", hint: "Share of the labor force without a job.", pick: (p) => p.unemployment, higherIsBetter: false, format: "percent" },
    { metric: "Happiness", hint: "Mean of five needs, after personality.", pick: (p) => p.happiness, higherIsBetter: true, format: "number" },
    { metric: "Life expectancy", hint: "Years, from the current mortality schedule.", pick: (p) => p.lifeExpectancy, higherIsBetter: true, format: "years" },
    { metric: "Crime", hint: "Annualized offenses per 1,000 people.", pick: (p) => p.crimeRate, higherIsBetter: false, format: "number" },
    { metric: "Debt / GDP", hint: "Public debt over annual output. Negative means net assets.", pick: (p) => p.debtToGdp, higherIsBetter: false, format: "percent" },
    { metric: "Stability", hint: "0–100 institutional steadiness.", pick: (p) => p.stability, higherIsBetter: true, format: "number" },
    { metric: "Population", hint: "Living people at the end of the recorded run.", pick: (p) => p.population, higherIsBetter: true, format: "number" },
    { metric: "Mobility", hint: "Adults now in a richer fifth than the one they started in.", pick: (p) => p.mobility, higherIsBetter: true, format: "percent" },
  ];
  const metrics = specs.map((spec) => {
    const values = runs.map((run) => spec.pick(endOf(run)));
    let bestIndex = 0;
    for (let i = 1; i < values.length; i++) {
      if (spec.higherIsBetter ? values[i]! > values[bestIndex]! : values[i]! < values[bestIndex]!) bestIndex = i;
    }
    return { metric: spec.metric, hint: spec.hint, values, bestIndex, higherIsBetter: spec.higherIsBetter, format: spec.format };
  });

  const narrative = writeComparison(runs, settingDiffs, metrics);
  return { names, settingDiffs, metrics, narrative };
}

function writeComparison(
  runs: CompareInput[],
  diffs: { field: string; values: string[] }[],
  metrics: Comparison["metrics"],
): string {
  if (runs.length < 2) return "Save at least two societies to compare them.";
  const bits: string[] = [];
  bits.push(`${runs.map((run) => run.name).join(" and ")} ran on ${runs.every((run) => run.config.seed === runs[0]!.config.seed) ? "the same seed" : "different seeds"}.`);
  if (diffs.length) {
    const shown = diffs.slice(0, 6).map((row) => `${row.field.toLowerCase()} (${row.values.join(" vs ")})`);
    bits.push(`The settings that were not the same: ${shown.join("; ")}.`);
  } else {
    bits.push("The recorded settings match. Any gap is timing: one run may simply have been read earlier.");
  }
  const happier = metrics.find((metric) => metric.metric === "Happiness");
  const richer = metrics.find((metric) => metric.metric === "Income index");
  const fairer = metrics.find((metric) => metric.metric === "Gini");
  if (happier && richer && fairer) {
    bits.push(
      `${runs[happier.bestIndex]?.name ?? "One society"} ended happiest, ${runs[richer.bestIndex]?.name ?? "one"} had the higher income index, and ${runs[fairer.bestIndex]?.name ?? "one"} had the lower Gini.`,
    );
  }
  const crisis = runs.find((run) => run.report.verdict.includes("crisis") || run.report.verdict.includes("apart"));
  if (crisis) bits.push(`${crisis.name} is the run that ${crisis.report.verdict.charAt(0).toLowerCase()}${crisis.report.verdict.slice(1)}`);
  bits.push("Read the gap against the setting list, not as a law. The model is stylized, and a different seed can move a close result.");
  return bits.join(" ");
}
