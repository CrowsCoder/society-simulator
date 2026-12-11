import { useMemo, useState } from "react";

interface Series {
  name: string;
  color: string;
  values: number[];
}

export function LineChart({ series, height = 168 }: { series: Series[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 640;
  const pad = 8;
  const prepared = useMemo(() => {
    const longest = Math.max(1, ...series.map((item) => item.values.length));
    let min = Infinity;
    let max = -Infinity;
    for (const item of series) {
      for (const value of item.values) {
        if (!Number.isFinite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    if (!Number.isFinite(min) || min === max) {
      min = 0;
      max = 1;
    }
    const span = max - min || 1;
    const paths = series.map((item) => {
      const d = item.values
        .map((value, index) => {
          const x = pad + (index / Math.max(1, item.values.length - 1)) * (width - pad * 2);
          const y = pad + (1 - (value - min) / span) * (height - pad * 2);
          return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      return { ...item, d };
    });
    return { paths, min, max, longest };
  }, [series, height]);

  const index = hover == null ? null : Math.round((hover / width) * Math.max(0, (prepared.longest - 1)));

  return (
    <div style={{ position: "relative" }}>
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setHover(((event.clientX - rect.left) / rect.width) * width);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={pad} x2={width - pad} y1={pad + g * (height - pad * 2)} y2={pad + g * (height - pad * 2)} stroke="rgba(0,212,255,0.12)" />
        ))}
        {prepared.paths.map((item) => (
          <path key={item.name} d={item.d} fill="none" stroke={item.color} strokeWidth="2.2" />
        ))}
        {index != null && (
          <line x1={pad + (index / Math.max(1, prepared.longest - 1)) * (width - pad * 2)} x2={pad + (index / Math.max(1, prepared.longest - 1)) * (width - pad * 2)} y1={pad} y2={height - pad} stroke="rgba(235,230,214,0.35)" />
        )}
      </svg>
      {index != null && (
        <div className="tip" style={{ left: 8, top: 8 }}>
          {prepared.paths.map((item) => (
            <div key={item.name}>
              {item.name} {Number.isFinite(item.values[index] ?? NaN) ? item.values[index]!.toFixed(2) : "—"}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field slider">
      <span className="slider-top">
        <span>{label}</span>
        <b className="num">{format(value)}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}
