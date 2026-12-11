import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Report, ReportMetric } from "@polity/engine/types.ts";
import { getReport } from "../api";
import { LineChart } from "../components/Charts";

export function ReportPage() {
  const { id = "" } = useParams();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [fromTick, setFromTick] = useState("");
  const [toTick, setToTick] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (fromTick) params.set("from", fromTick);
    if (toTick) params.set("to", toTick);
    const query = params.toString();
    getReport(id, query).then(setReport).catch((err: Error) => setError(err.message));
  }, [id, fromTick, toTick]);

  async function download(kind: "md" | "json" | "html") {
    if (!report) return;
    const params = new URLSearchParams();
    if (fromTick) params.set("from", fromTick);
    if (toTick) params.set("to", toTick);
    const query = params.toString() ? `?${params}` : "";
    if (kind === "json") {
      saveBlob(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), `${report.society}-report.json`);
      return;
    }
    if (kind === "html") {
      const response = await fetch(`/api/worlds/${id}/report.html${query}`);
      saveBlob(await response.blob(), `${report.society}-report.html`);
      return;
    }
    const response = await fetch(`/api/worlds/${id}/report.md${query}`);
    saveBlob(await response.blob(), `${report.society}-report.md`);
  }

  if (error) return <main className="page"><div className="error">{error}</div></main>;
  if (!report) return <main className="page"><p className="deck">Writing the report…</p></main>;

  return (
    <main className="page report-doc">
      <p className="kicker">Report · {report.interim ? "still running" : "closed"} · seed path</p>
      <h1 className="lede">{report.society}</h1>
      <p className="deck">{report.window.from} to {report.window.to} · {report.window.months} months · {report.governmentPath}</p>
      <p className="drop" style={{ marginTop: 16 }}>{report.verdict}</p>
      <p>{report.summary}</p>
      <div className="speeds noprint" style={{ margin: "14px 0 18px" }}>
        <label className="field" style={{ margin: 0 }}>
          <span>From tick</span>
          <input value={fromTick} onChange={(event) => setFromTick(event.target.value)} inputMode="numeric" />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>To tick</span>
          <input value={toTick} onChange={(event) => setToTick(event.target.value)} inputMode="numeric" />
        </label>
        <button className="ghost" type="button" onClick={() => void download("md")}>Markdown</button>
        <button className="ghost" type="button" onClick={() => void download("html")}>HTML</button>
        <button className="ghost" type="button" onClick={() => void download("json")}>JSON</button>
        <button className="ghost" type="button" onClick={() => window.print()}>Print</button>
        <Link className="ghost" to={`/world/${id}`}>Back to the society</Link>
      </div>
      {report.sections.map((section) => (
        <section className="panel" key={section.id}>
          <h2>{section.title}</h2>
          {section.metrics.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Measure</th><th>Start</th><th>End</th><th>Change</th></tr>
                </thead>
                <tbody>
                  {section.metrics.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      <td className="num">{formatMetric(row.start, row.unit)}</td>
                      <td className="num">{formatMetric(row.end, row.unit)}</td>
                      <td className="num">{formatChange(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {section.series && section.series.values.length > 1 && (
            <LineChart series={[{ name: section.series.name, color: "#00d4ff", values: section.series.values }]} />
          )}
          <p className="hint" style={{ marginTop: 10 }}>{section.narrative}</p>
        </section>
      ))}
    </main>
  );
}

function formatMetric(value: number, unit: ReportMetric["unit"]): string {
  if (!Number.isFinite(value)) return "—";
  if (unit === "percent" || unit === "rate") return `${(value * 100).toFixed(1)}%`;
  if (unit === "points") return value.toFixed(2);
  if (Math.abs(value) >= 100) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function formatChange(row: ReportMetric): string {
  if (row.unit === "percent" || row.unit === "rate" || row.unit === "points") {
    const delta = row.unit === "points" ? row.end - row.start : (row.end - row.start) * 100;
    return `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}${row.unit === "points" ? "" : " pp"}`;
  }
  if (!row.start) return "—";
  const delta = row.end / row.start - 1;
  return `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(1)}%`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
