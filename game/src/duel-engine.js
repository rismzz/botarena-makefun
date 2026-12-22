// The duel engine: sealed-bid delivery orders, played twice with seats swapped.
//
// Rules (exactly as briefed): a duel is 30 orders. Each order needs 1–5
// capacity units and has a ceiling of 8–28 points. Each bot starts each leg
// with 24 capacity. On every order both bots see the order size, the ceiling
// and their own remaining capacity, then submit one hidden integer bid or
// pass. A bid is valid only if it is above the bot's cost (3 points per
// unit), at or below the ceiling, and the bot has capacity for the order.
// The lowest valid bid wins; on a tie the fixed seat priority decides
// (seat A, the first seat, wins ties — shown in the UI). The winner spends
// the capacity and earns bid − cost. The same 30 orders are then played a
// second time with the seats swapped. Higher total over both legs wins the
// duel; equal totals are a draw. An order with no valid bid goes to nobody.
import { hashSeed } from "./bots.js";
import { hashDuelLog } from "./duel-log.js";

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const legs = [
    playLeg(orders, { A: botA, B: botB }, seed, 1),
    playLeg(orders, { A: botB, B: botA }, seed, 2), // seats swapped
  ];
  const totals = {
    [botA.id]: legs[0].scores.A + legs[1].scores.B,
    [botB.id]: legs[0].scores.B + legs[1].scores.A,
  };
  const winnerBotId =
    totals[botA.id] === totals[botB.id]
      ? null
      : totals[botA.id] > totals[botB.id]
        ? botA.id
        : botB.id;
  const log = {
    format: "botarena-duel-log",
    version: 1,
    seed: String(seed),
    seatPriority: "A",
    rules: { ...RULES },
    bots: {
      A: { id: botA.id, name: botA.name, version: botA.version },
      B: { id: botB.id, name: botB.name, version: botB.version },
    },
    orders,
    legs,
    totals,
    winnerBotId,
    result:
      winnerBotId === null
        ? "draw"
        : `${winnerBotId === botA.id ? botA.name : botB.name} wins ${totals[winnerBotId]}–${totals[winnerBotId === botA.id ? botB.id : botA.id]}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export const RULES = {
  ordersPerDuel: 30,
  startCapacity: 24,
  costPerUnit: 3,
  minSize: 1,
  maxSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
};

// The 30 orders for a seed: deterministic (mulberry32 over the hashed seed).
export function generateOrders(seed) {
  let a = hashSeed(`orders|${seed}`);
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: RULES.ordersPerDuel }, (_, index) => {
    const size = RULES.minSize + Math.floor(next() * (RULES.maxSize - RULES.minSize + 1));
    const ceiling =
      RULES.minCeiling + Math.floor(next() * (RULES.maxCeiling - RULES.minCeiling + 1));
    return { index, size, ceiling, cost: size * RULES.costPerUnit };
  });
}

// Why a bid does or does not count. Returns null for a valid bid, otherwise
// the reason it is invalid ("pass" is the bot's own choice, not invalid).
export function bidProblem(bid, order, capacity) {
  if (bid === null || bid === undefined) return "pass";
  if (!Number.isInteger(bid)) return "not an integer";
  if (capacity < order.size) return `not enough capacity (${capacity} left, order needs ${order.size})`;
  if (bid <= order.cost) return `bid ${bid} is not above cost ${order.cost}`;
  if (bid > order.ceiling) return `bid ${bid} is above ceiling ${order.ceiling}`;
  return null;
}

// Resolve one order from two sealed bids. Pure function, unit-tested.
export function resolveOrder(order, bids, capacities) {
  const problems = {
    A: bidProblem(bids.A, order, capacities.A),
    B: bidProblem(bids.B, order, capacities.B),
  };
  const valid = { A: problems.A === null, B: problems.B === null };
  let winner = null;
  let reason;
  if (valid.A && valid.B) {
    if (bids.A === bids.B) {
      winner = "A"; // fixed seat priority: seat A wins ties
      reason = `Tie at ${bids.A} — seat A has fixed priority and takes the order.`;
    } else {
      winner = bids.A < bids.B ? "A" : "B";
      reason = `Seat ${winner} bid lower (${bids[winner]} vs ${bids[winner === "A" ? "B" : "A"]}) and wins.`;
    }
  } else if (valid.A || valid.B) {
    winner = valid.A ? "A" : "B";
    const loser = winner === "A" ? "B" : "A";
    reason =
      problems[loser] === "pass"
        ? `Seat ${loser} passed, so seat ${winner}'s valid bid ${bids[winner]} wins unopposed.`
        : `Seat ${loser}'s bid was invalid (${problems[loser]}), so seat ${winner}'s valid bid ${bids[winner]} wins.`;
  } else {
    reason =
      problems.A === "pass" && problems.B === "pass"
        ? "Both bots passed — the order goes to nobody."
        : `No valid bid (A: ${problems.A}; B: ${problems.B}) — the order goes to nobody.`;
  }
  const earned = winner ? bids[winner] - order.cost : 0;
  return { valid, problems, winner, earned, reason };
}

function playLeg(orders, seats, seed, leg) {
  const bidders = {
    A: bidderFor(seats.A, seed, "A", leg),
    B: bidderFor(seats.B, seed, "B", leg),
  };
  const capacities = { A: RULES.startCapacity, B: RULES.startCapacity };
  const scores = { A: 0, B: 0 };
  const entries = orders.map((order, i) => {
    const bids = {};
    for (const seat of ["A", "B"]) {
      const state = {
        seed: String(seed),
        leg,
        seat,
        orderIndex: i,
        ordersRemaining: orders.length - i,
        order: { size: order.size, ceiling: order.ceiling, cost: order.cost },
        ownCapacity: capacities[seat],
        ownScore: scores[seat],
      };
      const raw = bidders[seat](state);
      bids[seat] = raw === null || raw === undefined ? null : raw;
    }
    const outcome = resolveOrder(order, bids, capacities);
    if (outcome.winner) {
      capacities[outcome.winner] -= order.size;
      scores[outcome.winner] += outcome.earned;
    }
    return {
      index: i,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      valid: outcome.valid,
      problems: outcome.problems,
      winner: outcome.winner,
      winnerBotId: outcome.winner ? seats[outcome.winner].id : null,
      earned: outcome.earned,
      reason: outcome.reason,
      capacityAfter: { ...capacities },
      scoreAfter: { ...scores },
    };
  });
  return {
    leg,
    seats: { A: seats.A.id, B: seats.B.id },
    seatNames: { A: `${seats.A.name} ${seats.A.version}`, B: `${seats.B.name} ${seats.B.version}` },
    entries,
    scores: { ...scores },
    capacitiesLeft: { ...capacities },
  };
}

function bidderFor(bot, seed, seat, leg) {
  if (typeof bot.createBidder === "function") return bot.createBidder(seed, seat, leg);
  return (state) => bot.bid(state);
}

// Flatten both legs into one 60-step timeline (leg 1 orders 1–30, then the
// seat-swapped leg 2 orders 1–30 again) for the arena and replay screens.
export function duelTimeline(log) {
  return log.legs.flatMap((leg) =>
    leg.entries.map((entry) => ({ ...entry, leg: leg.leg, seats: leg.seats, seatNames: leg.seatNames })),
  );
}
