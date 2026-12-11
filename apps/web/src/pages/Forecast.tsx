import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LineChart } from "../components/Charts";

interface Fan {
  fan: { seeds: number[]; months: number; population: number; bands: { metric: string; p10: number[]; p50: number[]; p90: number[] }[] };
  drivers: { setting: string; low: string; high: string; deltaHappiness: number; deltaGini: number; deltaUnemployment: number }[];
}

export function ForecastPage() {
  const { id = "" } = useParams();
  const [data, setData] = useState<Fan | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(`/api/worlds/${id}/forecast?seeds=12&months=36`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<Fan>;
      })
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, [id]);
  return (
    <main className="page">
      <p className="kicker">Forward mode · Monte Carlo</p>
      <h1 className="lede">A range, not a single future.</h1>
      <p className="deck">Each path is the same society with a different seed. The band is the 10th, 50th, and 90th percentile. The sample is capped so fifty paths stay computable. Up to 50 seeds are accepted on the API.</p>
      {error && <div className="error">{error}</div>}
      {!data && !error && <p className="deck">Running the ensemble…</p>}
      {data && (
        <>
          <p className="hint">{data.fan.seeds.length} seeds · {data.fan.months} months · {data.fan.population} people in each path.</p>
          <div className="chart-grid">
            {data.fan.bands.filter((band) => ["Income index", "Gini", "S&P 500", "Gold", "Bitcoin", "Unemployment"].includes(band.metric)).map((band) => (
              <section key={band.metric} className="panel chart-card">
                <h3>{band.metric}</h3>
                <LineChart series={[
                  { name: "p90", color: "rgba(0,212,255,0.35)", values: band.p90 },
                  { name: "p50", color: "#00d4ff", values: band.p50 },
                  { name: "p10", color: "rgba(255,184,0,0.8)", values: band.p10 },
                ]} />
              </section>
            ))}
          </div>
          <section className="panel">
            <h2>What the settings move</h2>
            {data.drivers.map((row) => (
              <p className="cause" key={row.setting}>
                <b>{row.setting}. </b>
                {row.high} versus {row.low}: happiness {row.deltaHappiness.toFixed(1)}, Gini {row.deltaGini.toFixed(3)}, unemployment {(row.deltaUnemployment * 100).toFixed(1)} points.
              </p>
            ))}
          </section>
        </>
      )}
      <p className="hint"><Link to={`/world/${id}`}>Back to the globe</Link></p>
    </main>
  );
}
