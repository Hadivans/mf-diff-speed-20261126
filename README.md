# mf-diff-speed-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Hadivans/mf-diff-speed-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Hadivans/mf-diff-speed-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: identical patches via a typed-array Myers search over interned line ids. `solve.js` interns every distinct line to an integer id (a line with a trailing newline is a different id from the same text without one), keeps the common prefix and suffix, then runs Myers's greedy search with make.fun's deletion-preferred tie-break, no edge-diagonal pruning, and a snake after every step — storing the per-d furthest-reach history in triangular Int32Arrays so the backtrack replays the exact same edit script. The patch renderer follows the spec's hunk rules (3 kept lines of context, runs at most 6 kept lines apart share a hunk, deletions before insertions, `%` after a line that ends its text without a newline).

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
