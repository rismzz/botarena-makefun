// Leaderboard: round-robin over all built-in bots. Every pair meets on
// several seeds, in both seat orders (each duel already contains the
// seat-swapped second leg, so a pairing is 2 seat orders × seeds duels).
// League points: 3 for a duel win, 1 for a draw, 0 for a loss.
import { runDuel } from "./duel-engine.js";

export function runRoundRobin(bots, seeds = [101, 202, 303]) {
  const table = new Map(
    bots.map((bot) => [
      bot.id,
      { bot, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0, ordersWon: 0 },
    ]),
  );
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = runDuel(first, second, `${seed}`);
          duels.push(log);
          record(table.get(first.id), table.get(second.id), log);
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || a.bot.name.localeCompare(b.bot.name));
  return { rows, duels, seeds };
}

function record(rowA, rowB, log) {
  const scoreA = log.totals[rowA.bot.id];
  const scoreB = log.totals[rowB.bot.id];
  rowA.played++; rowB.played++;
  rowA.scoreFor += scoreA; rowA.scoreAgainst += scoreB;
  rowB.scoreFor += scoreB; rowB.scoreAgainst += scoreA;
  for (const leg of log.legs) {
    for (const entry of leg.entries) {
      if (entry.winnerBotId === rowA.bot.id) rowA.ordersWon++;
      if (entry.winnerBotId === rowB.bot.id) rowB.ordersWon++;
    }
  }
  if (scoreA === scoreB) {
    rowA.drawn++; rowB.drawn++;
    rowA.points += 1; rowB.points += 1;
  } else if (scoreA > scoreB) {
    rowA.won++; rowB.lost++; rowA.points += 3;
  } else {
    rowB.won++; rowA.lost++; rowB.points += 3;
  }
}
