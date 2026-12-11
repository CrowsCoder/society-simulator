import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Report } from "@polity/engine/types.ts";
import { getReport } from "../api";
import { LineChart } from "../components/Charts";
import { num, pct } from "../format";

export function ReportPage() {
  const { id = "" } = useParams();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getReport(id).then(setReport).catch((err: Error) => setError(err.message));
  }, [id]);

  async function download(kind: "md" | "json") {
    if (!report) return;
    if (kind === "json") {
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
      saveBlob(blob, `${report.society}-briefing.json`);
      return;
    }
    const response = await fetch(`/api/worlds/${id}/report.md`);
    saveBlob(await response.blob(), `${report.society}-briefing.md`);
  }

  if (error) return <main className="page"><div className="error">{error}</div></main>;
  if (!report) return <main className="page"><p className="deck">Writing the briefing…</p></main>;

  return (
    <main className="page prose">
      <p className="brand-sub">{report.interim ? "Interim briefing" : "Closing briefing"} · {report.governmentPath}</p>
      <h1 className="lede" style={{ fontSize: "clamp(36px, 5vw, 64px)", maxWidth: "18ch" }}>{report.society}</h1>
      <p className="drop" style={{ marginTop: 18 }}>{report.verdict}</p>
      <p>{report.summary}</p>
      <div className="speeds noprint" style={{ margin: "14px 0 22px" }}>
        <button className="ghost" type="button" onClick={() => void download("md")}>Download Markdown</button>
        <button className="ghost" type="button" onClick={() => void download("json")}>Download JSON</button>
        <button className="ghost" type="button" onClick={() => window.print()}>Print</button>
        <Link className="ghost" to={`/world/${id}`}>Back to the society</Link>
      </div>
      <div className="kpis">
        <Stat label="Years" value={report.yearsElapsed.toFixed(1)} />
        <Stat label="Population" value={`${num(report.start.population)} → ${num(report.end.population)}`} />
        <Stat label="Income index" value={`${num(report.start.gdpIndex)} → ${num(report.end.gdpIndex)}`} />
        <Stat label="Gini" value={`${report.start.gini.toFixed(2)} → ${report.end.gini.toFixed(2)}`} />
        <Stat label="Happiness" value={num(report.end.happiness)} />
        <Stat label="Life expectancy" value={num(report.end.lifeExpectancy)} />
      </div>
      <div className="chart-grid">
        <section className="panel chart-card"><h3>Income index</h3><LineChart series={[{ name: "Index", color: "#00d4ff", values: report.series.map((p) => p.gdpIndex) }]} /></section>
        <section className="panel chart-card"><h3>Gini</h3><LineChart series={[{ name: "Gini", color: "#ff6b6b", values: report.series.map((p) => p.gini) }]} /></section>
        <section className="panel chart-card"><h3>Happiness</h3><LineChart series={[{ name: "Happiness", color: "#8dffc1", values: report.series.map((p) => p.happiness) }]} /></section>
        <section className="panel chart-card"><h3>Unemployment %</h3><LineChart series={[{ name: "Unemployment", color: "#ffb800", values: report.series.map((p) => p.unemployment * 100) }]} /></section>
      </div>
      <section className="panel">
        <h2>AI</h2>
        <div className="ticker">
          <article><span>Capability</span><strong>{report.ai.capability.toFixed(2)}</strong></article>
          <article><span>Adoption</span><strong>{pct(report.ai.adoption, 0)}</strong></article>
          <article><span>Trust</span><strong>{num(report.ai.trust)}</strong></article>
          <article><span>Displacement</span><strong>{pct(report.ai.displacement, 0)}</strong></article>
          <article><span>Productivity</span><strong>{report.ai.productivity.toFixed(2)}</strong></article>
          <article><span>Oversight</span><strong>{report.ai.oversight.toFixed(2)}</strong></article>
        </div>
        <p className="hint">{report.ai.note}</p>
      </section>
      <section className="panel">
        <h2>Markets</h2>
        <div className="ticker">
          {report.markets.map((market) => (
            <article key={market.label}>
              <span>{market.label}</span>
              <strong>{num(market.end, market.end > 200 ? 0 : 2)}</strong>
              <em>{market.change >= 0 ? "+" : ""}{(market.change * 100).toFixed(1)}%</em>
            </article>
          ))}
        </div>
      </section>
      {report.realism && (
        <section className="panel">
          <h2>Simulated against the record · score {report.realism.score}</h2>
          <p className="hint">Asset paths are rebased to 100 at the start of the window. Unemployment and inflation are the levels the scenario stores.</p>
          <div className="chart-grid">
            {report.realism.series.map((series) => (
              <div key={series.asset} className="chart-card">
                <h3>{series.label}</h3>
                <LineChart series={[
                  { name: "Simulated", color: "#00d4ff", values: series.sim },
                  { name: "Recorded", color: "#ffb800", values: series.actual },
                ]} />
              </div>
            ))}
          </div>
          {report.realism.notes.map((note) => <p className="cause" key={note}>{note}</p>)}
        </section>
      )}
      <section className="panel">
        <h2>What the settings did</h2>
        {report.causes.map((cause) => (
          <p className="cause" key={cause.setting}><b>{cause.setting}. </b>{cause.effect}</p>
        ))}
      </section>
      <div className="split">
        <section className="panel">
          <h2>Who came out ahead</h2>
          {report.winners.map((row) => (
            <p className="cause" key={`${row.kind}-${row.key}`}><b>{row.label}. </b>Happiness {num(row.happiness)}, wealth {num(row.wealth)} marks, about {num(row.people)} people.</p>
          ))}
        </section>
        <section className="panel">
          <h2>Who bore it</h2>
          {report.losers.map((row) => (
            <p className="cause" key={`${row.kind}-${row.key}`}><b>{row.label}. </b>Happiness {num(row.happiness)}, wealth {num(row.wealth)} marks.</p>
          ))}
        </section>
      </div>
      <section className="panel">
        <h2>Starting class</h2>
        {report.classes.map((row) => (
          <p className="cause" key={row.key}><b>{row.label}. </b>Mean wealth {num(row.wealth)} marks, happiness {num(row.happiness)}. End-of-run mobility {pct(report.end.mobility, 0)}.</p>
        ))}
      </section>
      <section className="panel">
        <h2>Personality</h2>
        {report.personalities.map((row) => (
          <p className="cause" key={row.key}><b>{row.label}. </b>Happiness {num(row.happiness)}, income {num(row.income)} marks.</p>
        ))}
      </section>
      <section className="panel">
        <h2>Lives worth naming</h2>
        {report.notableCitizens.map((person) => (
          <p className="cause" key={person.id}><b>{person.name} — {person.role}. </b>{person.detail}</p>
        ))}
      </section>
      <section className="panel">
        <h2>Notable events</h2>
        {report.notableEvents.map((event) => (
          <p className="cause" key={event.id}><b>Year {event.year}. {event.title}. </b>{event.detail}</p>
        ))}
      </section>
      <p className="hint">Polity is a stylized causal model, not a forecast. The same seed and the same settings reproduce the same history. Unemployment averaged {pct(report.averages.unemployment)}. Mean crime was {num(report.averages.crime, 1)} per 1,000.</p>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="kpi"><span>{label}</span><strong style={{ fontSize: 16 }}>{value}</strong></div>;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
