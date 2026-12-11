# How the five markets move

Prices are not a random walk. Each month the model sets a return from the society's fundamentals, then adds a small noise term that depends only on the seed and the month. The same seed and the same society produce the same prices.

The level is also pulled toward a fair value. For equities, fair value is after-tax real output divided by a discount rate. The discount rate is the policy rate minus inflation, plus a term premium and a risk premium that rises with unemployment, weak banks, unstable politics, and a change of regime. About 6% of the gap between the price and that fair value closes each month. Gold's fair value rises when the real rate is low.

The numbers below are the model's one-month responses with other inputs held fixed and with the noise set to zero. They are rough magnitudes, not fitted coefficients.

| Shock, held fixed otherwise | S&P path | NASDAQ | Gold | Silver | Bitcoin |
| --- | --- | --- | --- | --- | --- |
| Policy rate +100bp in the month | about −4.5% | about −3 extra points, so a larger drop | about −3% | falls, but mixes the equity move with gold | about −6% on the rate alone, plus part of the equity move |
| Inflation surprise +1 percentage point | little direct effect | little direct effect | about +3.2% | a smaller rise than gold | follows the equity residual |
| Money growth +2 percentage points in the month | higher | higher by more than the S&P | higher | both channels | about +4 percentage points extra, the largest of the five |
| Unemployment +1 percentage point | about −4% | a bit more than the S&P | a small rise | mixed | down |
| Bank solvency 0.85 → 0.55 | down | down with equities | up | mixed, with a gold tilt | down |
| Corporate tax rate −10 percentage points | about +2% | shares the equity gain | little | shares some of the equity gain | shares some of the equity gain |
| AI productivity index 1.0 → 1.2 | up | up by more than the S&P | little | some industrial lift | a small lift |
| Regime break, stability 65 → 30 | about −4.5% plus a stability drag | with equities | a small rise | mixed | with equities, plus the safety bid is weak |
| Inflation 50% and fast money growth | nominal equities up | up with equities | up by more | both | up |

Silver is 58% of the gold return plus 42% of the equity return, plus its own small noise. A real-rate rise lowers it. An industrial boom lifts it by more than gold.

## Why these sizes

- Bernanke and Kuttner, "What Explains the Stock Market's Reaction to Federal Reserve Policy?", Journal of Finance, 2005. An unexpected funds-rate increase of 25 basis points lines up with about a 1% decline in broad equities, so 100 basis points is on the order of 4%.
- Rigobon and Sack, "The Impact of Monetary Policy on Asset Prices", Journal of Monetary Economics, 2004. The same sign: tighter policy, lower equity prices.
- Dechow, Sloan, and Soliman, "Implied Equity Duration: A New Measure of Equity Risk", Review of Accounting Studies, 2004. Longer-duration equities move more when discount rates change. NASDAQ is treated as the longer-duration book.
- Levin, Montagnoli, and Wright, "Short-run and Long-run Determinants of the Price of Gold", World Gold Council research, 2006, and Erb and Harvey, "The Golden Dilemma", Financial Analysts Journal, 2013. Higher real yields line up with lower gold prices.
- Baur and Lucey, "Is Gold a Hedge or a Safe Haven?", Financial Review, 2010. Gold tends to hold up when equities and banks are under stress.
- Gagnon, Raskin, Remache, and Sack, "The Financial Market Effects of the Federal Reserve's Large-Scale Asset Purchases", International Journal of Central Banking, 2011. Easier liquidity supports risk assets. Bitcoin's larger response is a model choice. The empirical range is wide.
- Pástor and Veronesi, "Political Uncertainty and Risk Premia", Journal of Financial Economics, 2013. A break in the regime raises the risk premium.
- Boyd, Hu, and Jagannathan, "The Stock Market's Reaction to Unemployment News", Journal of Finance, 2005, is the careful paper on unemployment announcements. This model uses the recession case: rising unemployment alongside weaker earnings, not the expansion surprise in which bad news can lift equities.

Tax cuts enter as higher after-tax earnings. A 10 point cut is worth about two points on the equity return that month. That is a stylized pass-through, not an estimate from the Tax Cuts and Jobs Act.

The AI channel is a model choice. Faster productivity is treated as higher expected cash flow for long-duration firms, so NASDAQ moves more than the S&P. There is no canonical elasticity for that yet.

Hyperinflation raises nominal equity indexes and gold together. The score for the 1922–23 scenario does not grade the inflation rate, because the price level is imposed.

## What the tests lock

`packages/engine/src/realism.test.ts` checks the sign and a band on each row above, with noise at zero and only one input changed. A separate backtest score compares a full simulated path with the Shiller S&P composite, World Bank gold, and the stored unemployment and CPI anchors. NASDAQ and Bitcoin are not in that public tape.
