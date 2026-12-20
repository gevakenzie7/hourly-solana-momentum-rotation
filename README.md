# Hourly Solana Momentum Rotation

make.fun bounty: Hourly Solana Trading Bot Sprint ($2, 5 paid places).
Paper money only: $10,000 across FARTCOIN, JITOSOL, POPCAT, RAY, SOL,
WETH, WIF on hourly bars; final window is 3 whole UTC days after entries
close; a prize requires beating the buy-and-hold baseline, at least 8
trades, and max drawdown at most 25%.

Strategy: every 12 bars rank assets by trailing 12-bar return, hold only
the top 4 with positive momentum at the 25% weight cap each (cash when
fewer qualify), top winners back up to the cap, exit non-positive
momentum, cut to cash on a 15% equity drawdown, and guarantee the
8-trade minimum with tiny late rotations if signals were scarce.

Local dev-window simulation (136 bars, simplified fills): +2.23% on the
first 72 bars vs buy-and-hold -6.80%; -1.70% on the last 72 vs -3.05%;
-0.89% on all 136 vs -8.64%. Past dev window, not a promise.

Entry for the make.fun bounty
[Hourly Solana Trading Bot Sprint](https://make.fun/bounty/u-vinzsenzo-hourly-solana-trading-5475075b).

![make.fun competition](https://make.fun/badge/u-vinzsenzo-hourly-solana-trading-5475075b.svg)
![rank](https://make.fun/badge/u-vinzsenzo-hourly-solana-trading-5475075b/gevakenzie7/hourly-solana-momentum-rotation/rank.svg)
![reward](https://make.fun/badge/u-vinzsenzo-hourly-solana-trading-5475075b/gevakenzie7/hourly-solana-momentum-rotation/reward.svg)
