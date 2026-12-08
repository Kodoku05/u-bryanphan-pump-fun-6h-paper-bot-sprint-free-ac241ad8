# Replay research

All strategies were written in this build session. Only the protocol SDK was copied from the kit. No competing entry source or pilot strategy was read.

Dataset measurement: 128,058 events, 1,222 mints, 35 completions, 27 of them in the creation slot. The eight organic completions had a median 1,042.5 trades. After first crossing 10 SOL real reserve, median future price maximum was 1.4124 times entry price and median end price 0.5506 times. At 40 SOL these were 2.0646 and 0.4465.

V1 grading: -3.595933334 SOL, 430 fills, 71 distinct qualifying mints, 168 round trips, 43.8815% drawdown, guardrails compliant; 2x-fee sensitivity -4.609852066 SOL. Revisions targeted churn, organic buying spread across slots, reserve recovery after a flush, and adds confirmed by liquidation gain.

`parameter-experiments.json` records exploratory in-process runs of the kit's actual replay engine with our own strategy. They are useful comparisons, not official grade artifacts. The ignored engine extraction and sweep runner are local research tools; the bot only imports its own strategy and the vendored SDK.

Final neighborhood: three buying slots and 1500-slot high history, with +1.1595 SOL in the simulator. Trail 0.32 gave +0.8751; flush ratios 0.60 and 0.70 gave +1.0421 and +1.1665; cooldown 3500 gave +0.9202. Extending high history to 2000 slots gave -1.7413, a material sensitivity. Positive dev results alone do not establish robustness; see the final stress report.

The leaderboard was checked through the public API during the build. Its leading entry then showed +17.693726559 SOL, 20.8195% drawdown, and approximately +15.4 SOL at twice fees. No other entry code was accessed.

Docker is not installed in this environment. All local grading uses the process driver. The parent session supplies the transcript bundle and submits; this builder does neither.
