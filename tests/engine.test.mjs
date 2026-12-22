// Local engine tests: node --test tests/engine.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOTS, botById } from "../game/src/bots.js";
import { runDuel, resolveOrder, generateOrders, duelTimeline } from "../game/src/duel-engine.js";
import { exportDuelLog, importDuelLog, hashDuelLog } from "../game/src/duel-log.js";
import { replayStateAt, explainEntry } from "../game/src/replay.js";
import { runRoundRobin } from "../game/src/leaderboard.js";
import { compareVersions } from "../game/src/version-compare.js";

test("determinism: same seed + bots -> identical log and hash", () => {
  const a = runDuel(botById("taktik-v2"), botById("oracle"), "20261222");
  const b = runDuel(botById("taktik-v2"), botById("oracle"), "20261222");
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9A-F]{8}$/);
  const c = runDuel(botById("taktik-v2"), botById("oracle"), "20261223");
  assert.notEqual(a.hash, c.hash);
});

test("orders: exactly 30, size 1-5, ceiling 8-28, cost = 3*size", () => {
  for (const seed of ["1", "42", "hello", "20261222"]) {
    const orders = generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
      assert.equal(o.cost, o.size * 3);
    }
  }
});

test("seat swap: 60 timeline steps, totals = sum of both legs", () => {
  const log = runDuel(botById("sprint"), botById("marge"), "7");
  assert.equal(duelTimeline(log).length, 60);
  assert.equal(log.legs[0].seats.A, "sprint");
  assert.equal(log.legs[1].seats.A, "marge");
  assert.equal(log.legs[1].seats.B, "sprint");
  assert.equal(log.totals.sprint, log.legs[0].scores.A + log.legs[1].scores.B);
  assert.equal(log.totals.marge, log.legs[0].scores.B + log.legs[1].scores.A);
  // Capacity resets to 24 each leg and never goes negative.
  for (const leg of log.legs) {
    assert.ok(leg.capacitiesLeft.A >= 0 && leg.capacitiesLeft.B >= 0);
    assert.ok(leg.capacitiesLeft.A <= 24 && leg.capacitiesLeft.B <= 24);
  }
});

test("bid validation: <=cost, >ceiling, capacity, non-integer all invalid", () => {
  const order = { index: 0, size: 2, ceiling: 20, cost: 6 };
  assert.equal(resolveOrder(order, { A: 6, B: 10 }, { A: 24, B: 24 }).winner, "B");
  assert.match(resolveOrder(order, { A: 6, B: 10 }, { A: 24, B: 24 }).problems.A, /not above cost/);
  assert.equal(resolveOrder(order, { A: 21, B: 10 }, { A: 24, B: 24 }).winner, "B");
  assert.match(resolveOrder(order, { A: 21, B: 10 }, { A: 24, B: 24 }).problems.A, /above ceiling/);
  assert.equal(resolveOrder(order, { A: 10, B: 12 }, { A: 1, B: 24 }).winner, "B");
  assert.match(resolveOrder(order, { A: 10, B: 12 }, { A: 1, B: 24 }).problems.A, /capacity/);
  assert.equal(resolveOrder(order, { A: 9.5, B: null }, { A: 24, B: 24 }).winner, null);
});

test("tie goes to seat A; winner earns bid-cost and spends capacity", () => {
  const order = { index: 0, size: 3, ceiling: 25, cost: 9 };
  const tie = resolveOrder(order, { A: 14, B: 14 }, { A: 24, B: 24 });
  assert.equal(tie.winner, "A");
  assert.equal(tie.earned, 5);
  assert.match(tie.reason, /seat A has fixed priority/);
  const log = runDuel(botById("sprint"), botById("sprint"), "99");
  const first = log.legs[0].entries.find((e) => e.winner);
  assert.equal(first.earned, first.bids[first.winner] - first.cost);
  assert.equal(first.capacityAfter[first.winner], 24 - first.size - log.legs[0].entries.slice(0, first.index).filter((e) => e.winner === first.winner).reduce((s, e) => s + e.size, 0));
});

test("no valid bid -> nobody; pass reason is stated", () => {
  const order = { index: 0, size: 5, ceiling: 8, cost: 15 };
  const r = resolveOrder(order, { A: null, B: null }, { A: 24, B: 24 });
  assert.equal(r.winner, null);
  assert.equal(r.earned, 0);
  const r2 = resolveOrder({ index: 0, size: 1, ceiling: 20, cost: 3 }, { A: 5, B: null }, { A: 24, B: 24 });
  assert.match(r2.reason, /passed/);
});

test("all built-in bots are deterministic across a full duel", () => {
  for (const bot of BOTS) {
    const a = runDuel(bot, botById("zufall-fix"), "555");
    const b = runDuel(bot, botById("zufall-fix"), "555");
    assert.deepEqual(a, b, bot.id);
  }
  assert.ok(BOTS.length >= 4);
  for (const name of ["Sprint", "Marge", "Taktik", "Zufall-fix"]) {
    assert.ok(BOTS.some((b) => b.name === name), name);
  }
});

test("leaderboard round-robin is consistent", () => {
  const { rows, duels } = runRoundRobin(BOTS);
  assert.equal(duels.length, 15 * 3 * 2); // pairs x seeds x seat orders
  const totalW = rows.reduce((s, r) => s + r.won, 0);
  const totalL = rows.reduce((s, r) => s + r.lost, 0);
  assert.equal(totalW, totalL);
  for (const r of rows) {
    assert.equal(r.played, 5 * 3 * 2);
    assert.equal(r.won + r.drawn + r.lost, r.played);
    assert.equal(r.points, r.won * 3 + r.drawn);
    assert.ok(Math.abs(r.avgScore - r.scoreFor / r.played) < 1e-9);
  }
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  assert.equal(rows[0].points, sorted[0].points);
});

test("version compare: Taktik v1 vs v2, same opponents/seeds, changed orders", () => {
  const opponents = [botById("sprint"), botById("marge"), botById("oracle")];
  const r = compareVersions(botById("taktik-v1"), botById("taktik-v2"), opponents);
  assert.equal(r.perOpponent.length, 3);
  assert.equal(r.delta, r.totalY - r.totalX);
  assert.equal(r.perOpponent.reduce((s, p) => s + p.delta, 0), r.delta);
  for (const c of r.changedOrders) {
    assert.ok(c.order >= 1 && c.order <= 30);
    assert.notEqual(c.x, c.y);
  }
});

test("export -> import round-trip is identical; tampered log rejected", () => {
  const log = runDuel(botById("oracle"), botById("zufall-fix"), "31415");
  const text = exportDuelLog(log);
  const back = importDuelLog(text);
  assert.equal(back.ok, true, back.errors?.join(" "));
  assert.deepEqual(back.log, log);
  assert.equal(hashDuelLog(back.log), log.hash);

  const tampered = JSON.parse(text);
  tampered.legs[0].entries[0].bids.A = 999;
  const rejected = importDuelLog(JSON.stringify(tampered));
  assert.equal(rejected.ok, false);
  assert.match(rejected.errors.join(" "), /Hash mismatch/);

  assert.equal(importDuelLog("{not json").ok, false);
  assert.equal(importDuelLog(JSON.stringify({ format: "nope" })).ok, false);
  const truncated = JSON.parse(text);
  truncated.orders = truncated.orders.slice(0, 12);
  const bad = importDuelLog(JSON.stringify(truncated));
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join(" "), /exactly 30 orders/);
});

test("replay state: running totals reach final totals; reasons explain", () => {
  const log = runDuel(botById("taktik-v1"), botById("marge"), "2718");
  const end = replayStateAt(log, 60);
  assert.equal(end.finished, true);
  assert.deepEqual(end.runningTotals, log.totals);
  const mid = replayStateAt(log, 17);
  assert.equal(mid.current.index, 16);
  assert.match(explainEntry(log, mid.current), /order 17/);
  assert.equal(replayStateAt(log, 0).current, null);
});
