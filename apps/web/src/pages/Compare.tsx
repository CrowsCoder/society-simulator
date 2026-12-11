import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Comparison } from "@polity/engine/types.ts";
import { compareWorlds, listWorlds, type HistoryPoint, type WorldSummary } from "../api";
import { LineChart } from "../components/Charts";
import { num, pct } from "../format";

const COLORS = ["#e2a85a", "#7fb9a4", "#8eacc4", "#e07a6a"];

export function ComparePage() {
  const [params, setParams] = useSearchParams();
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [picked, setPicked] = useState<string[]>(() => (params.get("ids") ?? "").split(",").filter(Boolean));
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [runs, setRuns] = useState<{ id: string; name: string; history: HistoryPoint[] }[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    listWorlds().then((result) => setWorlds(result.worlds)).catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    if (picked.length < 2) {
      setComparison(null);
      return;
    }
    compareWorlds(picked)
      .then((result) => {
        setComparison(result.comparison);
        setRuns(result.runs);
        setError("");
      })
      .catch((err: Error) => setError(err.message));
  }, [picked]);

  function toggle(id: string) {
    const next = picked.includes(id) ? picked.filter((item) => item !== id) : picked.concat(id).slice(0, 4);
    setPicked(next);
    setParams(next.length ? { ids: next.join(",") } : {});
  }

  return (
    <main className="page">
      <h1 className="lede">Same people, different rules.</h1>
      <p className="deck">Pick two or more saved societies. Use the same seed when you want the difference to be the settings, not the luck.</p>
      {error && <div className="error">{error}</div>}
      <div className="cards" style={{ margin: "18px 0" }}>
        {worlds.map((world) => (
          <button key={world.id} className={picked.includes(world.id) ? "world-card on" : "world-card"} type="button" onClick={() => toggle(world.id)} style={{ textAlign: "left", color: "inherit" }}>
            <strong>{world.name}</strong>
            <span className="hint">{world.governmentName} · seed {world.seed} · {world.clock.label}</span>
          </button>
        ))}
      </div>
      {comparison && (
        <>
          <p className="drop" style={{ fontFamily: "var(--serif)", fontSize: 22, lineHeight: 1.4, marginBottom: 16 }}>{comparison.narrative}</p>
          <div className="chart-grid">
            <section className="panel chart-card">
              <h3>Income index</h3>
              <LineChart series={runs.map((run, index) => ({ name: run.name, color: COLORS[index] ?? "#fff", values: run.history.map((point) => point.gdpIndex) }))} />
            </section>
            <section className="panel chart-card">
              <h3>Gini</h3>
              <LineChart series={runs.map((run, index) => ({ name: run.name, color: COLORS[index] ?? "#fff", values: run.history.map((point) => point.gini) }))} />
            </section>
          </div>
          <section className="panel">
            <h2>Where the settings differed</h2>
            {comparison.settingDiffs.map((row) => (
              <p className="cause" key={row.field}><b>{row.field}. </b>{row.values.join("  ·  ")}</p>
            ))}
          </section>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Measure</th>
                  {comparison.names.map((name) => <th key={name}>{name}</th>)}
                </tr>
              </thead>
              <tbody>
                {comparison.metrics.map((metric) => (
                  <tr key={metric.metric}>
                    <td>{metric.metric}<div className="hint">{metric.hint}</div></td>
                    {metric.values.map((value, index) => (
                      <td key={comparison.names[index]} className="num" style={{ color: index === metric.bestIndex ? "#e2a85a" : undefined }}>
                        {formatMetric(value, metric.format)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

function formatMetric(value: number, format: Comparison["metrics"][number]["format"]): string {
  if (format === "percent") return pct(value, 1);
  if (format === "gini") return value.toFixed(2);
  if (format === "index" || format === "years") return num(value, 1);
  return num(value, 1);
}
