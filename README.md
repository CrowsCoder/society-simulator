# Polity

Polity is a living society laboratory. You set the rules — government, taxes, welfare, resources, personality-scale starting conditions — and a population of individual people lives them out. It keeps running when you leave the page. When you want the verdict, it writes a report and will set two histories next to each other.

The code is released under the MIT license. Copyright (c) 2026 Jason Appleton. See [LICENSE](LICENSE).

Built for Jason Appleton (Crypto Crow).

## What you can do

- Pick a preset or set every dial: population, one of 20 governments, income tax (flat, progressive, or regressive), wealth, consumption, land-value and corporate taxes, a basic income, and the usual policy levers (wage floor, welfare, policing, speech, property, immigration, health, education, corruption).
- Add geography, a starting Gini, a technology level, and random or quiet history (pandemic, disaster, war, boom, recession).
- Run it for a fixed number of years, or leave it open-ended.
- Watch population, income, inequality, unemployment, crime, happiness, life expectancy, the budget, stability, protest, and a census of the people.
- Open any citizen. Each one has Big Five scores, one of the 16 MBTI types, an Enneagram type, needs, a job, a family, wealth, and a politics.
- Read a report: how the society changed from the start of the run to the end, section by section. Download it as Markdown, HTML, or JSON, or print it.
- Save every run and compare two or more, ideally with the same seed.
- Choose a run mode. **Sandbox** is a fictional society. **Backtest** replays a historical episode (2008, the 1970s oil shock, Weimar-style hyperinflation, COVID 2020, the 2018 corporate-tax cut) and scores the sim against the bundled record. **Forward** starts from a country preset calibrated to a real date and projects society and five markets, with a Monte Carlo range.
- Watch S&P 500, NASDAQ, gold, silver, and Bitcoin on a candlestick chart. The sim stores one price a month; the chart draws four weekly candles that bridge that close, from the seed, so the same run always redraws the same bars. A sandbox starts every market at 100. A forward or backtest run starts S&P from Robert Shiller's composite and gold and silver from the World Bank Pink Sheet. NASDAQ and Bitcoin stay on a labeled synthetic path unless you download a local tape.
- Trigger a pandemic, drought, war, crash, or technology breakthrough on a live world, or leave a policy change to phase in over several months.

The catalog has **68 jobs** plus unemployment, retirement, schooling, and childhood. Governments cover direct and representative democracy, parliamentary and presidential systems, federal republics, constitutional and absolute monarchy, dictatorship, junta, oligarchy, theocracy, technocracy, AI technocracy, communism, democratic socialism, anarchy, one-party rule, chiefdom, corporatism, minarchy, and confederation.

AI is a block of settings: capability and how fast it improves, adoption, automation versus augmentation across the jobs, regulation, safety, who owns the compute, an AI dividend, and an AI tax. At zero capability the society ignores them. From the live dashboard you can change those settings mid-run, or trigger an AI breakthrough or an AI incident. AI technocracy is the government in which the models draft policy and a human oversight slider is the veto.

## Run it

Requires Node.js 22 or newer.

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The API listens on port 8787, or on `PORT` if you set it. Societies are written to `data/worlds/` and resume after a restart. The bundled Shiller and World Bank tape is in the repo, so a run does not need the network.

S&P 500 is a trademark of S&P Dow Jones Indices LLC. NASDAQ is a trademark of Nasdaq, Inc. Polity is not affiliated with, sponsored, or endorsed by either. The bundled equity series is Robert Shiller's monthly composite, not the official index close.

To put NASDAQ and Bitcoin on a recorded path, on your own machine:

```bash
npm run fetch-data
```

That writes `packages/engine/data/local-markets.json`, which is gitignored. Restart the server, or create the world after the file exists. Do not commit that file. Without it, those two markets still run: the chart says the path is synthetic, and a backtest does not draw a recorded overlay for them.

![Launch screen](docs/screenshots/setup.png)

![Live society](docs/screenshots/dashboard.png)

![Report](docs/screenshots/report.png)

`npm start` serves the built interface and the API on one port (default 8787):

```bash
npm run build
npm start
```

A headless sample, printed in the terminal:

```bash
npm run demo
```

## How a month works

One tick is one month. The engine is deterministic: the same seed and the same settings reproduce the same history. Rules and magic numbers live in [`packages/engine/src/balance.ts`](packages/engine/src/balance.ts). The model is described in [MODEL.md](MODEL.md).

People age, study, work, spend, save, marry, have children, move, protest, vote, commit crime, get sick, and die. Firms earn a return on capital. Prices move when a sector is short or glutted. The treasury taxes, pays, borrows, and can be forced into austerity or default. If you allow it, a government can fall.

This is a stylized causal model for comparing settings. It is not a forecast, and the asset paths are not a trading system.

## Real data, and what it is not

Country presets (United States 2026 and 2007, Germany, Japan, and Brazil 2024) set age structure, a typical education level, tax rates, and inequality from published sources. The committed monthly tape is Robert Shiller's S&P composite plus World Bank gold and silver. NASDAQ and Bitcoin are simulated without a recorded history until `npm run fetch-data`. Sources and vintages are in [`packages/engine/data/SOURCES.md`](packages/engine/data/SOURCES.md). The committed files are enough to run offline.

A backtest score is `100 * exp(-mean error)`. Asset paths are rebased to 100 at the window start and compared in log space to the tape. Unemployment and CPI-U anchors are scored where the scenario stores them. The hyperinflation episode pushes the price level with an imposed money impulse and leaves inflation out of the score, because the agent model is not a Weimar price index.

Monte Carlo draws up to 50 seeds. Each path uses at most 220 people so a fan chart stays computable. The bands are a range for this model, not a confidence interval for the real economy. Wealth inequality in the presets is compressed relative to the Survey of Consumer Finances. A 2026 preset carries 2023–2025 statistical vintages forward to the start date. Prices are monthly, not daily.

Households can pool part of a couple's pay, and beliefs can spread along neighbor links. Both are on for the country presets and the historical scenarios, and off for a blank sandbox, so older saved settings keep their old path.

## The look

The interface is a dark command center: glass panels, a cyan readout, a ticker for the five assets, and an orthographic globe of the census. The globe is drawn in the app. It is not a satellite photograph and it does not reuse anyone else's map tiles.

## Deploy

### Docker

```bash
docker build -t polity .
docker run -p 8787:8787 -v polity-data:/data polity
```

The image builds the web app and runs the server. `DATA_DIR` defaults to `/data` in the image; the command above keeps saved societies on a volume.

### A VM or a PaaS

Set `PORT` and `DATA_DIR`. The process is a single Node server; it must stay up, because the societies advance in that process. A platform that sleeps the process will pause every world until it wakes. Point the start command at:

```bash
npm run build && npm start
```

Give it a persistent disk mounted at `DATA_DIR`.

## Tests

```bash
npm test
```

The suite checks the job and personality catalogs, determinism (including save and resume), sane bounds, elections, the direction of tax, crime, healthcare, and business formation, market sensitivities, and that a report and a comparison can be built.

## Layout

- `packages/engine` — the simulation, the catalogs, the report, and the comparison
- `apps/server` — the loop, JSON persistence, HTTP, and websockets
- `apps/web` — the launch screen, the live view, the census, the report, and comparison
