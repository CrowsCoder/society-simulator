# How the model works

Polity simulates one month at a time. The same seed and the same settings always produce the same months. Nothing in the loop calls `Math.random`.

People are individual agents. A month, in order:

1. Shocks start or end (pandemic, disaster, war, boom, recession), including any you scheduled.
2. People age. A background disease risk, then death, using a Gompertz-style schedule that gets worse with age, poor health, thin healthcare, plague, and war.
3. Births, marriages, immigration, and emigration. Children inherit a noisy blend of their parents' traits. Fertility falls with education and crowding and rises with a partner and a livable income.
4. Students learn. Skill drifts up on the job. Health drifts toward a target set by care, age, hazard, and shortages.
5. The labor market fills job slots. Demand by sector follows technology, resources, policy, and prices. People keep a job when it still fits; scarce, well-paid work pulls them. A high minimum wage sheds low-productivity private jobs. A planned economy hides unemployment in low-productivity public work.
6. Output becomes pay. Public payroll is a claim on the treasury. Private pay is a labor share of output. Owners of firms also receive a modest return on capital, taxed at the corporate rate. Corruption skims public capital toward insiders.
7. Households receive a basic income, pensions, and unemployment support, then pay income tax (flat, progressive, or regressive), a wealth tax, a land-value tax on housing wealth, and VAT. Rent and VAT come out of the spending budget, so a solvent wage does not silently drain savings. Richer households slowly spend down very large balances.
8. Prices move toward sectors that are short, then the whole price level is pinned to a slow inflation path so a shortage changes relative prices instead of quietly inflating everyone into poverty. A debt crisis can still jump the price level.
9. Crime follows propensity (low agreeableness, high neuroticism, low conscientiousness, thin schooling) times poverty, unemployment, and weak policing. Some offenders are caught and jailed.
10. Happiness is the five needs — body, safety, belonging, esteem, purpose — shifted by neuroticism and type. Loyalty mixes that with ideological fit and, where speech is narrow, propaganda that works better on the less educated.
11. Protest, elections or referendums, and, if you allowed it, regime change. A new government can expropriate, and a lost war or a default makes a break more likely.

## What the big dials do

- **Government** sets election rules, how far speech and property can actually go, corruption pressure, coercion, public-service efficiency, innovation, and where the regime sits politically. Your sliders are the intent. The institution clips them. The launch screen says so before you press go.
- **Economy** is free, mixed, or planned. Planning compresses pay, employs people the market would not, and moves prices less, which leaves shortages. Party-states and communism push planning up even if you asked for a market. Anarchy and minarchy push it down.
- **Taxes** change who keeps income and whether the treasury can pay for what you promised. A heavy transfer state on a light tax ends in debt, austerity, or default. That is the model doing its job.
- **Personality** is not a label. Openness, conscientiousness, extraversion, agreeableness, and neuroticism move effort, saving, crime, marriage, learning, and protest. Each of the 16 MBTI types has its own nudge to a sector, to saving, and to protest. Each Enneagram type nudges work, compliance, or unrest.
- **Jobs** sit in twenty sectors. Pay, prestige, schooling, hazard, and creativity differ. Assignment prefers people whose education and temperament fit the work.

## Where to retune

Change [`packages/engine/src/balance.ts`](packages/engine/src/balance.ts) first: subsistence, the wage anchor, labor share, how fast prices move, fertility, mortality, crime, and the debt levels that trigger austerity and default. Government baselines are in [`packages/engine/src/catalog.ts`](packages/engine/src/catalog.ts). The month itself is split between [`packages/engine/src/economy.ts`](packages/engine/src/economy.ts), [`packages/engine/src/model.ts`](packages/engine/src/model.ts), and [`packages/engine/src/sim-helpers.ts`](packages/engine/src/sim-helpers.ts).

After a change, `npm test` checks that progressive transfers still beat a regressive low-welfare state on inequality, that anarchy is more violent than a policed technocracy, that healthcare saves lives in a scripted pandemic, and that a free minarchy forms more firms than a planned party-state. If a retune breaks one of those directions, the test is telling you the dial no longer does what a reader would expect.

## AI

AI is off when capability and its monthly improvement are zero. That is the default, so a blank society and the historical backtests do not grow a machine economy by accident.

Capability is how able the systems are. Adoption is how widely they have spread. Each of the jobs has two exposures, from its schooling and how much of the work is routine: one for replacement, one for tools that make the person more productive. The automation slider picks the mix. High automation cuts the number of slots in routine jobs and lowers those wages. High augmentation raises output and pay in skilled jobs. A dividend and a high education budget put some of that surplus back and retrain the unemployed. Regulation slows the spread. An AI tax skims firm profits. Corporate ownership lifts capital income; state ownership does the opposite. What is left is treated as open.

Trust falls when automation runs ahead of safety, oversight, and the dividend, and it falls faster after an incident. Low trust and displacement add to protest. NASDAQ and the S&P earn more when adoption is raising productivity. An incident bids gold and takes some of that earnings lift back. Bitcoin moves with the tech bid and with the scare.

An AI technocracy is a government, not just a slider. Corruption is structurally low. Policy is fast. Speech, policing, and stability depend on the human oversight setting. Below about 0.3, the veto is theatrical: speech narrows, coercion rises, public output gets worse, and trust slips. The Lattice preset starts there with the veto still real.

## Markets, credit, and the central bank

When `financialSystem` is on (the default), each month records a policy rate, a money index, bank solvency, household credit, a court backlog, and five asset levels. The rate is a Taylor-style response to inflation and unemployment, and it is pinned near zero in a market crash. Asset returns combine that rate, inflation, growth, unemployment, risk (shocks, crashes, weak banks), money growth, and a seeded noise term that does not consume the main random stream. S&P 500 and NASDAQ fall when risk is high. Gold does better than equities when inflation is high. Sandbox levels start at 100 and are labeled as an index, not a quote. Forward and backtest levels for the S&P composite, gold, and silver start at the last bundled print on or before the start month. NASDAQ and Bitcoin start at 100 and are labeled synthetic unless `packages/engine/data/local-markets.json` is present. That file is gitignored. The chart hides a recorded overlay for any asset with no print in the tape.

The chart does not invent a second monthly price. Each stored close becomes four weekly candles. They open on the previous close and the last one closes exactly on this month's print. The path in between is a bridge: seeded noise, then shifted so the four log-steps add up to the month's return. Wicks, and the activity bars under the candles, come from a second seeded draw. Same seed, same ticks, same candles. The activity bars are not exchange volume. In a backtest the amber line is the bundled monthly close, drawn on the week the month ends. Sandbox and forward runs do not draw that line.

This layer does not rewrite anyone's wealth. Credit is the share of people already below zero. Banks are a solvency readout, not a second balance sheet. A court backlog decays with policing and grows with new crime. A policy change from the console can be lagged: numeric policy fields move part of the way each month until the lag runs out. A lag of zero still applies the new policy immediately, which is what the older tests expect.

## Calibration, scenarios, and ensembles

`calibrationId` draws founding ages from a published age structure and shifts adult education toward that profile's mean. `households` lets the lower-id spouse pull 28% of pay toward the couple's mean before tax. `socialNetworks` gives each person four neighbors, chosen without the main random stream, and mixes loyalty and economic lean toward them.

Historical scenarios in `packages/engine/src/scenarios.ts` turn scripted shocks into the existing year/month event list and turn random events off. `scoreBacktest` compares the rebased asset path with the tape, plus unemployment and CPI-U where the scenario stores them. The hyperinflation scenario sets `inflationDriven` so the imposed money-print inflation is not treated as a miss.

`runMonteCarlo` repeats a config across seeds and returns 10th, 50th, and 90th percentile bands. It clears `scenarioId` so a backtest is not re-shocked on every seed. `sensitivity` reruns income tax, welfare, policing, and healthcare a step up and a step down and ranks them by how far the outcomes move.
