// BotArena entrypoint (Node 22, standard library only).
//
// The app is the static site in game/ (index.html + ES modules under
// game/src/: duel-engine, bots, replay, leaderboard, version-compare,
// duel-log, app) plus the screenshots in screenshots/. This program hands
// it in: it copies game/ and screenshots/ beside this file to /output and
// writes /output/dossier.json, the summary the judge reads, with the
// vendored make.fun library (vendor/makefun-game.ts, unmodified).
//
// Serve locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// The scorer's caps: at most 4 screenshots of at most 256 KiB each, the
// game tree bounded, and a text budget for the dossier outline.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Fail loudly here, not in the grader, if the app shell is missing.
if (!existsSync(join(here, "game", "index.html"))) {
  console.error("main.ts: game/index.html is missing — nothing to hand in.");
  process.exit(1);
}

try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  const shots = readdirSync(join(out, "screenshots")).filter((name) => !name.startsWith("."));
  console.log(`BotArena handed in: game/ + ${shots.length} screenshots (${shots.join(", ")}) + dossier.json -> ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
