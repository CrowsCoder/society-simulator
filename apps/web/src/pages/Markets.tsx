import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { ChartId } from "@polity/engine/markets.ts";
import { getEvents, getHistory, getWorld, type HistoryPoint, type SimEvent, type WorldSummary } from "../api";
import { PriceChart } from "../components/PriceChart";

const ASSET_IDS: ChartId[] = ["sp500", "nasdaq", "gold", "silver", "bitcoin", "oil", "yield10y", "dollar"];

export function MarketsPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const requested = params.get("asset");
  const asset: ChartId = ASSET_IDS.includes(requested as ChartId) ? (requested as ChartId) : "sp500";
  const [summary, setSummary] = useState<WorldSummary | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getWorld(id), getHistory(id), getEvents(id, 500)])
      .then(([world, hist, ev]) => {
        setSummary(world.summary);
        setHistory(hist.history);
        setEvents(ev.events);
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  return (
    <main className="page">
      <p className="kicker">Asset tape · rates, inflation, growth, risk</p>
      <h1 className="lede">Five markets, one macro state.</h1>
      <p className="deck">S&P 500, NASDAQ, gold, silver, and Bitcoin move off the simulated interest rate, inflation, growth, and shocks. The candles are weekly bridges through each monthly close.</p>
      {error && <div className="error">{error}</div>}
      {summary && (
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
      )}
      <p className="hint"><Link to={`/world/${id}`}>Back to the globe</Link></p>
    </main>
  );
}
