export function num(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function pct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function marks(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 10_000) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(abs).toLocaleString("en-US")}`;
}

export const REGION = ["Capital", "Heartland", "Frontier"];

export const SECTOR_COLOR = [
  "#c4a15a",
  "#a98455",
  "#d07a4a",
  "#c98b62",
  "#7ea0b8",
  "#6f93a8",
  "#d08b7a",
  "#e2a85a",
  "#8fbf7a",
  "#9aa7c7",
  "#7ec8c3",
  "#8eb0d4",
  "#d2c38a",
  "#e07a7a",
  "#c7b59a",
  "#8aa0c8",
  "#a37d6a",
  "#d4a0c0",
  "#b7a48a",
  "#cbb98a",
];
