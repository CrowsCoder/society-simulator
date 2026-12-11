# How a Polity run changes, month by month

Polity is a toy society that lives one month at a time. You choose the rules before it starts: how many people, what kind of government, the taxes, the welfare state, the land, and how wild the random shocks are. You also choose a seed, which is just a number. The same rules and the same seed always produce the same history. Nothing in the loop flips a coin that you cannot replay.

A month is one tick. The people are individual. Each one has an age, a personality, a job or the lack of one, a family, some wealth, and a view of the government. They are not a single "household sector." What you see on the dashboard, the unemployment rate, the Gini, the price of bread, is the count of those lives.

## The order inside a month

The month always runs in the same order.

1. The rules catch up. If you changed a tax or a benefit while the world was running, and you asked for a lag, the new rule moves only part of the way this month.
2. Shocks start or end. A pandemic, a war, a recession, a boom, or a disaster can be random, scripted for a backtest, or triggered by you from the console. An AI breakthrough or an AI scare is the same kind of event.
3. People age. Some die. Some are born. Some marry. A few immigrate or emigrate. Children inherit a noisy blend of their parents' traits.
4. Students learn. Health drifts toward the care, the age, the shortages of the month, and, when you have set them, hospital capacity and a pandemic.
5. Jobs are filled. Firms want workers according to the technology, the resources, and the prices. A high minimum wage can leave low-productivity private jobs empty. If AI is actually in use, routine jobs lose slots and skilled jobs get more productive. At zero capability, this step is the old labor market.
6. Work becomes pay. The treasury pays public wages. Private pay is a share of output. Owners of firms get a modest return on capital, taxed at the corporate rate. Rent and sales tax come out of what a household can spend, not as a surprise bill on top of it.
7. Prices move toward whatever is scarce, then the whole price level is pinned near a slow inflation path so a shortage changes relative prices instead of quietly making everyone poor. Oil, food, and a weaker dollar can lift that path when their weights are above zero. A blank sandbox leaves the weights at zero, so the old path stays. A debt crisis can still jump the price level. A hyperinflation scenario pushes that level on purpose.
8. Crime, illness, and happiness are scored from the person: temperament, income, policing, health care, and whether a shock is on.
9. Politics. Protest, an election or a referendum if the constitution has one, and, if you allowed it, a change of regime. Friend links, when they are turned on, tug loyalty toward neighbors. They are off in a blank sandbox.
10. The five markets are priced last, from the month you just finished. See below.

Then the clock advances. If the run had a fixed length and that length is up, it stops and the report is ready. You can still tell it to continue.

## What actually pushes the world

People follow rules, not a script of events. A higher income tax changes who keeps their pay, which changes what they can save, which changes wealth and the Gini, which changes protest and the chance a government falls. A pandemic raises deaths and lowers output, which raises unemployment, which cuts earnings, which pulls equity prices down and can lift gold. Those are feedback loops. A single dial rarely has only one effect.

The seed feeds the random draws: who is born with which personality, which month a random recession starts, and the small leftover noise in market returns. It does not feed a second, hidden coin toss. Markets, friend links, and AI adoption use their own seeded noise so they do not steal numbers from the draw that decides births and jobs.

Policies you set at the start are the constitution. Policies you change mid-run are the same rules, applied with whatever lag you asked for. Shocks are temporary. They expire. A tax change does not expire unless you change it back.

## How a price is set

Each market has a fundamental and a price. Equities care about after-tax output and about the discount rate. The discount rate is the policy rate minus inflation, plus extra yield for unemployment, weak banks, unstable politics, and a change of regime. If the price is far from that fundamental, a fraction of the gap closes every month. Gold cares about the real rate, inflation surprises, and stress in the banks. Silver is a blend of gold and equities, because it is both a monetary metal and an industrial one. Bitcoin moves more than the others with liquidity and with rate hikes.

The noise on top of that is small and seeded. A crash, a rate jump, or a tax cut moves the price because the fundamentals moved, not because the model rolled a new direction.

Oil is its own index, 100 in a calm month. A supply shock lifts it. Firms that burn fuel lose a little capital when you have set an oil weight, and the same shock can lift the CPI. The 10-year yield is the policy rate plus a term premium, plus inflation risk and fiscal risk if you turned those on. The dollar is a trade-weighted index. None of the three is a recorded market quote. The chart says so.

The sizes of those moves, and the papers they are sized against, are in [MARKET-SENSITIVITIES.md](MARKET-SENSITIVITIES.md).

## Healthcare

You pick a system: single payer, US-style employer cover plus public programs, Bismarck multi-payer, or out of pocket. Coverage, beds, and the health workforce are separate. Staffing caps the beds. A calm month with ordinary coverage has no extra wait. A pandemic, or a thin workforce, creates a wait, and the wait shows up as worse health. Chronic illness, mental illness, and addiction add to the load. Drug prices raise the medical bill. Medical spending as a share of output, and the out-of-pocket slice, are computed from those settings. Only the gap versus the neutral sandbox changes the public budget and household cash, so a blank world does not suddenly grow a new health tax. The United States preset lands near 18% of output. Germany and Japan land lower, with wider coverage and cheaper drugs. Brazil's public system reaches fewer people and has less capacity.

## Insurance

Health, life, property, and unemployment cover are take-up rates. Premiums and claims meet in a calm month, so reserves hold and the equity index barely notices. A pandemic, a disaster, a climate loss, or a foreclosure wave pushes claims above that calm loss ratio. Reserves fall. Finance-sector firms lose capital. If reserves break, the insurer is insolvent and the banks feel a nick. People without health cover can go bankrupt on a medical bill. Unemployment cover pays a small benefit to people who drew it. Life cover pays a spouse when someone dies. The insurer index is an equity basket. A thin slice of its underwriting result is added to the S&P, because insurers are a small part of a broad index, not the index itself.

## Retirement

Social Security here is pay-as-you-go. A payroll tax on workers funds a replacement rate for people past the retirement age you set. The trust fund is measured in years of benefits. If benefits outrun taxes, the fund shrinks and the difference lands on the public debt. A neutral sandbox has a zero payroll tax and an empty fund, so the old budget is unchanged. Private retirement saving is a slice of household wealth that earns the equity return. Aging shows up as a higher retiree share. Japan's preset is the one where that pressure is already large.

## Housing

Mortgage rates are the policy rate plus a spread that widens when lending standards are loose or loan-to-value is high. Home prices drift with the bubble setting, the mortgage rate, and construction. Rent follows home prices and the share of people who do not own. A neutral sandbox does not foreclose. A bubble combined with weak standards does, and a recession makes it worse. Foreclosed households lose wealth. Construction and finance firms lose capital. Bank solvency falls. That is the 2008 channel: the scenario starts with a loose mortgage book, so the recession hits the banks instead of only the unemployment rate.

## Energy and commodities

Oil and food are indexes. A supply shock, a war, a drought, or heat moves them. They pass into the CPI only up to the weights you set, and into firm costs the same way. The 1973 scenario turns the oil shock and a large pass-through on, because the point of that backtest is the inflation, not a calm 1.6% path. The chart can show oil beside the other markets.

## Bonds and the dollar

The 10-year yield is selectable on the chart. It is the policy rate, plus the term premium, plus inflation above 2% and debt above 60% of output if those betas are on. Credit spreads widen when unemployment, bank stress, foreclosures, or mistrust rise. The dollar index firms when the real rate is high and softens when inflation is high, if the dollar beta is on. A weaker dollar raises import prices through the import share and lowers the export index. Neutral betas leave both the dollar and the CPI alone.

## Information and trust

Concentration, misinformation, and institutional trust are settings. At the neutral levels they add nothing. More misinformation and less trust raise protest, tug individual votes, slow the policy step after an election, and add a small risk premium to equities. Gold gets a small bid from the same risk. The report records the trust and misinformation readings. It does not invent a story the numbers do not contain.

## Climate

Warming and an extra disaster frequency are settings. Zero means no added floods, storms, droughts, or heat. Above zero, hashed months bring a disaster that destroys housing and firm capital the same way an ordinary disaster does. Food prices rise. Insurers pay property claims. Health takes a heat penalty. A few working-age people emigrate when the damage is high. The damage index in the report is cumulative, so a hot run ends higher than it started.

## Backtest and forward runs

A sandbox is a fictional country. Every market starts at 100. That 100 is an index, not a dollar price.

A forward run starts from a real calendar month. The S&P level is Robert Shiller's monthly composite. Gold and silver are World Bank averages. NASDAQ and Bitcoin start at 100 and are labeled synthetic unless you have downloaded a local tape with `npm run fetch-data`. That download stays on your machine. It is not in the repository. From that starting month the society and the markets are the model's projection, not a replay.

A backtest is different. The calendar is a historical episode, such as 2008 or 2020. The shocks are scripted so the episode is the one you asked for, and random disasters are turned off. After the run, the report compares the simulated path with the recorded one: Shiller for the S&P, the World Bank for the metals, and published unemployment and inflation anchors for the months the scenario stores. The score is higher when those paths stay closer. It is a grade of this model, not a claim that the model is the economy. NASDAQ and Bitcoin are left out of that grade unless a local tape is present, and even then the public repository does not contain those series.

S&P 500 and NASDAQ are trademarks of their owners. Polity is not affiliated with them.
