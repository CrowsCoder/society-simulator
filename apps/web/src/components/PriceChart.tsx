import { useEffect, useMemo, useRef, useState } from "react";
import { CHARTS, actualQuote, buildCandles, type ChartId, type Candle } from "@polity/engine/markets.ts";
import type { HistoryPoint, SimEvent } from "../api";

const MARKERS = new Set(["pandemic", "disaster", "war", "boom", "recession", "policy", "austerity", "default", "revolution", "ai_breakthrough", "ai_incident"]);
const PAD_L = 72;
const PAD_R = 18;
const PAD_T = 14;
const PAD_B = 28;
const VOL_H = 72;
const HEIGHT = 440;

export function PriceChart({
  history,
  events,
  seed,
  startDate,
  mode,
  asset,
  onAsset,
  tapeSource,
}: {
  history: HistoryPoint[];
  events: SimEvent[];
  seed: number;
  startDate: string;
  mode: string;
  asset: ChartId;
  onAsset: (asset: ChartId) => void;
  tapeSource?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<"candles" | "line">("candles");
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(960);
  const [localTape, setLocalTape] = useState<Record<string, { nasdaq?: number; bitcoin?: number }>>({});

  useEffect(() => {
    let stop = false;
    fetch("/api/markets/local")
      .then((response) => (response.ok ? response.json() : { monthly: [] }))
      .then((body: { monthly?: { d: string; nasdaq?: number | null; bitcoin?: number | null }[] }) => {
        if (stop) return;
        const next: Record<string, { nasdaq?: number; bitcoin?: number }> = {};
        for (const row of body.monthly ?? []) {
          next[row.d] = {
            nasdaq: typeof row.nasdaq === "number" ? row.nasdaq : undefined,
            bitcoin: typeof row.bitcoin === "number" ? row.bitcoin : undefined,
          };
        }
        setLocalTape(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const candles = useMemo(() => {
    const points = history
      .filter((point) => {
        const close = point[asset];
        return typeof close === "number" && close > 0;
      })
      .map((point) => ({ tick: point.tick, close: point[asset] as number, policyRate: point.policyRate ?? 0 }));
    return buildCandles({ seed, asset, startDate: startDate || "2026-01", points });
  }, [history, asset, seed, startDate]);

  const recorded = useMemo(() => {
    if (mode !== "backtest") return candles.map(() => null as number | null);
    return candles.map((candle) => {
      if (candle.bar !== 3) return null;
      const month = candle.date.slice(0, 7);
      const bundled = asset === "oil" || asset === "yield10y" || asset === "dollar" ? null : actualQuote(month)[asset];
      if (typeof bundled === "number" && bundled > 0) return bundled;
      if (asset === "nasdaq" || asset === "bitcoin") {
        const extra = localTape[month]?.[asset];
        if (typeof extra === "number" && extra > 0) return extra;
      }
      return null;
    });
  }, [candles, mode, asset, localTape]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const watch = new ResizeObserver(() => setWidth(Math.max(320, node.clientWidth)));
    watch.observe(node);
    setWidth(Math.max(320, node.clientWidth));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, HEIGHT);
    ctx.font = "11px JetBrains Mono, ui-monospace, monospace";
    if (!candles.length) {
      ctx.fillStyle = "rgba(232,234,237,0.55)";
      ctx.fillText("Waiting for the first month to close.", PAD_L, 40);
      return;
    }
    const plotH = HEIGHT - PAD_T - VOL_H - PAD_B;
    const plotW = width - PAD_L - PAD_R;
    let min = Infinity;
    let max = -Infinity;
    for (const candle of candles) {
      min = Math.min(min, candle.low);
      max = Math.max(max, candle.high);
    }
    for (const value of recorded) {
      if (value != null) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    const pad = (max - min || max * 0.04 || 1) * 0.08;
    min -= pad;
    max += pad;
    const yOf = (value: number) => PAD_T + (1 - (value - min) / (max - min)) * plotH;
    const slot = plotW / candles.length;
    const xOf = (index: number) => PAD_L + slot * index + slot / 2;
    const bodyW = Math.max(1.4, Math.min(10, slot * 0.62));

    ctx.strokeStyle = "rgba(0,212,255,0.12)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(232,234,237,0.45)";
    for (let step = 0; step <= 4; step++) {
      const value = min + ((max - min) * step) / 4;
      const y = yOf(value);
      ctx.beginPath();
      ctx.moveTo(PAD_L, y);
      ctx.lineTo(width - PAD_R, y);
      ctx.stroke();
      ctx.fillText(formatPrice(value), 8, y + 4);
    }

    if (style === "line") {
      ctx.beginPath();
      ctx.strokeStyle = "#00d4ff";
      ctx.lineWidth = 1.8;
      candles.forEach((candle, index) => {
        const x = xOf(index);
        const y = yOf(candle.close);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    } else {
      candles.forEach((candle, index) => {
        const up = candle.close >= candle.open;
        ctx.strokeStyle = up ? "#3dffb0" : "#ff5d6c";
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 1;
        const x = xOf(index);
        ctx.beginPath();
        ctx.moveTo(x, yOf(candle.high));
        ctx.lineTo(x, yOf(candle.low));
        ctx.stroke();
        const top = Math.min(yOf(candle.open), yOf(candle.close));
        const height = Math.max(1, Math.abs(yOf(candle.close) - yOf(candle.open)));
        ctx.fillRect(x - bodyW / 2, top, bodyW, height);
      });
    }

    if (mode === "backtest") {
      ctx.beginPath();
      ctx.strokeStyle = "#ffb800";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3]);
      let pen = false;
      let lastIndex = -1;
      recorded.forEach((value, index) => {
        if (value == null) return;
        if (lastIndex >= 0 && index - lastIndex > 6) pen = false;
        const x = xOf(index);
        const y = yOf(value);
        if (!pen) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        pen = true;
        lastIndex = index;
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const firstOfTick = new Map<number, number>();
    candles.forEach((candle, index) => {
      if (!firstOfTick.has(candle.tick)) firstOfTick.set(candle.tick, index);
    });
    let labelX = -200;
    for (const event of events) {
      if (!MARKERS.has(event.type) || event.severity === "info") continue;
      const index = firstOfTick.get(event.tick);
      if (index == null) continue;
      const x = xOf(index);
      ctx.strokeStyle = event.type === "policy" ? "rgba(157,239,255,0.85)" : "rgba(255,184,0,0.8)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD_T);
      ctx.lineTo(x, PAD_T + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (x - labelX > 78) {
        ctx.fillStyle = event.type === "policy" ? "#9defff" : "#ffb800";
        ctx.fillText(event.type.toUpperCase(), x + 4, PAD_T + 12);
        labelX = x;
      }
    }

    const volTop = PAD_T + plotH + 10;
    const maxActivity = Math.max(...candles.map((candle) => candle.activity), 1e-9);
    const maxRate = Math.max(...candles.map((candle) => candle.policyRate), 0.01);
    candles.forEach((candle, index) => {
      const up = candle.close >= candle.open;
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = up ? "#3dffb0" : "#ff5d6c";
      const height = (candle.activity / maxActivity) * (VOL_H - 16);
      ctx.fillRect(xOf(index) - bodyW / 2, volTop + VOL_H - 6 - height, bodyW, height);
    });
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.strokeStyle = "#ffb800";
    ctx.lineWidth = 1.3;
    candles.forEach((candle, index) => {
      const y = volTop + VOL_H - 6 - (candle.policyRate / maxRate) * (VOL_H - 16);
      if (index === 0) ctx.moveTo(xOf(index), y);
      else ctx.lineTo(xOf(index), y);
    });
    ctx.stroke();
    ctx.fillStyle = "rgba(232,234,237,0.45)";
    ctx.fillText("ACTIVITY", PAD_L, volTop + 11);
    ctx.fillStyle = "#ffb800";
    ctx.fillText("POLICY RATE", PAD_L + 84, volTop + 11);

    ctx.fillStyle = "rgba(232,234,237,0.55)";
    let lastDate = -200;
    candles.forEach((candle, index) => {
      if (candle.bar !== 0) return;
      const x = xOf(index);
      if (x - lastDate < 88) return;
      ctx.fillText(candle.date.slice(0, 7), x - 24, HEIGHT - 8);
      lastDate = x;
    });

    if (hover != null && candles[hover]) {
      const x = xOf(hover);
      ctx.strokeStyle = "rgba(232,234,237,0.45)";
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(x, PAD_T);
      ctx.lineTo(x, PAD_T + plotH);
      ctx.moveTo(PAD_L, yOf(candles[hover].close));
      ctx.lineTo(width - PAD_R, yOf(candles[hover].close));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [candles, recorded, events, hover, mode, style, width]);

  const last = candles[candles.length - 1];
  const prev = candles.length > 1 ? candles[candles.length - 2] : undefined;
  const change = last && prev ? last.close / prev.close - 1 : 0;
  const hovered = hover != null ? candles[hover] : undefined;
  const hoveredPrev = hover != null && hover > 0 ? candles[hover - 1] : undefined;
  const hoveredChange = hovered && hoveredPrev ? hovered.close / hoveredPrev.close - 1 : 0;
  const tipLeft = hover == null ? 0 : PAD_L + ((width - PAD_L - PAD_R) / Math.max(1, candles.length)) * hover;
  const assetLabel = CHARTS.find((item) => item.id === asset)?.label ?? asset;
  const hasRecorded = recorded.some((value) => value != null);
  const tapeNote = tapeCaption(tapeSource, asset, hasRecorded);

  return (
    <section className="panel price-panel">
      <div className="price-head">
        <div className="segment" role="tablist" aria-label="Market">
          {CHARTS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={item.id === asset} className={item.id === asset ? "on" : ""} onClick={() => onAsset(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="segment">
          <button type="button" className={style === "candles" ? "on" : ""} onClick={() => setStyle("candles")}>Candles</button>
          <button type="button" className={style === "line" ? "on" : ""} onClick={() => setStyle("line")}>Line</button>
        </div>
      </div>
      <div className="price-quote">
        <strong>{assetLabel}</strong>
        <b className="num">{last ? formatPrice(last.close) : "—"}</b>
        <em className={change >= 0 ? "up" : "down"}>{last ? `${change >= 0 ? "+" : ""}${(change * 100).toFixed(2)}%` : ""}</em>
        {hasRecorded && <span className="recorded-key">Recorded close</span>}
      </div>
      {tapeNote && <p className="hint">{tapeNote}</p>}
      <div className="chart-stage" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: HEIGHT }}
          onMouseMove={(event) => {
            if (!candles.length) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const x = event.clientX - rect.left;
            if (x < PAD_L || x > rect.width - PAD_R) {
              setHover(null);
              return;
            }
            const slot = (rect.width - PAD_L - PAD_R) / candles.length;
            setHover(Math.min(candles.length - 1, Math.max(0, Math.floor((x - PAD_L) / slot))));
          }}
          onMouseLeave={() => setHover(null)}
        />
        {hovered && (
          <div className="tip price-tip" style={{ left: Math.min(tipLeft + 12, Math.max(8, width - 180)), top: 18 }}>
            <div>{hovered.date}</div>
            <div>O {formatPrice(hovered.open)}  H {formatPrice(hovered.high)}</div>
            <div>L {formatPrice(hovered.low)}  C {formatPrice(hovered.close)}</div>
            <div>{hoveredChange >= 0 ? "+" : ""}{(hoveredChange * 100).toFixed(2)}% · rate {(hovered.policyRate * 100).toFixed(2)}%</div>
          </div>
        )}
      </div>
      <p className="hint">
        Four weekly candles per simulated month. They open on the prior close and the last one lands on the month's price. Wicks and activity are seeded from this run, not exchange prints.
        {hasRecorded ? " The amber line is the recorded monthly close." : ""}
      </p>
    </section>
  );
}

function tapeCaption(source: string | undefined, asset: ChartId, hasRecorded: boolean): string | null {
  if (asset === "oil") return "Simulated oil index, 100 in a calm month. Not a recorded quote.";
  if (asset === "yield10y") return "Simulated 10-year yield, in percent. Policy rate plus term premium, inflation risk, and fiscal risk. Not a recorded quote.";
  if (asset === "dollar") return "Simulated trade-weighted dollar, 100 at the start. Not a recorded quote.";
  if (source === "index") return "Sandbox index, 100 at the start. Not a market quote.";
  if (source === "synthetic" || ((asset === "nasdaq" || asset === "bitcoin") && !hasRecorded && source !== "local")) {
    return "Synthetic path. This market is not in the bundled tape. npm run fetch-data downloads NASDAQ and Bitcoin onto this machine only.";
  }
  if (source === "shiller") return "Shiller S&P composite. Not an official S&P 500 close.";
  if (source === "world-bank") return asset === "gold" ? "World Bank Pink Sheet gold, USD per troy ounce." : "World Bank Pink Sheet silver, USD per troy ounce.";
  if (source === "local") return "Local tape from npm run fetch-data. It is not part of the public repo.";
  return null;
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const digits = value >= 1000 ? 0 : 2;
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
