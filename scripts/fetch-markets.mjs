/**
 * Download NASDAQ Composite and Bitcoin monthly closes into a gitignored file.
 *
 * This runs only when you ask for it (`npm run fetch-data`). The prices are for
 * this machine. Do not commit packages/engine/data/local-markets.json.
 *
 * Source: Yahoo Finance chart API, requested by the person who runs the script.
 * Yahoo's terms generally do not allow republishing the downloaded series.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, "../packages/engine/data/local-markets.json");

const SERIES = [
  { symbol: "^IXIC", field: "nasdaq" },
  { symbol: "BTC-USD", field: "bitcoin" },
];

async function monthlyCloses(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1mo&range=max`;
  const response = await fetch(url, {
    headers: { "user-agent": "polity-fetch-data" },
  });
  if (!response.ok) throw new Error(`${symbol} returned ${response.status}`);
  const body = await response.json();
  const result = body?.chart?.result?.[0];
  const stamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(stamps) || !Array.isArray(closes)) throw new Error(`${symbol} did not include monthly closes`);
  const byMonth = new Map();
  for (let i = 0; i < stamps.length; i++) {
    const close = closes[i];
    if (typeof close !== "number" || !(close > 0)) continue;
    const date = new Date(stamps[i] * 1000);
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    byMonth.set(month, Math.round(close * 100) / 100);
  }
  return byMonth;
}

const maps = {};
for (const series of SERIES) {
  maps[series.field] = await monthlyCloses(series.symbol);
  console.log(`${series.field}: ${maps[series.field].size} months`);
}

const months = [...new Set([...maps.nasdaq.keys(), ...maps.bitcoin.keys()])].sort();
const monthly = months.map((month) => ({
  d: month,
  nasdaq: maps.nasdaq.get(month) ?? null,
  bitcoin: maps.bitcoin.get(month) ?? null,
}));

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(
  outFile,
  JSON.stringify(
    {
      retrieved: new Date().toISOString(),
      notice: "Local download. Do not commit this file or republish the series.",
      monthly,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Wrote ${monthly.length} months to ${outFile}`);
