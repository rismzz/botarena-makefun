# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rismzz/botarena-makefun/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rismzz/botarena-makefun/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots fight over 30 sealed-bid delivery orders — then play the
same 30 orders again with seats swapped. Every duel is deterministic: the
same seed and the same two bots always produce the exact same duel log,
identified by a short hash you can check on the replay screen.

**The rules.** Each order needs 1–5 capacity units and has a ceiling of
8–28 points. Each bot starts each leg with 24 capacity. On every order both
bots see the order size, the ceiling and their own remaining capacity, then
submit one hidden integer bid or pass. A bid is valid only if it beats the
bot's cost (3 points per unit), stays at or below the ceiling, and fits the
remaining capacity. The lowest valid bid wins; seat A wins ties (fixed seat
priority, shown in the UI). The winner spends the capacity and earns
bid − cost. Higher total over both legs wins the duel; equal totals draw.

**The five screens**

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward/back
   order by order with both bids, the winner, remaining capacity and the
   running score visible, plus a clickable 60-order timeline.
2. **Replay** — reopen any finished duel from its seed (or an imported log),
   step through every order, and read why each order was won or lost: lower
   bid, tie broken by seat priority, opponent passed, or invalid bid
   (capacity / cost / ceiling). Seed and log hash are shown large.
3. **Leaderboard** — round-robin over all built-in bots: every pair, both
   seat orders, three seeds; W/D/L, league points (3/1/0) and average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 (same strategy, retuned
   parameters) against the same three opponents on the same seeds, with the
   score delta and every order whose outcome changed.
5. **Developer** — the bot interface, a register-your-own-bot box, and
   duel-log JSON export (download/copy) and import (paste or file, fully
   validated including the content hash, then replayable).

**Built-in bots** (all deterministic): **Sprint** (lowest legal bid, volume),
**Marge** (holds out for margin), **Taktik v1/v2** (adaptive: remaining
capacity vs. orders left), **Zufall-fix** (seeded pseudo-random), and
**Oracle** (value-aware: prices every capacity unit before bidding).

## Open the app

Static files, no build step, no network requests. Serve the folder and open
it in desktop Chrome:

```sh
node serve.ts            # serves game/ on http://localhost:8080
# or: python3 -m http.server -d game 8080
```

Deep links for screenshot states work too, e.g.
`?shot=replay&a=taktik-v2&b=oracle&seed=753&step=44`.

## Bot interface

A bot is a plain JS object with a `bid(state)` function (see
`game/src/bots.js`):

```js
{
  id: "my-bot", name: "MyBot", version: "v1", tagline: "…",
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersRemaining,
    //          order: { size, ceiling, cost }, ownCapacity, ownScore }
    // Return one integer bid, or null to pass.
    const { size, ceiling, cost } = state.order;
    if (state.ownCapacity < size) return null;
    return Math.min(ceiling, cost + 2);
  }
}
```

Bots that need per-duel state can provide `createBidder(seed, seat, leg)`
returning a `bid(state)` function instead (that's how Zufall-fix stays
seeded and replayable).

## Add your own bot

Either paste a `function bid(state) { … }` into the Developer screen (it
registers instantly and appears in the Arena pickers), or add an entry to
the `BOTS` array in `game/src/bots.js`. The engine
(`game/src/duel-engine.js`) enforces bid validity, seat swapping and
scoring; `game/src/duel-log.js` handles the log hash and JSON
export/import; `game/src/replay.js`, `leaderboard.js` and
`version-compare.js` power their screens.

## Tests

```sh
node --test tests/engine.test.mjs   # determinism, validation, seat swap,
                                    # leaderboard, compare, JSON round-trip
MAKEFUN_OUTPUT_DIR=out node main.ts # hand-in: game/ + screenshots/ + dossier.json
```

<sub>Entered on [make.fun](https://make.fun/?ref=aa4mcy45&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
