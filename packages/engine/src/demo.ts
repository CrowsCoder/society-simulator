import { GOVERNMENTS, JOBS } from "./catalog.js";
import { defaultConfig } from "./config.js";
import { run } from "./model.js";
import { buildReport } from "./report.js";

const config = defaultConfig();
config.years = 20;
config.population = 500;
config.events.intensity = 0.4;
const started = Date.now();
const result = run(config, 20 * 12);
const report = buildReport(result.state, result.history, result.events);
const ms = Date.now() - started;
console.log(`${config.name} · ${JOBS.length} jobs · ${GOVERNMENTS.length} governments · ${ms} ms`);
console.log(report.verdict);
console.log(report.summary);
console.log("--- yearly ---");
for (const point of result.history) {
  if (point.tick !== 0 && point.month !== 12 && point.tick !== result.state.tick) continue;
  console.log(
    `Y${String(point.year).padStart(2)} pop ${point.population} idx ${point.gdpIndex.toFixed(0)} gini ${point.gini.toFixed(2)} u ${(point.unemployment * 100).toFixed(1)}% hap ${point.happiness.toFixed(0)} le ${point.lifeExpectancy.toFixed(0)} crime ${point.crimeRate.toFixed(1)} debt ${(point.debtToGdp * 100).toFixed(0)}% stab ${point.stability.toFixed(0)} ${point.government}`,
  );
}
console.log("events", result.events.length, "firms", result.state.macro.businesses, "births", result.state.totals.births, "deaths", result.state.totals.deaths);
