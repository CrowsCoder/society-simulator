import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installLocalTape } from "./markets.js";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data/local-markets.json");

export interface LocalTapeFile {
  monthly: { d: string; nasdaq?: number | null; bitcoin?: number | null }[];
}

/** Read the gitignored NASDAQ and Bitcoin file, if the user has fetched one. */
export function reloadLocalTape(): LocalTapeFile {
  if (!existsSync(file)) {
    installLocalTape([]);
    return { monthly: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as LocalTapeFile;
    const monthly = Array.isArray(parsed.monthly) ? parsed.monthly : [];
    installLocalTape(monthly);
    return { monthly };
  } catch {
    installLocalTape([]);
    return { monthly: [] };
  }
}

reloadLocalTape();
