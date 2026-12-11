# Bundled data

The simulator reads these files offline. Nothing here is a forecast product. Figures are published statistics, carried forward when a 2026 vintage does not exist yet, and the presets say so.

## Markets — `markets.json`

Monthly levels shipped in the repo, retrieved 2026-12-11. NASDAQ and Bitcoin are not in this file.

| Series | What it is | Source | Licence | Coverage in this file |
| --- | --- | --- | --- | --- |
| S&P composite | Robert Shiller's nominal monthly price, column P | [U.S. Stock Markets 1871–Present](https://shillerdata.com/), via the [`datasets/s-and-p-500`](https://github.com/datasets/s-and-p-500) CSV | Shiller publishes the workbook for download. The CSV packaging is [ODC-PDDL-1.0](https://opendatacommons.org/licenses/pddl/). | 1968-01 through 2026-12 |
| Gold | USD per troy ounce, monthly | [World Bank Pink Sheet](https://www.worldbank.org/en/research/commodity-markets), via [`datasets/gold-prices`](https://github.com/datasets/gold-prices) | Dataset dedication is ODC-PDDL-1.0. The World Bank series is available under its [CC BY 4.0 data terms](https://datacatalog.worldbank.org/public-licenses). Years before 1960 in the upstream file repeat Timothy Green's annual average. | 1968-01 through the latest Pink Sheet month stored here |
| Silver | USD per troy ounce, monthly average | World Bank Pink Sheet, UK silver 99.9% refined, via [`datasets/silver-prices`](https://github.com/datasets/silver-prices) | World Bank default licence, CC BY 4.0. Attribute the World Bank. | 1968-01 through the latest Pink Sheet month stored here |

A missing month is null. The engine walks back to the previous printed price when it needs a starting level. These are not intradaily bars, and they are not investment advice.

S&P 500 is a trademark of S&P Dow Jones Indices LLC. NASDAQ is a trademark of Nasdaq, Inc. This project is not affiliated with, sponsored, or endorsed by either. The bundled equity number is Shiller's composite, not the official S&P 500 close.

## NASDAQ and Bitcoin — not bundled

Yahoo Finance monthly closes were removed. Those series are not redistributed here. `npm run fetch-data` (`scripts/fetch-markets.mjs`) downloads NASDAQ Composite (`^IXIC`) and Bitcoin (`BTC-USD`) from the Yahoo chart API **when you run it**, and writes `packages/engine/data/local-markets.json`. That path is gitignored. Running the script is your own request to Yahoo; do not commit the file or republish the download.

Until that file exists, forward and backtest runs still price NASDAQ and Bitcoin, starting at 100, and the chart labels the path synthetic. A backtest does not overlay a recorded line for either asset. Sandbox mode never needs the file: every market starts at 100.

## People and the state

Country presets in `src/calibration.ts` use published summary distributions, not microdata.

- **Age.** United States shares follow the Census Bureau's population estimates (about 22% under 18, 61% ages 18–64, 17% 65 and older in the 2023–2024 vintages). Japan’s older share follows the Statistics Bureau of Japan (about 29% aged 65+). Germany and Brazil use UN World Population Prospects 2024 rounded age shares.
- **Work and pay.** Unemployment levels cited in the presets are BLS CPS (United States), Destatis / Eurostat (Germany), the Japan Labour Force Survey, and IBGE (Brazil), using 2024 readings. The model does not reproduce a monthly BLS table. It uses those rates as the society you are trying to resemble.
- **Wealth.** The U.S. Survey of Consumer Finances (2022) wealth Gini is about 0.83. This model’s wealth Gini is a simplified adult-wealth statistic, so the U.S. preset starts at 0.70 and says it is compressed relative to the SCF.
- **Taxes and the budget.** U.S. corporate 21% and a progressive income tax follow the Internal Revenue Code after the 2017 act. Germany’s VAT near 19% follows the UStG standard rate. These are headline settings, not a full tax code.
- **Prices and the real economy.** Scenario anchors for U.S. unemployment are BLS series LNS14000000 (seasonally adjusted). Inflation anchors are BLS CPI-U year-over-year percent changes at the months listed in `src/scenarios.ts`. Real GDP paths are not a BEA table; the score compares the model’s own income index and the published unemployment and CPI points, plus asset prices.

The 1970s, 2008, and 2020 scenarios use those anchors. The hyperinflation case uses the order of magnitude of the 1922–23 German price level (contemporary Reichsbank and wholesale-price accounts, often summarized as a rise of many orders of magnitude into late 1923). It is not a month-matched official index, and the score says so.
