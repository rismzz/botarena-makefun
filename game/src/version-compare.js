// Version comparison: two versions of a bot (e.g. Taktik v1 vs Taktik v2)
// face the same three opponents on the same seeds. Reports the score delta
// per opponent and every individual order whose outcome changed between
// the versions — the diff a developer actually wants before shipping v2.
import { runDuel } from "./duel-engine.js";

export function compareVersions(versionX, versionY, opponents, seeds = [101, 202, 303]) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let totalOppVsX = 0;
  let totalOppVsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppVsX = 0;
    let oppVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, `${seed}`);
      const logY = runDuel(versionY, opponent, `${seed}`);
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      oppVsX += logX.totals[opponent.id];
      oppVsY += logY.totals[opponent.id];
      changedOrders.push(...diffDuelOrders(logX, logY, versionX, versionY, opponent, seed));
    }
    perOpponent.push({
      opponent,
      scoreX,
      scoreY,
      delta: scoreY - scoreX,
      oppVsX,
      oppVsY,
      duels: seeds.length,
    });
    totalX += scoreX; totalY += scoreY;
    totalOppVsX += oppVsX; totalOppVsY += oppVsY;
  }
  return {
    versionX,
    versionY,
    opponents,
    seeds,
    perOpponent,
    totalX,
    totalY,
    delta: totalY - totalX,
    totalOppVsX,
    totalOppVsY,
    changedOrders,
  };
}

// Order-by-order diff of two duels on the same seed: same orders, same
// opponent, only the version under test differs. An order "changed" when
// who takes it (version bot / opponent / nobody) or the points earned differ.
function diffDuelOrders(logX, logY, versionX, versionY, opponent, seed) {
  const changed = [];
  const outcome = (entry, versionId) =>
    entry.winnerBotId === null ? "nobody" : entry.winnerBotId === versionId ? "version" : "opponent";
  for (let leg = 0; leg < 2; leg++) {
    for (let i = 0; i < 30; i++) {
      const ex = logX.legs[leg].entries[i];
      const ey = logY.legs[leg].entries[i];
      const ox = outcome(ex, versionX.id);
      const oy = outcome(ey, versionY.id);
      const earnedX = ox === "version" ? ex.earned : 0;
      const earnedY = oy === "version" ? ey.earned : 0;
      if (ox !== oy || earnedX !== earnedY) {
        changed.push({
          opponent: `${opponent.name} ${opponent.version}`,
          seed: String(seed),
          leg: leg + 1,
          order: i + 1,
          size: ex.size,
          ceiling: ex.ceiling,
          x: `${label(ox, versionX, opponent)}${ox === "version" ? ` +${earnedX}` : ""}`,
          y: `${label(oy, versionY, opponent)}${oy === "version" ? ` +${earnedY}` : ""}`,
        });
      }
    }
  }
  return changed;
}

function label(outcome, version, opponent) {
  if (outcome === "version") return `${version.name} ${version.version}`;
  if (outcome === "opponent") return `${opponent.name} ${opponent.version}`;
  return "nobody";
}
