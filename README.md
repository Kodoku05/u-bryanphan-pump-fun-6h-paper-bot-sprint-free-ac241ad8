# u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8

[![make.fun · u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/Kodoku05/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/Kodoku05/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)

Original deterministic paper trader combining organic momentum, graduation legs, dip rebounds and paced round-trip probes. Pending-aware allocation, pyramiding and flow exits operate under a peak-equity exposure ceiling. No live trading.

## Run it

Requires Node.js 22.18+ (native TypeScript stripping). No dependencies.

```sh
node main.ts < replay.ndjson > orders.ndjson
```

The input is the `agent-fun/replay/v2` hello/batch/done protocol. `strategy.ts` exports `createStrategy` and `defaultParams` for local experiments.

## Strategy

Momentum entries require 30 observed trades, four recent buyers spread over three slots, positive accelerating flow, and reserve recovery after a decline of at least 35% from the observed reserve high. The complementary dip sleeve buys 22–45% pullbacks on curves above 8 SOL reserve. Candidates compete by score for five slots; small probes help pace 24 distinct completed coins.

Momentum targets 1.6 SOL cost with adds after 2% liquidation gain; dip targets 0.65 SOL. Tranches respect 97% of the harness cap. Total cost exposure is capped at 44% of peak equity and 65% of current equity. New sizes halve at 30% drawdown; above 40%, only exits and small probes remain. Whole-position exits use flow reversal, creator sales, reserve collapse, stale activity, age and a 30% runner trail.

Local research and the full final replay/stress report are in `research/`. Development results are from a 24-hour sample; the competition's final replay is an unseen six-hour window.
