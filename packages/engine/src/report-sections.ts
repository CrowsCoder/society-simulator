import { ASSETS } from "./markets.js";
import type { HistoryPoint, InstitutionPoint, ReportMetric, ReportSection, SimEvent, SimState } from "./types.js";
import { EMPTY_INSTITUTION_POINT } from "./types.js";

function n(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "n/a";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function pct(value: number): string {
  const points = value * 100;
  const sign = points > 0.05 ? "+" : "";
  return `${sign}${n(points, 1)}%`;
}

function metric(label: string, start: number, end: number, unit: ReportMetric["unit"]): ReportMetric {
  const change = unit === "percent" || unit === "rate" ? end - start : start !== 0 ? end / start - 1 : 0;
  return { label, start, end, change, unit };
}

function moved(label: string, start: number, end: number, unit: ReportMetric["unit"]): string {
  if (unit === "percent" || unit === "rate") {
    const delta = (end - start) * 100;
    const word = delta > 0.05 ? "rose" : delta < -0.05 ? "fell" : "held";
    return `${label} ${word} from ${n(start * 100, 1)}% to ${n(end * 100, 1)}% (${delta >= 0 ? "+" : ""}${n(delta, 1)} percentage points).`;
  }
  if (unit === "points") {
    const delta = end - start;
    const word = delta > 0.05 ? "rose" : delta < -0.05 ? "fell" : "held";
    return `${label} ${word} from ${n(start, 1)} to ${n(end, 1)} (${delta >= 0 ? "+" : ""}${n(delta, 1)}).`;
  }
  const delta = start !== 0 ? end / start - 1 : 0;
  const word = delta > 0.005 ? "rose" : delta < -0.005 ? "fell" : "held";
  return `${label} ${word} from ${n(start, start > 100 ? 0 : 2)} to ${n(end, end > 100 ? 0 : 2)} (${pct(delta)}).`;
}

function seriesOf(history: HistoryPoint[], pick: (point: HistoryPoint) => number): number[] {
  return history.map(pick);
}

function marketPath(values: number[]): { peak: number; trough: number; drawdown: number; vol: number } {
  let peak = values[0] ?? 0;
  let trough = values[0] ?? 0;
  let high = values[0] ?? 0;
  let drawdown = 0;
  const rets: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i] ?? 0;
    peak = Math.max(peak, value);
    trough = Math.min(trough, value);
    high = Math.max(high, value);
    if (high > 0) drawdown = Math.min(drawdown, value / high - 1);
    const prev = values[i - 1];
    if (i > 0 && prev && prev > 0) rets.push(value / prev - 1);
  }
  const mean = rets.length ? rets.reduce((sum, value) => sum + value, 0) / rets.length : 0;
  const variance = rets.length ? rets.reduce((sum, value) => sum + (value - mean) ** 2, 0) / rets.length : 0;
  return { peak, trough, drawdown, vol: Math.sqrt(variance) * Math.sqrt(12) };
}

function povertyShare(state: SimState): number {
  const adults = state.agents.filter((agent) => agent.alive && agent.ageMonths >= 18 * 12);
  const paid = adults.map((agent) => agent.income).filter((income) => income > 0).sort((a, b) => a - b);
  const mid = paid[Math.floor(paid.length / 2)] ?? 0;
  if (!adults.length || !(mid > 0)) return 0;
  return adults.filter((agent) => agent.income < mid * 0.5).length / adults.length;
}

export function buildSections(
  state: SimState,
  history: HistoryPoint[],
  events: SimEvent[],
  causes: { setting: string; effect: string }[],
  realismNote: string | null,
  monteCarlo: { seeds: number; months: number; population: number; rows: { metric: string; p10: number; p50: number; p90: number }[] } | null,
): ReportSection[] {
  const start = history[0]!;
  const end = history[history.length - 1]!;
  const births = history.reduce((sum, point) => sum + (point.births || 0), 0);
  const deaths = history.reduce((sum, point) => sum + (point.deaths || 0), 0);
  const poor = povertyShare(state);
  const shockEvents = events.filter((event) => event.severity !== "info");
  const sections: ReportSection[] = [];

  sections.push({
    id: "executive",
    title: "Executive summary",
    metrics: [
      metric("Population", start.population, end.population, "number"),
      metric("Income index", start.gdpIndex, end.gdpIndex, "index"),
      metric("Gini", start.gini, end.gini, "points"),
      metric("Unemployment", start.unemployment, end.unemployment, "rate"),
      metric("Happiness", start.happiness, end.happiness, "points"),
    ],
    series: { name: "Income index", values: seriesOf(history, (point) => point.gdpIndex) },
    narrative: `${moved("Population", start.population, end.population, "number")} ${moved("The income index", start.gdpIndex, end.gdpIndex, "index")} ${moved("Unemployment", start.unemployment, end.unemployment, "rate")} ${moved("The wealth Gini", start.gini, end.gini, "points")}`,
  });

  sections.push({
    id: "demographics",
    title: "Demographics and the life cycle",
    metrics: [
      metric("Population", start.population, end.population, "number"),
      metric("Life expectancy", start.lifeExpectancy, end.lifeExpectancy, "number"),
      metric("Births in the window", 0, births, "number"),
      metric("Deaths in the window", 0, deaths, "number"),
    ],
    series: { name: "Population", values: seriesOf(history, (point) => point.population) },
    narrative: `Over ${history.length - 1} months the books record ${n(births, 0)} births and ${n(deaths, 0)} deaths. ${moved("Life expectancy", start.lifeExpectancy, end.lifeExpectancy, "number")} Those counts are the monthly totals stored on the run, summed across the window.`,
  });

  sections.push({
    id: "labor",
    title: "Labor and income",
    metrics: [
      metric("Unemployment", start.unemployment, end.unemployment, "rate"),
      metric("Median wage", start.medianWage, end.medianWage, "number"),
      metric("Gini", start.gini, end.gini, "points"),
    ],
    series: { name: "Unemployment %", values: seriesOf(history, (point) => point.unemployment * 100) },
    narrative: `${moved("Unemployment", start.unemployment, end.unemployment, "rate")} ${moved("The median wage", start.medianWage, end.medianWage, "number")} ${moved("The Gini", start.gini, end.gini, "points")} At the close, ${n(poor * 100, 1)}% of living adults earned less than half that month's median wage. Person-level pay is not stored at the start, so that share is an end count, not a change.`,
  });

  sections.push({
    id: "prices",
    title: "Prices and inflation",
    metrics: [
      metric("Inflation", start.inflationAnnual, end.inflationAnnual, "rate"),
      metric("Price level", start.cpi, end.cpi, "index"),
    ],
    series: { name: "Inflation %", values: seriesOf(history, (point) => point.inflationAnnual * 100) },
    narrative: `${moved("Annualized inflation", start.inflationAnnual, end.inflationAnnual, "rate")} ${moved("The price level", start.cpi, end.cpi, "index")}`,
  });

  sections.push({
    id: "output",
    title: "Output and GDP",
    metrics: [
      metric("Income index", start.gdpIndex, end.gdpIndex, "index"),
      metric("Real output", start.gdp, end.gdp, "number"),
    ],
    series: { name: "Income index", values: seriesOf(history, (point) => point.gdpIndex) },
    narrative: `${moved("The income index, which is real output per person scaled to 100 at the start of the saved history", start.gdpIndex, end.gdpIndex, "index")} ${moved("Real output", start.gdp, end.gdp, "number")}`,
  });

  sections.push({
    id: "firms",
    title: "Firms and industry",
    metrics: [metric("Living firms", start.businesses, end.businesses, "number")],
    series: { name: "Firms", values: seriesOf(history, (point) => point.businesses) },
    narrative: `${moved("The count of living firms", start.businesses, end.businesses, "number")} Firms are the private houses opened by people in business. The run does not store a full industry table month by month, so this section follows that count.`,
  });

  sections.push({
    id: "banks",
    title: "Banking and credit",
    metrics: [
      metric("Bank solvency", start.bankSolvency, end.bankSolvency, "points"),
      metric("Household credit", start.credit, end.credit, "number"),
    ],
    series: { name: "Bank solvency", values: seriesOf(history, (point) => point.bankSolvency) },
    narrative: `${moved("Bank solvency, a 0 to 1 readout rather than a second balance sheet", start.bankSolvency, end.bankSolvency, "points")} ${moved("Recorded household credit", start.credit, end.credit, "number")} Credit here is the stock of negative wealth, not a loan book with its own interest.`,
  });

  sections.push({
    id: "central-bank",
    title: "Central bank and monetary policy",
    metrics: [
      metric("Policy rate", start.policyRate, end.policyRate, "rate"),
      metric("Money index", start.moneyIndex, end.moneyIndex, "index"),
    ],
    series: { name: "Policy rate %", values: seriesOf(history, (point) => point.policyRate * 100) },
    narrative: `${moved("The policy rate", start.policyRate, end.policyRate, "rate")} ${moved("The money index", start.moneyIndex, end.moneyIndex, "index")} The rate is a Taylor-style response to inflation and unemployment. It is not an independently chosen funds-rate path.`,
  });

  sections.push({
    id: "fiscal",
    title: "Fiscal policy, taxes, debt, and deficits",
    metrics: [
      metric("Revenue", start.revenue, end.revenue, "number"),
      metric("Spending", start.spending, end.spending, "number"),
      metric("Monthly balance", start.balance, end.balance, "number"),
      metric("Debt / GDP", start.debtToGdp, end.debtToGdp, "rate"),
    ],
    series: { name: "Debt / GDP %", values: seriesOf(history, (point) => point.debtToGdp * 100) },
    narrative: `${moved("Monthly revenue", start.revenue, end.revenue, "number")} ${moved("Monthly spending", start.spending, end.spending, "number")} ${moved("Debt relative to annual output", start.debtToGdp, end.debtToGdp, "rate")} The headline income-tax rate on the configuration is ${n(state.config.taxation.incomeRate * 100, 0)}% and the corporate rate is ${n(state.policy.corporateRate * 100, 0)}%.`,
  });

  const regimeChanges = state.governmentHistory.filter((change) => change.tick >= start.tick && change.tick <= end.tick);
  sections.push({
    id: "politics",
    title: "Government and politics",
    metrics: [
      metric("Stability", start.stability, end.stability, "points"),
      metric("Approval", start.approval, end.approval, "points"),
      metric("Protest", start.protest, end.protest, "points"),
    ],
    series: { name: "Stability", values: seriesOf(history, (point) => point.stability) },
    narrative: regimeChanges.length
      ? `The regime changed ${regimeChanges.length} time(s) in this window, ending as ${end.government.replaceAll("_", " ")}. ${moved("Stability", start.stability, end.stability, "points")} ${moved("Approval", start.approval, end.approval, "points")}`
      : `The government stayed ${end.government.replaceAll("_", " ")} for the whole window. ${moved("Stability", start.stability, end.stability, "points")} ${moved("Approval", start.approval, end.approval, "points")} ${moved("Protest", start.protest, end.protest, "points")}`,
  });

  sections.push({
    id: "wellbeing",
    title: "Social wellbeing, health, crime, and trust",
    metrics: [
      metric("Happiness", start.happiness, end.happiness, "points"),
      metric("Health", start.health, end.health, "points"),
      metric("Crime per 1,000", start.crimeRate, end.crimeRate, "number"),
      metric("AI trust", start.aiTrust, end.aiTrust, "points"),
    ],
    series: { name: "Happiness", values: seriesOf(history, (point) => point.happiness) },
    narrative: `${moved("Happiness", start.happiness, end.happiness, "points")} ${moved("Health", start.health, end.health, "points")} ${moved("Crime per 1,000 people a year", start.crimeRate, end.crimeRate, "number")} ${moved("The trust readout", start.aiTrust, end.aiTrust, "points")}`,
  });

  sections.push({
    id: "networks",
    title: "Networks and social cohesion",
    metrics: [
      metric("Stability", start.stability, end.stability, "points"),
      metric("Protest", start.protest, end.protest, "points"),
    ],
    narrative: state.config.socialNetworks
      ? `Friend links were on, so loyalty could drift toward neighbors. ${moved("Stability", start.stability, end.stability, "points")} ${moved("Protest", start.protest, end.protest, "points")} The run does not store a separate cohesion index.`
      : `Friend links were off, so beliefs did not spread through neighbors. ${moved("Stability", start.stability, end.stability, "points")} ${moved("Protest", start.protest, end.protest, "points")}`,
  });

  sections.push({
    id: "ai",
    title: "AI",
    metrics: [
      metric("Capability", start.aiCapability, end.aiCapability, "points"),
      metric("Adoption", start.aiAdoption, end.aiAdoption, "rate"),
      metric("Displacement", start.aiDisplacement, end.aiDisplacement, "rate"),
      metric("Productivity index", start.aiProductivity, end.aiProductivity, "index"),
    ],
    series: { name: "AI capability", values: seriesOf(history, (point) => point.aiCapability) },
    narrative: `${moved("Capability", start.aiCapability, end.aiCapability, "points")} ${moved("Adoption", start.aiAdoption, end.aiAdoption, "rate")} ${moved("Displacement", start.aiDisplacement, end.aiDisplacement, "rate")} The configuration's dividend setting is ${n((state.config.ai?.dividend ?? 0) * 100, 0)}%, safety ${n((state.config.ai?.safety ?? 0) * 100, 0)}, and regulation ${n((state.config.ai?.regulation ?? 0) * 100, 0)}.`,
  });

  const marketBits: string[] = [];
  for (const asset of ASSETS) {
    const values = seriesOf(history, (point) => point[asset.id] || 0);
    const path = marketPath(values);
    marketBits.push(
      `${asset.label} went from ${n(values[0] ?? 0, 1)} to ${n(values[values.length - 1] ?? 0, 1)} (${pct((values[0] ?? 0) > 0 ? (values[values.length - 1] ?? 0) / (values[0] ?? 1) - 1 : 0)}). Peak ${n(path.peak, 1)}, trough ${n(path.trough, 1)}, largest drawdown ${pct(path.drawdown)}, annualized volatility of monthly returns ${pct(path.vol)}.`,
    );
  }
  const driver = `Over the same window the policy rate went from ${n(start.policyRate * 100, 2)}% to ${n(end.policyRate * 100, 2)}%, unemployment from ${n(start.unemployment * 100, 1)}% to ${n(end.unemployment * 100, 1)}%, and inflation from ${n(start.inflationAnnual * 100, 1)}% to ${n(end.inflationAnnual * 100, 1)}%. Those are the stored macro drivers, not a separate story.`;
  sections.push({
    id: "markets",
    title: "Markets",
    metrics: ASSETS.map((asset) => metric(asset.label, start[asset.id] || 0, end[asset.id] || 0, "number")),
    series: { name: "S&P 500", values: seriesOf(history, (point) => point.sp500) },
    narrative: `${marketBits.join(" ")} ${driver}`,
  });

  sections.push(...institutionSections(start, end, history));

  sections.push({
    id: "shocks",
    title: "Shocks and events",
    metrics: [metric("Recorded events in view", 0, shockEvents.length, "number")],
    narrative: shockEvents.length
      ? shockEvents
          .slice(-12)
          .map((event) => `Year ${event.year}, month ${event.month}: ${event.title}`)
          .join(" ")
      : "No notable or critical events were stored in this window.",
  });

  sections.push({
    id: "causes",
    title: "What the settings and shocks lined up with",
    metrics: [],
    narrative: causes.length
      ? causes.map((cause) => `${cause.setting}: ${cause.effect}`).join(" ")
      : "The run did not produce a separate causal note beyond the start and end figures above.",
  });

  sections.push({
    id: "backtest",
    title: "Backtest against the record",
    metrics: [],
    narrative: realismNote ?? "This run is not a backtest, so there is no recorded tape to score.",
  });

  sections.push({
    id: "monte-carlo",
    title: "Monte Carlo ranges",
    metrics: [],
    narrative: monteCarlo
      ? `${monteCarlo.seeds} seeds were run for ${monteCarlo.months} months at ${monteCarlo.population} people each. ${monteCarlo.rows
          .slice(0, 6)
          .map((row) => `${row.metric} ended between ${n(row.p10, 1)} and ${n(row.p90, 1)}, with the middle path at ${n(row.p50, 1)}.`)
          .join(" ")}`
      : "Only one seed was scored for this report. A fan of seeds was not attached.",
  });

  const risks: string[] = [];
  if (end.debtToGdp > 1) risks.push(`Debt ended at ${n(end.debtToGdp * 100, 0)}% of annual output.`);
  if (end.stability < 45) risks.push(`Stability ended at ${n(end.stability, 0)}.`);
  if (end.unemployment > 0.08) risks.push(`Unemployment ended at ${n(end.unemployment * 100, 1)}%.`);
  if (end.aiDisplacement > 0.15) risks.push(`AI displacement ended at ${n(end.aiDisplacement * 100, 0)}%.`);
  sections.push({
    id: "outlook",
    title: "Outlook and risks already in the run",
    metrics: [
      metric("Debt / GDP", start.debtToGdp, end.debtToGdp, "rate"),
      metric("Stability", start.stability, end.stability, "points"),
      metric("Unemployment", start.unemployment, end.unemployment, "rate"),
    ],
    narrative: risks.length
      ? `These are conditions at the close, not a forecast. ${risks.join(" ")}`
      : `At the close, debt was ${n(end.debtToGdp * 100, 0)}% of output, stability ${n(end.stability, 0)}, and unemployment ${n(end.unemployment * 100, 1)}%. None of those crossed the report's stress marks (debt above 100% of output, stability below 45, unemployment above 8%).`,
  });

  sections.push({
    id: "method",
    title: "Methodology and sources",
    metrics: [],
    narrative: `One tick is one month. The seed is ${state.config.seed}. Mode is ${state.config.mode}. The same seed and the same settings reproduce the same months. Asset prices are a monthly fundamental return plus a small seeded residual, documented in docs/MARKET-SENSITIVITIES.md. The bundled S&P series is Robert Shiller's composite. Gold and silver are World Bank Pink Sheet averages. NASDAQ and Bitcoin are synthetic unless a local tape was loaded. Demographic presets cite Census, BLS, and related published shares in packages/engine/data/SOURCES.md. S&P 500 and NASDAQ are trademarks of their owners. This model is not a forecast and not a trading system.`,
  });

  return sections;
}

function bag(point: HistoryPoint): InstitutionPoint {
  return point.institutions ?? EMPTY_INSTITUTION_POINT;
}

function institutionSections(start: HistoryPoint, end: HistoryPoint, history: HistoryPoint[]): ReportSection[] {
  const a = bag(start);
  const b = bag(end);
  const healthLine = `${moved("Coverage", a.coverage, b.coverage, "rate")} ${moved("Medical spending", a.healthSpend, b.healthSpend, "rate")} ${moved("Out-of-pocket share", a.oopShare, b.oopShare, "rate")} ${moved("Wait", a.waitMonths, b.waitMonths, "points")} Drug prices went from ${n(a.drugPrice, 0)} to ${n(b.drugPrice, 0)}. Chronic illness was ${n(b.chronic * 100, 1)}% at the close, mental illness ${n(b.mental * 100, 1)}%, and addiction ${n(b.addiction * 100, 1)}%.`;
  const insureLine = `${moved("Uninsured", a.uninsured, b.uninsured, "rate")} ${moved("Insurer reserves", a.insurerReserves, b.insurerReserves, "number")} ${moved("Underwriting result", a.underwriting, b.underwriting, "rate")} ${moved("Insurer index", a.insurerIndex, b.insurerIndex, "number")} Medical-debt bankruptcies went from ${n(a.medicalBankruptcies, 0)} to ${n(b.medicalBankruptcies, 0)}.`;
  const retireLine = `${moved("Retiree share", a.retireeShare, b.retireeShare, "rate")} ${moved("Payroll tax", a.payrollTax, b.payrollTax, "rate")} ${moved("Trust fund", a.trustFundYears, b.trustFundYears, "points")} Private retirement balances, counted inside household wealth, went from ${n(a.privateSaving, 0)} to ${n(b.privateSaving, 0)}.`;
  const houseLine = `${moved("Home prices", a.homePrice, b.homePrice, "number")} ${moved("Rent index", a.rentIndex, b.rentIndex, "number")} ${moved("Mortgage rate", a.mortgageRate, b.mortgageRate, "rate")} ${moved("Foreclosure rate", a.foreclosureRate, b.foreclosureRate, "rate")}`;
  const energyLine = `${moved("Oil", a.oil, b.oil, "number")} ${moved("Food", a.food, b.food, "number")} Both are indexes, 100 at a calm start, not recorded quotes.`;
  const bondLine = `${moved("10-year yield", a.yield10y, b.yield10y, "points")} ${moved("Credit spread", a.creditSpread, b.creditSpread, "points")} ${moved("Dollar", a.dollar, b.dollar, "number")} ${moved("Exports index", a.exports, b.exports, "number")} The yield and the spread are in percentage points. The dollar and exports are indexes.`;
  const mediaLine = `${moved("Institutional trust", a.trust, b.trust, "rate")} ${moved("Misinformation", a.misinfo, b.misinfo, "rate")}`;
  const climateLine = `${moved("Warming setting", a.warming, b.warming, "points")} ${moved("Disaster damage", a.disasterDamage, b.disasterDamage, "points")}`;
  return [
    {
      id: "healthcare",
      title: "Healthcare",
      metrics: [
        metric("Coverage", a.coverage, b.coverage, "rate"),
        metric("Medical spending / GDP", a.healthSpend, b.healthSpend, "rate"),
        metric("Out-of-pocket share", a.oopShare, b.oopShare, "rate"),
        metric("Wait, months", a.waitMonths, b.waitMonths, "points"),
        metric("Drug price index", a.drugPrice, b.drugPrice, "number"),
      ],
      series: { name: "Wait, months", values: seriesOf(history, (point) => bag(point).waitMonths) },
      narrative: healthLine,
    },
    {
      id: "insurance",
      title: "Insurance",
      metrics: [
        metric("Uninsured", a.uninsured, b.uninsured, "rate"),
        metric("Reserves", a.insurerReserves, b.insurerReserves, "number"),
        metric("Underwriting", a.underwriting, b.underwriting, "rate"),
        metric("Insurer index", a.insurerIndex, b.insurerIndex, "number"),
        metric("Medical bankruptcies", a.medicalBankruptcies, b.medicalBankruptcies, "number"),
      ],
      series: { name: "Insurer index", values: seriesOf(history, (point) => bag(point).insurerIndex) },
      narrative: insureLine,
    },
    {
      id: "retirement",
      title: "Retirement",
      metrics: [
        metric("Retiree share", a.retireeShare, b.retireeShare, "rate"),
        metric("Payroll tax", a.payrollTax, b.payrollTax, "rate"),
        metric("Trust fund, years", a.trustFundYears, b.trustFundYears, "points"),
        metric("Private balances", a.privateSaving, b.privateSaving, "number"),
      ],
      series: { name: "Trust fund, years", values: seriesOf(history, (point) => bag(point).trustFundYears) },
      narrative: retireLine,
    },
    {
      id: "housing",
      title: "Housing",
      metrics: [
        metric("Home price index", a.homePrice, b.homePrice, "number"),
        metric("Rent index", a.rentIndex, b.rentIndex, "number"),
        metric("Mortgage rate", a.mortgageRate, b.mortgageRate, "rate"),
        metric("Foreclosure rate", a.foreclosureRate, b.foreclosureRate, "rate"),
      ],
      series: { name: "Home prices", values: seriesOf(history, (point) => bag(point).homePrice) },
      narrative: houseLine,
    },
    {
      id: "energy",
      title: "Energy and commodities",
      metrics: [
        metric("Oil index", a.oil, b.oil, "number"),
        metric("Food index", a.food, b.food, "number"),
      ],
      series: { name: "Oil", values: seriesOf(history, (point) => bag(point).oil) },
      narrative: energyLine,
    },
    {
      id: "bonds",
      title: "Bonds, credit, and the dollar",
      metrics: [
        metric("10-year yield, %", a.yield10y, b.yield10y, "points"),
        metric("Credit spread, %", a.creditSpread, b.creditSpread, "points"),
        metric("Dollar index", a.dollar, b.dollar, "number"),
        metric("Exports index", a.exports, b.exports, "number"),
      ],
      series: { name: "10-year yield", values: seriesOf(history, (point) => bag(point).yield10y) },
      narrative: bondLine,
    },
    {
      id: "media",
      title: "Information and trust",
      metrics: [
        metric("Trust", a.trust, b.trust, "rate"),
        metric("Misinformation", a.misinfo, b.misinfo, "rate"),
      ],
      narrative: mediaLine,
    },
    {
      id: "climate",
      title: "Climate",
      metrics: [
        metric("Warming, °C", a.warming, b.warming, "points"),
        metric("Disaster damage", a.disasterDamage, b.disasterDamage, "points"),
      ],
      series: { name: "Disaster damage", values: seriesOf(history, (point) => bag(point).disasterDamage) },
      narrative: climateLine,
    },
  ];
}
