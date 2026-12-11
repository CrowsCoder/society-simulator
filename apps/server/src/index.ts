import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import {
  buildReport,
  clockOf,
  createWorld,
  describeCitizen,
  governmentById,
  jobTitle,
  reportToMarkdown,
  sanitizeConfig,
  snapshot,
  step,
  reloadLocalTape,
  compareRuns,
  injectShock,
  applyLivePolicy,
  applyAiSettings,
  runMonteCarlo,
  sensitivity,
  JOB_BY_ID,
  SECTORS,
} from "@polity/engine";
import type { HistoryPoint, SimEvent, SimState } from "@polity/engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(repoRoot, "data");
const worldsDir = path.join(dataDir, "worlds");
const webDist = path.join(repoRoot, "apps/web/dist");
const port = Number(process.env.PORT ?? 8787);
const SPEEDS = [0, 1, 4, 12, 60, 500];

interface WorldRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  speed: number;
  runToEnd: boolean;
  state: SimState;
  history: HistoryPoint[];
  events: SimEvent[];
  nextAt: number;
  dirty: boolean;
  forecast?: unknown;
  reportEnsemble?: {
    seeds: number;
    months: number;
    population: number;
    rows: { metric: string; p10: number; p50: number; p90: number }[];
  };
}

const worlds = new Map<string, WorldRecord>();
const sockets = new Map<string, Set<WebSocket>>();

function uid(): string {
  return `pol_${randomBytes(6).toString("hex")}`;
}

function summary(world: WorldRecord) {
  const macro = world.state.macro;
  return {
    id: world.id,
    name: world.state.config.name,
    createdAt: world.createdAt,
    updatedAt: world.updatedAt,
    status: world.state.status,
    speed: world.speed,
    runToEnd: world.runToEnd,
    seed: world.state.config.seed,
    mode: world.state.config.mode ?? "sandbox",
    startDate: world.state.config.startDate ?? "2026-01",
    scenarioId: world.state.config.scenarioId ?? null,
    openEnded: world.state.config.openEnded,
    years: world.state.config.years,
    government: world.state.government,
    governmentName: governmentById(world.state.government).name,
    leaderName: world.state.leaderName,
    leaderTitle: world.state.leaderTitle,
    incumbent: world.state.incumbent,
    tick: world.state.tick,
    clock: clockOf(world.state.tick),
    shocks: world.state.shocks,
    austerity: world.state.austerityMonths > 0,
    population: macro.population,
    gdpIndex: macro.gdpIndex,
    gini: macro.gini,
    unemployment: macro.unemployment,
    happiness: macro.happiness,
    health: macro.health,
    lifeExpectancy: macro.lifeExpectancy,
    crimeRate: macro.crimeRate,
    debtToGdp: macro.debtToGdp,
    stability: macro.stability,
    approval: macro.approval,
    protest: macro.protest,
    inflationAnnual: macro.inflationAnnual,
    technology: macro.technology,
    businesses: macro.businesses,
    housingCost: macro.housingCost,
    medianWage: macro.medianWage,
    sp500: macro.sp500,
    nasdaq: macro.nasdaq,
    gold: macro.gold,
    silver: macro.silver,
    bitcoin: macro.bitcoin,
    policyRate: macro.policyRate,
    marketSources: world.state.finance?.sources ?? null,
    aiCapability: world.state.ai?.capability ?? 0,
    aiAdoption: world.state.ai?.adoption ?? 0,
    aiTrust: world.state.ai?.trust ?? 62,
    aiDisplacement: world.state.ai?.displacement ?? 0,
    aiProductivity: world.state.ai?.productivity ?? 1,
    ai: world.state.config.ai ?? null,
    births: world.state.totals.births,
    deaths: world.state.totals.deaths,
    mobility: macro.mobility,
    shortage: macro.shortage,
  };
}

async function ensureDirs(): Promise<void> {
  await mkdir(worldsDir, { recursive: true });
}

async function persist(world: WorldRecord): Promise<void> {
  world.updatedAt = new Date().toISOString();
  const file = path.join(worldsDir, `${world.id}.json`);
  const body = JSON.stringify({
    id: world.id,
    createdAt: world.createdAt,
    updatedAt: world.updatedAt,
    speed: world.speed,
    runToEnd: world.runToEnd,
    state: world.state,
    history: world.history,
    events: world.events,
  });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, file);
  world.dirty = false;
}

async function loadAll(): Promise<void> {
  await ensureDirs();
  const files = await readdir(worldsDir);
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    try {
      const raw = JSON.parse(await readFile(path.join(worldsDir, file), "utf8")) as WorldRecord;
      if (!raw?.state || !raw.id) continue;
      raw.nextAt = Date.now() + 400;
      raw.dirty = false;
      if (raw.state.status === "running" && raw.speed == null) raw.speed = 2;
      worlds.set(raw.id, raw);
    } catch (error) {
      console.error("Skipping unreadable world", file, error);
    }
  }
}

function broadcast(id: string, payload: unknown): void {
  const group = sockets.get(id);
  if (!group?.size) return;
  const text = JSON.stringify(payload);
  for (const socket of group) {
    if (socket.readyState === socket.OPEN) socket.send(text);
  }
}

function advance(world: WorldRecord, count: number): void {
  const fresh: SimEvent[] = [];
  const points: HistoryPoint[] = [];
  for (let i = 0; i < count; i++) {
    if (world.state.status !== "running") break;
    fresh.push(...step(world.state));
    points.push(snapshot(world.state));
  }
  if (!points.length) return;
  world.history.push(...points);
  world.events.push(...fresh);
  if (world.history.length > 8000) {
    world.history = world.history.filter((_, index) => index % 2 === 0 || index > world.history.length - 1200);
  }
  if (world.events.length > 4000) world.events = world.events.slice(-2500);
  world.dirty = true;
  if (world.state.status === "completed") world.runToEnd = false;
  broadcast(world.id, { type: "tick", summary: summary(world), points, events: fresh.slice(-40) });
}

function loop(): void {
  const now = Date.now();
  let budget = 50;
  for (const world of worlds.values()) {
    if (budget <= 0) break;
    if (world.state.status !== "running") continue;
    if (world.runToEnd) {
      const n = Math.min(40, budget);
      advance(world, n);
      budget -= n;
      continue;
    }
    const rate = SPEEDS[world.speed] ?? 0;
    if (rate <= 0 || now < world.nextAt) continue;
    const slice = Math.max(1, Math.round(rate / 8));
    const n = Math.min(slice, budget, 24);
    advance(world, n);
    budget -= n;
    world.nextAt = now + Math.max(40, Math.round((n / rate) * 1000));
  }
  setTimeout(loop, 40);
}

async function flushDirty(): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const world of worlds.values()) if (world.dirty) jobs.push(persist(world).catch((error) => console.error(error)));
  await Promise.all(jobs);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json"): void {
  const payload = type === "application/json" ? JSON.stringify(body) : String(body);
  res.writeHead(status, {
    "content-type": type.includes("json") ? "application/json; charset=utf-8" : type,
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  });
  res.end(payload);
}

function reportFor(world: WorldRecord, url: URL) {
  const fromRaw = url.searchParams.get("from");
  const toRaw = url.searchParams.get("to");
  const fromTick = fromRaw == null ? undefined : Number(fromRaw);
  const toTick = toRaw == null ? undefined : Number(toRaw);
  let monteCarlo: NonNullable<WorldRecord["reportEnsemble"]> | null = null;
  if (world.state.config.mode !== "backtest") {
    if (!world.reportEnsemble) {
      const fan = runMonteCarlo(world.state.config, { seeds: 6, months: 12 });
      world.reportEnsemble = {
        seeds: fan.seeds.length,
        months: fan.months,
        population: fan.population,
        rows: fan.end,
      };
    }
    monteCarlo = world.reportEnsemble;
  }
  return buildReport(world.state, world.history, world.events, {
    fromTick: Number.isFinite(fromTick) ? fromTick : undefined,
    toTick: Number.isFinite(toTick) ? toTick : undefined,
    monteCarlo: monteCarlo ?? null,
  });
}

function reportHtml(report: ReturnType<typeof buildReport>): string {
  const esc = (value: string) => value.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] ?? char);
  const sections = report.sections
    .map((section) => {
      const rows = section.metrics
        .map((row) => `<tr><td>${esc(row.label)}</td><td>${row.start}</td><td>${row.end}</td></tr>`)
        .join("");
      const table = rows ? `<table><thead><tr><th>Measure</th><th>Start</th><th>End</th></tr></thead><tbody>${rows}</tbody></table>` : "";
      return `<section><h2>${esc(section.title)}</h2><p>${esc(section.narrative)}</p>${table}</section>`;
    })
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(report.title)}</title><style>body{font:16px Georgia,serif;max-width:760px;margin:40px auto;color:#111;line-height:1.45}table{border-collapse:collapse;width:100%;margin:8px 0 16px}td,th{border-bottom:1px solid #ccc;text-align:left;padding:4px 6px}h1{font-size:32px}</style></head><body><h1>${esc(report.society)}</h1><p><strong>${esc(report.verdict)}</strong></p><p>${esc(report.summary)}</p>${sections}</body></html>`;
}

function mosaic(state: SimState) {
  const alive = state.agents.filter((agent) => agent.alive);
  const stride = Math.max(1, Math.ceil(alive.length / 720));
  const cells = [];
  for (let i = 0; i < alive.length; i += stride) {
    const agent = alive[i]!;
    const sector = JOB_BY_ID[agent.job] ? SECTORS.indexOf(JOB_BY_ID[agent.job]!.sector) : -1;
    cells.push({ id: agent.id, h: Math.round(agent.happiness), s: sector, w: agent.wealth > 0 ? 1 : 0 });
  }
  return cells;
}

function citizenView(state: SimState, id: number) {
  const agent = state.agents.find((item) => item.id === id);
  if (!agent) return null;
  const spouse = agent.spouseId != null ? state.agents.find((item) => item.id === agent.spouseId) : undefined;
  const children = state.agents.filter((item) => item.parentIds.includes(agent.id)).slice(0, 12);
  const parents = agent.parentIds
    .map((parentId) => state.agents.find((item) => item.id === parentId))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  return {
    agent,
    title: jobTitle(agent.job),
    lines: describeCitizen(agent),
    spouse: spouse ? { id: spouse.id, name: spouse.name, alive: spouse.alive } : null,
    children: children.map((child) => ({ id: child.id, name: child.name, alive: child.alive })),
    parents: parents.map((parent) => ({ id: parent.id, name: parent.name, alive: parent.alive })),
  };
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
      "access-control-allow-headers": "content-type",
    });
    res.end();
    return;
  }

  if (url.pathname === "/api/markets/local" && req.method === "GET") {
    send(res, 200, reloadLocalTape());
    return;
  }

  if (url.pathname === "/api/health") {
    send(res, 200, { ok: true, worlds: worlds.size });
    return;
  }

  if (url.pathname === "/api/worlds" && req.method === "GET") {
    const list = [...worlds.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map(summary);
    send(res, 200, { worlds: list });
    return;
  }

  if (url.pathname === "/api/worlds" && req.method === "POST") {
    const raw = JSON.parse(await readBody(req) || "{}") as unknown;
    const config = sanitizeConfig(raw);
    const state = createWorld(config);
    const now = new Date().toISOString();
    const world: WorldRecord = {
      id: uid(),
      createdAt: now,
      updatedAt: now,
      speed: 2,
      runToEnd: false,
      state,
      history: [snapshot(state)],
      events: [...state.recentEvents],
      nextAt: Date.now() + 200,
      dirty: true,
    };
    worlds.set(world.id, world);
    await persist(world);
    send(res, 201, summary(world));
    return;
  }

  const worldMatch = url.pathname.match(/^\/api\/worlds\/([^/]+)(.*)$/);
  if (worldMatch) {
    const id = decodeURIComponent(worldMatch[1] ?? "");
    const rest = worldMatch[2] ?? "";
    const world = worlds.get(id);
    if (!world) {
      send(res, 404, { error: "No society with that id." });
      return;
    }
    if (rest === "" && req.method === "GET") {
      send(res, 200, { summary: summary(world), recentEvents: world.events.slice(-40) });
      return;
    }
    if (rest === "" && req.method === "DELETE") {
      worlds.delete(id);
      await rm(path.join(worldsDir, `${id}.json`), { force: true });
      broadcast(id, { type: "deleted" });
      send(res, 200, { ok: true });
      return;
    }
    if (rest === "/control" && req.method === "POST") {
      const body = JSON.parse(await readBody(req) || "{}") as {
        action?: string;
        speed?: number;
        kind?: string;
        lag?: number;
        policies?: Record<string, number>;
        taxation?: Record<string, number>;
        ai?: Record<string, number>;
      };
      if (body.action === "pause") {
        world.speed = 0;
        if (world.state.status === "running") world.state.status = "paused";
        world.runToEnd = false;
      } else if (body.action === "resume") {
        if (world.state.status === "paused") world.state.status = "running";
        if (world.speed === 0) world.speed = 2;
        world.nextAt = Date.now();
      } else if (body.action === "speed") {
        world.speed = Math.max(0, Math.min(5, Math.round(body.speed ?? 2)));
        if (world.speed === 0 && world.state.status === "running") world.state.status = "paused";
        if (world.speed > 0 && world.state.status === "paused") world.state.status = "running";
        world.nextAt = Date.now();
      } else if (body.action === "toEnd") {
        if (world.state.status === "completed" && !world.state.pastEnd && !world.state.config.openEnded) {
          send(res, 200, summary(world));
          return;
        }
        if (world.state.status !== "running") world.state.status = "running";
        world.runToEnd = true;
        world.speed = 5;
        world.nextAt = Date.now();
      } else if (body.action === "shock" && body.kind) {
        injectShock(world.state, body.kind as "pandemic", body.speed ? body.speed / 5 : 0.7);
        if (world.state.status === "paused") world.state.status = "running";
        if (world.speed === 0) world.speed = 2;
        world.nextAt = Date.now();
      } else if (body.action === "ai" && body.ai) {
        applyAiSettings(world.state, body.ai);
      } else if (body.action === "policy") {
        applyLivePolicy(world.state, {
          policies: body.policies as never,
          taxation: body.taxation as never,
        }, body.lag ?? 6);
      } else if (body.action === "continue") {
        world.state.pastEnd = true;
        world.state.status = "running";
        if (world.speed === 0) world.speed = 2;
        world.runToEnd = false;
        world.nextAt = Date.now();
      }
      world.dirty = true;
      broadcast(id, { type: "control", summary: summary(world) });
      send(res, 200, summary(world));
      return;
    }
    if (rest === "/history" && req.method === "GET") {
      send(res, 200, { history: world.history });
      return;
    }
    if (rest === "/events" && req.method === "GET") {
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 80)));
      const merged = [...world.events];
      const seen = new Set(merged.map((event) => event.id));
      for (const event of world.state.recentEvents) {
        if (!seen.has(event.id)) merged.push(event);
      }
      merged.sort((a, b) => a.tick - b.tick || a.id - b.id);
      send(res, 200, { events: merged.slice(-limit) });
      return;
    }
    if (rest === "/mosaic" && req.method === "GET") {
      send(res, 200, { cells: mosaic(world.state) });
      return;
    }
    if (rest === "/citizens" && req.method === "GET") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      const job = url.searchParams.get("job") ?? "";
      const mbti = url.searchParams.get("mbti") ?? "";
      const enneagram = url.searchParams.get("enneagram") ?? "";
      const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
      const pageSize = 40;
      let rows = world.state.agents.filter((agent) => agent.alive || agent.emigrated);
      if (q) rows = rows.filter((agent) => agent.name.toLowerCase().includes(q) || String(agent.id) === q);
      if (job) rows = rows.filter((agent) => agent.job === job);
      if (mbti) rows = rows.filter((agent) => agent.mbti === mbti);
      if (enneagram) rows = rows.filter((agent) => String(agent.enneagram) === enneagram);
      const sort = url.searchParams.get("sort") ?? "wealth";
      rows = rows.slice().sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name);
        if (sort === "age") return b.ageMonths - a.ageMonths;
        if (sort === "happiness") return b.happiness - a.happiness;
        return b.wealth - a.wealth;
      });
      const start = (page - 1) * pageSize;
      send(res, 200, {
        total: rows.length,
        page,
        pageSize,
        citizens: rows.slice(start, start + pageSize).map((agent) => ({
          id: agent.id,
          name: agent.name,
          alive: agent.alive,
          emigrated: agent.emigrated,
          age: Math.floor(agent.ageMonths / 12),
          job: agent.job,
          title: jobTitle(agent.job),
          mbti: agent.mbti,
          enneagram: agent.enneagram,
          wealth: agent.wealth,
          happiness: agent.happiness,
          health: agent.health,
          region: agent.region,
        })),
      });
      return;
    }
    const citizenMatch = rest.match(/^\/citizens\/(\d+)$/);
    if (citizenMatch && req.method === "GET") {
      const view = citizenView(world.state, Number(citizenMatch[1]));
      if (!view) {
        send(res, 404, { error: "No citizen with that id." });
        return;
      }
      send(res, 200, view);
      return;
    }
    if (rest === "/forecast" && req.method === "GET") {
      const seeds = Math.min(50, Math.max(4, Number(url.searchParams.get("seeds") ?? 12)));
      const months = Math.min(96, Math.max(6, Number(url.searchParams.get("months") ?? 36)));
      if (!world.forecast) {
        world.forecast = {
          fan: runMonteCarlo(world.state.config, { seeds, months }),
          drivers: sensitivity({ ...world.state.config, population: Math.min(40, world.state.config.population), years: 2 }),
        };
      }
      send(res, 200, world.forecast);
      return;
    }
    if (rest === "/report" && req.method === "GET") {
      send(res, 200, reportFor(world, url));
      return;
    }
    if (rest === "/report.md" && req.method === "GET") {
      const markdown = reportToMarkdown(reportFor(world, url));
      send(res, 200, markdown, "text/markdown; charset=utf-8");
      return;
    }
    if (rest === "/report.html" && req.method === "GET") {
      send(res, 200, reportHtml(reportFor(world, url)), "text/html; charset=utf-8");
      return;
    }
  }

  if (url.pathname === "/api/compare" && req.method === "GET") {
    const ids = (url.searchParams.get("ids") ?? "").split(",").map((item) => item.trim()).filter(Boolean).slice(0, 4);
    const picked = ids.map((id) => worlds.get(id)).filter((item): item is WorldRecord => Boolean(item));
    if (picked.length < 2) {
      send(res, 400, { error: "Choose at least two saved societies." });
      return;
    }
    const comparison = compareRuns(
      picked.map((world) => ({
        name: world.state.config.name,
        config: world.state.config,
        history: world.history,
        report: buildReport(world.state, world.history, world.events),
      })),
    );
    send(res, 200, {
      comparison,
      runs: picked.map((world) => ({
        id: world.id,
        name: world.state.config.name,
        history: world.history.filter((_, index) => index % Math.ceil(world.history.length / 240) === 0),
      })),
    });
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    send(res, 404, { error: "Not found." });
    return;
  }

  await serveStatic(url.pathname, res);
}

const CONTENT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

async function serveStatic(pathname: string, res: ServerResponse): Promise<void> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(webDist, requested));
  if (!filePath.startsWith(webDist)) {
    send(res, 403, { error: "Forbidden" });
    return;
  }
  try {
    const data = await readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, { "content-type": CONTENT[ext] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    try {
      const html = await readFile(path.join(webDist, "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    } catch {
      send(res, 200, {
        message: "Polity server is up. The web build is not in apps/web/dist yet. Use npm run dev for the interface.",
      });
    }
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) send(res, 500, { error: "The server failed while handling that request." });
  });
});

const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const id = url.searchParams.get("id") ?? "";
    if (!worlds.has(id)) {
      ws.close(4004, "unknown world");
      return;
    }
    let group = sockets.get(id);
    if (!group) {
      group = new Set();
      sockets.set(id, group);
    }
    group.add(ws);
    ws.send(JSON.stringify({ type: "hello", summary: summary(worlds.get(id)!) }));
    ws.on("close", () => group?.delete(ws));
  });
});

await loadAll();
loop();
setInterval(() => {
  void flushDirty();
}, 2000);
server.listen(port, "0.0.0.0", () => {
  console.log(`Polity listening on http://0.0.0.0:${port}`);
  console.log(`Worlds stored in ${worldsDir}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void flushDirty().finally(() => process.exit(0));
  });
}
