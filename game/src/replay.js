// Replay: step through a finished duel log order by order, with the reason
// each order was won or lost. Works on any log — freshly run, reopened from
// its seed, or imported as JSON — because the log carries every bid.
import { duelTimeline } from "./duel-engine.js";

export function replayStateAt(log, step) {
  const timeline = duelTimeline(log);
  const clamped = Math.max(0, Math.min(timeline.length, step));
  const current = clamped > 0 ? timeline[clamped - 1] : null;
  const next = clamped < timeline.length ? timeline[clamped] : null;
  // Running totals per bot (not per seat): leg 1 seats are A/B as listed,
  // leg 2 seats are swapped, so map each leg's seat scores back to bots.
  const running = { [log.bots.A.id]: 0, [log.bots.B.id]: 0 };
  const capacity = { A: 24, B: 24 };
  for (let i = 0; i < clamped; i++) {
    const entry = timeline[i];
    if (entry.winner) running[entry.winnerBotId] += entry.earned;
    if (i === clamped - 1 || (entry.leg === 1 && timeline[i + 1]?.leg === 2)) {
      capacity.A = entry.capacityAfter.A;
      capacity.B = entry.capacityAfter.B;
    }
    if (entry.leg === 1 && timeline[i + 1]?.leg === 2 && clamped > i + 1) {
      capacity.A = 24;
      capacity.B = 24;
    }
  }
  return {
    step: clamped,
    totalSteps: timeline.length,
    timeline,
    current,
    next,
    runningTotals: running,
    seatCapacity: current ? { ...current.capacityAfter } : capacity,
    finished: clamped === timeline.length,
    seed: log.seed,
    hash: log.hash,
  };
}

// One-line explanation of an entry, naming the bots instead of the seats:
// lower bid, tie broken by seat priority, opponent passed, or invalid bid.
export function explainEntry(log, entry) {
  const nameOf = (seat) => {
    const id = entry.seats[seat];
    const bot = log.bots.A.id === id ? log.bots.A : log.bots.B;
    return `${bot.name} ${bot.version} (seat ${seat})`;
  };
  if (!entry.winner) return `Nobody takes order ${entry.index + 1}. ${entry.reason}`;
  const winner = nameOf(entry.winner);
  const loserSeat = entry.winner === "A" ? "B" : "A";
  const loser = nameOf(loserSeat);
  let why;
  if (entry.valid.A && entry.valid.B && entry.bids.A === entry.bids.B) {
    why = `both bid ${entry.bids.A}; the tie goes to seat A by fixed priority`;
  } else if (entry.valid.A && entry.valid.B) {
    why = `${winner} bid lower, ${entry.bids[entry.winner]} vs ${entry.bids[loserSeat]}`;
  } else if (entry.problems[loserSeat] === "pass") {
    why = `${loser} passed`;
  } else {
    why = `${loser}'s bid was invalid — ${entry.problems[loserSeat]}`;
  }
  return `${winner} wins order ${entry.index + 1}: ${why}. Earns ${entry.earned} pts (bid ${entry.bids[entry.winner]} − cost ${entry.cost}), spends ${entry.size} capacity.`;
}
