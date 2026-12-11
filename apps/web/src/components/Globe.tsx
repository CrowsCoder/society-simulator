import { useEffect, useRef } from "react";
import { getMosaic } from "../api";

/** Orthographic globe. Citizen dots are the society; color is trade, brightness is mood. */
export function Globe({ worldId }: { worldId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let timer = 0;
    const draw = async () => {
      const canvas = ref.current;
      if (!canvas) return;
      const mosaic = await getMosaic(worldId).catch(() => null);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.48;
      const r = Math.min(w, h) * 0.38;
      const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.1, cx, cy, r);
      g.addColorStop(0, "#1a4c66");
      g.addColorStop(0.45, "#0c3048");
      g.addColorStop(1, "#071018");
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(0, 212, 255, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = "rgba(157, 239, 255, 0.18)";
      ctx.lineWidth = 0.6;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        const y = cy + (lat / 90) * r * 0.92;
        ctx.ellipse(cx, y, r * Math.cos((lat * Math.PI) / 180) * 0.98, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let lon = -120; lon <= 120; lon += 30) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.abs(Math.sin((lon * Math.PI) / 180)) * r, r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const cells = mosaic?.cells ?? [];
      const colors = ["#e2b15a", "#d07a4a", "#7ec8c3", "#9defff", "#8dffc1", "#ffb800", "#ff8f8f"];
      cells.forEach((cell, index) => {
        const lon = ((cell.id * 47) % 360) - 180;
        const lat = (((cell.id * 13) % 140) - 70) * 0.85;
        const phi = (lon * Math.PI) / 180;
        const theta = (lat * Math.PI) / 180;
        if (Math.cos(phi) < 0) return;
        const x = cx + r * Math.sin(phi) * Math.cos(theta) * 0.98;
        const y = cy - r * Math.sin(theta) * 0.98;
        ctx.globalAlpha = 0.45 + (cell.h / 100) * 0.55;
        ctx.fillStyle = colors[Math.abs(cell.s) % colors.length] ?? "#9defff";
        ctx.fillRect(x, y, index % 9 === 0 ? 2.4 : 1.6, index % 9 === 0 ? 2.4 : 1.6);
      });
      ctx.restore();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = "rgba(157, 239, 255, 0.75)";
      ctx.font = "11px JetBrains Mono, ui-monospace, monospace";
      ctx.fillText("CENSUS  ·  ORTHOGRAPHIC", 16, h - 18);
    };
    void draw();
    timer = window.setInterval(() => void draw(), 1600);
    return () => window.clearInterval(timer);
  }, [worldId]);

  return (
    <div className="globe-wrap">
      <canvas ref={ref} width={900} height={520} />
    </div>
  );
}
