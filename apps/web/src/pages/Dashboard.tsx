import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { ChartId } from "@polity/engine/markets.ts";
import { controlWorld, getEvents, getHistory, getWorld, type HistoryPoint, type SimEvent, type WorldSummary } from "../api";
import { LineChart, Slider } from "../components/Charts";
import { Globe } from "../components/Globe";
import { PriceChart } from "../components/PriceChart";
import { num, pct } from "../format";

const SPEEDS = [
  { id: 0, label: "Pause" },
  { id: 1, label: "1×" },
  { id: 2, label: "4×" },
  { id: 3, label: "12×" },
  { id: 4, label: "60×" },
  { id: 5, label: "Max" },
];

const ASSET_IDS: ChartId[] = ["sp500", "nasdaq", "gold", "silver", "bitcoin", "oil", "yield10y", "dollar"];

export function DashboardPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const requested = params.get("asset");
  const asset: ChartId = ASSET_IDS.includes(requested as ChartId) ? (requested as ChartId) : "sp500";
  const [summary, setSummary] = useState<WorldSummary | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    Promise.all([getWorld(id), getHistory(id), getEvents(id, 500)])
      .then(([world, hist, ev]) => {
        if (stop) return;
        setSummary(world.summary);
        setHistory(hist.history);
        setEvents(ev.events);
      })
      .catch((err: Error) => setError(err.message));
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?id=${id}`);
    socket.onmessage = (message) => {
      const data = JSON.parse(message.data) as { type: string; summary?: WorldSummary; points?: HistoryPoint[]; events?: SimEvent[] };
      if (data.summary) setSummary(data.summary);
      if (data.points?.length) setHistory((current) => current.concat(data.points ?? []).slice(-2400));
      if (data.events?.length) setEvents((current) => current.concat(data.events ?? []).slice(-80));
    };
    return () => {
      stop = true;
      socket.close();
    };
  }, [id]);

  async function setSpeed(speed: number) {
    const next = await controlWorld(id, { action: "speed", speed });
    setSummary(next);
  }

  if (error) return <main className="page"><div className="error">{error}</div></main>;
  if (!summary) return <main className="page"><p className="deck">Opening the books…</p></main>;

  const take = (pick: (point: HistoryPoint) => number) => history.map(pick);
  const last = history[history.length - 1];
  function pickAsset(next: ChartId) {
    const copy = new URLSearchParams(params);
    copy.set("asset", next);
    setParams(copy, { replace: true });
  }

  return (
    <main className="page">
      <div className="dash-head">
        <div>
          <div className="year">
            {summary.clock.label}
            <small>
              {summary.name} · {summary.governmentName}
              {summary.leaderTitle ? ` · ${summary.leaderTitle} ${summary.leaderName}` : ` · ${summary.leaderName}`}
            </small>
          </div>
        </div>
        <div className="speeds">
          {SPEEDS.map((speed) => (
            <button key={speed.id} className={summary.speed === speed.id && !summary.runToEnd ? "speed-btn on" : "speed-btn"} type="button" onClick={() => void setSpeed(speed.id)}>
              {speed.label}
            </button>
          ))}
          <button className="speed-btn" type="button" onClick={() => void controlWorld(id, { action: "toEnd" }).then(setSummary)}>Run to end</button>
          {summary.status === "completed" && (
            <button className="speed-btn" type="button" onClick={() => void controlWorld(id, { action: "continue" }).then(setSummary)}>Continue</button>
          )}
          <Link className="speed-btn" to={`/world/${id}/people`}>Census</Link>
          <Link className="speed-btn" to={`/world/${id}/markets`}>Markets</Link>
          <Link className="speed-btn" to={`/world/${id}/forecast`}>Forecast</Link>
          <Link className="speed-btn" to={`/world/${id}/report`}>Report</Link>
        </div>
      </div>
      <section className="kpis">
        <Kpi label="People" value={num(summary.population)} note={`${num(summary.births)} born · ${num(summary.deaths)} died`} />
        <Kpi label="Income index" value={num(summary.gdpIndex)} note="100 at founding" />
        <Kpi label="Gini" value={summary.gini.toFixed(2)} note="adult wealth" />
        <Kpi label="Unemployment" value={pct(summary.unemployment)} note={`${summary.businesses} firms`} />
        <Kpi label="Happiness" value={num(summary.happiness)} note={`health ${num(summary.health)}`} />
        <Kpi label="Life expectancy" value={num(summary.lifeExpectancy)} note="years" />
        <Kpi label="Crime" value={num(summary.crimeRate, 1)} note="per 1,000 / year" />
        <Kpi label="Stability" value={num(summary.stability)} note={`approval ${num(summary.approval)}`} />
        <Kpi label="Debt / GDP" value={pct(summary.debtToGdp, 0)} note={summary.austerity ? "austerity" : `inflation ${pct(summary.inflationAnnual, 1)}`} />
        <Kpi label="Protest" value={num(summary.protest)} note={summary.shocks[0] ? summary.shocks.map((shock) => shock.kind).join(", ") : "no active shock"} />
        <Kpi label="Mobility" value={pct(summary.mobility, 0)} note="rose a class" />
        <Kpi label="Technology" value={summary.technology.toFixed(2)} note={`wage ${num(summary.medianWage)}`} />
      </section>
      <section className="ticker">
        <article><span>AI capability</span><strong>{(summary.aiCapability ?? 0).toFixed(2)}</strong></article>
        <article><span>Adoption</span><strong>{pct(summary.aiAdoption ?? 0, 0)}</strong></article>
        <article><span>Trust</span><strong>{num(summary.aiTrust ?? 62)}</strong></article>
        <article><span>Displacement</span><strong>{pct(summary.aiDisplacement ?? 0, 0)}</strong></article>
        <article><span>Productivity</span><strong>{(summary.aiProductivity ?? 1).toFixed(2)}</strong></article>
      </section>
      <PriceChart
        history={history}
        events={events}
        seed={summary.seed}
        startDate={summary.startDate ?? "2026-01"}
        mode={summary.mode ?? "sandbox"}
        asset={asset}
        onAsset={(next) => {
          const copy = new URLSearchParams(params);
          copy.set("asset", next);
          setParams(copy, { replace: true });
        }}
        tapeSource={asset === "oil" || asset === "yield10y" || asset === "dollar" ? "index" : summary.marketSources?.[asset]}
      />
      <AiConsole id={id} summary={summary} onChange={setSummary} />
      <div className="split">
        <section className="panel">
          <h2>Globe</h2>
          <p className="hint">Each mark is a person. Color is their trade. Brighter means happier. The sphere is a readout, not a satellite photo.</p>
          <Globe worldId={id} />
        </section>
        <section className="panel">
          <h2>Ledger</h2>
          <div className="ledger">
            {[...events].reverse().slice(0, 18).map((event) => (
              <article key={event.id} className={`event ${event.severity}`}>
                <time>{event.year === 0 ? "Founding" : `Y${event.year}`}</time>
                <div>
                  <b>{event.title}</b>
                  <p>{event.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
      <section className="ticker">
        <Tape label="S&P 500" id="sp500" now={last?.sp500} on={asset === "sp500"} onPick={pickAsset} />
        <Tape label="NASDAQ" id="nasdaq" now={last?.nasdaq} on={asset === "nasdaq"} onPick={pickAsset} />
        <Tape label="Gold" id="gold" now={last?.gold} on={asset === "gold"} onPick={pickAsset} />
        <Tape label="Silver" id="silver" now={last?.silver} on={asset === "silver"} onPick={pickAsset} />
        <Tape label="Bitcoin" id="bitcoin" now={last?.bitcoin} on={asset === "bitcoin"} onPick={pickAsset} />
        <Tape label="Oil" id="oil" now={last?.oil} on={asset === "oil"} onPick={pickAsset} />
        <Tape label="10-year" id="yield10y" now={last?.yield10y} on={asset === "yield10y"} onPick={pickAsset} />
        <Tape label="Dollar" id="dollar" now={last?.dollar} on={asset === "dollar"} onPick={pickAsset} />
      </section>
      <div className="speeds" style={{ marginTop: 10 }}>
        {(["pandemic", "drought", "war", "crash", "breakthrough", "ai_breakthrough", "ai_incident"] as const).map((kind) => (
          <button key={kind} className="speed-btn" type="button" onClick={() => void controlWorld(id, { action: "shock", kind }).then(setSummary)}>
            {kind}
          </button>
        ))}
      </div>
      <div className="chart-grid">
        <Chart title="Income index" series={[{ name: "Index", color: "#00d4ff", values: take((p) => p.gdpIndex) }]} />
        <Chart title="Inequality" series={[{ name: "Gini", color: "#ff6b6b", values: take((p) => p.gini) }]} />
        <Chart title="Happiness and stability" series={[{ name: "Happiness", color: "#8dffc1", values: take((p) => p.happiness) }, { name: "Stability", color: "#9defff", values: take((p) => p.stability) }]} />
        <Chart title="Unemployment" series={[{ name: "Unemployment", color: "#ffb800", values: take((p) => p.unemployment * 100) }]} />
      </div>
    </main>
  );
}

function AiConsole({ id, summary, onChange }: { id: string; summary: WorldSummary; onChange: (summary: WorldSummary) => void }) {
  const starting = summary.ai;
  const [draft, setDraft] = useState({
    capability: starting?.capability ?? 0,
    adoption: starting?.adoption ?? 0,
    automation: starting?.automation ?? 0.45,
    regulation: starting?.regulation ?? 0.3,
    oversight: starting?.oversight ?? 0.5,
    dividend: starting?.dividend ?? 0,
  });
  return (
    <section className="panel">
      <h2>AI controls</h2>
      <p className="hint">These apply on the next month. Breakthrough and incident are on the shock row.</p>
      <div className="grid-2">
        <Slider label="Capability" min={0} max={1} step={0.01} value={draft.capability} format={(v) => v.toFixed(2)} onChange={(capability) => setDraft({ ...draft, capability })} />
        <Slider label="Adoption" min={0} max={1} step={0.01} value={draft.adoption} format={(v) => v.toFixed(2)} onChange={(adoption) => setDraft({ ...draft, adoption })} />
        <Slider label="Automation" min={0} max={1} step={0.01} value={draft.automation} format={(v) => v.toFixed(2)} onChange={(automation) => setDraft({ ...draft, automation })} />
        <Slider label="Regulation" min={0} max={1} step={0.01} value={draft.regulation} format={(v) => v.toFixed(2)} onChange={(regulation) => setDraft({ ...draft, regulation })} />
        <Slider label="Human oversight" min={0} max={1} step={0.01} value={draft.oversight} format={(v) => v.toFixed(2)} onChange={(oversight) => setDraft({ ...draft, oversight })} />
        <Slider label="AI dividend" min={0} max={1} step={0.01} value={draft.dividend} format={(v) => v.toFixed(2)} onChange={(dividend) => setDraft({ ...draft, dividend })} />
      </div>
      <button className="speed-btn" type="button" onClick={() => void controlWorld(id, { action: "ai", ai: draft }).then(onChange)}>Apply AI settings</button>
    </section>
  );
}

function Tape({ label, id, now, on, onPick }: { label: string; id: ChartId; now?: number; on: boolean; onPick: (asset: ChartId) => void }) {
  return (
    <button type="button" className={on ? "on" : ""} onClick={() => onPick(id)}>
      <span>{label}</span>
      <strong>{now == null || !Number.isFinite(now) ? "—" : now.toLocaleString("en-US", { maximumFractionDigits: now > 200 ? 0 : 2 })}</strong>
    </button>
  );
}

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      <em>{note}</em>
    </div>
  );
}

function Chart({ title, series }: { title: string; series: { name: string; color: string; values: number[] }[] }) {
  return (
    <section className="panel chart-card">
      <h3>{title}</h3>
      <LineChart series={series} />
    </section>
  );
}
