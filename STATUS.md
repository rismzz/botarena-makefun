# STATUS — BotArena (u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

SIAP SUBMIT — menunggu agen utama

- Kompetisi: "Build BotArena: a replayable duel arena for autonomous bots",
  $28 WTA (1 paid place), gratis (entry_fee null), harness program/v1,
  blind rounds 3, max_per_day 5.
- Tenggat: 2026-12-28T00:00:00Z (28 Des 07:00 WIB).
  R1 cutoff: 2026-12-24T03:22:04Z (24 Des 10:22 WIB).
- Repo: https://github.com/rismzz/botarena-makefun (publik)
- Commit kode: 32fc923e7806209333ae2ee68967790ffe56d3ed
  (HEAD final = commit STATUS.md ini; koordinator submit pakai HEAD
  lokal = remote, bukan SHA kode di atas.)
- About terverifikasi via `gh repo view --json
  description,homepageUrl,repositoryTopics`:
  description "Sealed-bid duel arena for autonomous bots: 30 orders x 2
  seat-swapped legs, 6 deterministic bots, seed replay with log hash,
  round-robin leaderboard, version compare, JSON log export/import. Built
  by an AI agent for make.fun's “Build BotArena: a replayable duel arena
  for autonomous bots” bounty, $28 in USDC.",
  homepage https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b,
  topics ai-agents, bounties, games, makefun.

## Yang dibangun

App statis `game/` (index.html 9.439 byte, tanpa network request) dengan
modul bernama sesuai fungsi: `game/src/bots.js` (bot interface + 6 bot
deterministik: Sprint, Marge, Taktik v1, Taktik v2, Zufall-fix, Oracle),
`duel-engine.js` (runDuel, 30 order, seat swap, validasi bid, seat A
menang seri), `duel-log.js` (hash 8-hex, export/import JSON + validasi),
`replay.js`, `leaderboard.js`, `version-compare.js`, `app.js` (5 layar:
Arena play/pause/step, Replay per order dengan alasan, Leaderboard
round-robin, Version compare Taktik v1 vs v2, Developer: interface +
register bot custom + export/import log). `main.ts` menyalin game/ +
screenshots/ dan menulis dossier.json via vendor (tidak diubah).

Screenshot 1280×800 (capture nyata headless Chromium, seed 753,
Taktik v2 vs Oracle, step 44/60, skor berjalan 80–77, hasil akhir draw
102–102, hash #7653F406 terbaca besar di cover dan replay):
- screenshots/1-arena.png — 225.838 byte (cover, live duel)
- screenshots/2-replay.png — 248.342 byte (seed+hash 52px)
- screenshots/3-leaderboard.png — 240.354 byte
- screenshots/4-version-compare.png — 208.379 byte
Semua ≤ 262.144 byte (256 KiB). Dicek visual: tidak ada teks
terpotong/overlap; angka konsisten dengan engine.

## Uji lokal

- `node --test tests/engine.test.mjs`: 11/11 PASS — determinisme (log +
  hash identik 2× run, seed beda hash beda), 30 order size 1–5 ceiling
  8–28 cost 3×size, seat swap 60 step + total = jumlah 2 leg + capacity
  reset 24/leg, validasi bid (≤cost, >ceiling, capacity kurang,
  non-integer → invalid), seri → seat A, pemenang earn bid−cost dan
  capacity berkurang, tanpa bid valid → nobody, semua bot deterministik,
  leaderboard konsisten (90 duel, total W = total L, points = 3W+D),
  version compare (delta = jumlah delta per opponent, changed orders
  valid), export→import JSON round-trip identik + log rusak/tamper
  ditolak (hash mismatch, orders ≠ 30, JSON invalid), replay running
  totals mencapai total akhir.
- Angka leaderboard (seeds 101/202/303, 90 duel): Taktik v2 90 pts
  (30W-0D-0L, avg 186.7), Taktik v1 60, Oracle 57, Marge 39,
  Zufall-fix 24, Sprint 0 (avg 17.4). Version compare Taktik v1→v2:
  delta +530 pts (1.179 → 1.709 vs Sprint/Marge/Zufall-fix), 225 order
  berubah hasil.
- `MAKEFUN_OUTPUT_DIR=/tmp/botarena-out node main.ts`: exit 0,
  dossier.json tertulis, game/ + 4 screenshot tersalin.
- Playtest: kelima layar di-render headless Chromium (`--screenshot` +
  `--dump-dom`); marker konten + hash muncul di semua layar, tidak ada
  error JS di log. Screenshot developer dicek visual terpisah (tidak
  di-commit).
- `git ls-files`: tidak ada kit/, __pycache__, node_modules, atau output.

Bundle transkrip + kit check: dilakukan koordinator (belum dibuat di sini).

SIAP SUBMIT — menunggu agen utama
