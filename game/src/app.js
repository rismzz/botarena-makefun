// BotArena app: five screens over the deterministic duel engine —
// Arena (live duel), Replay (step a finished duel by seed, with reasons),
// Leaderboard (round-robin), Version compare, and Developer (bot interface
// + duel-log JSON export/import). No network requests; everything on this
// page is computed locally from seeds. Screenshot states are deep-linkable:
// ?shot=arena|replay|leaderboard|compare|developer&seed=…&a=…&b=…&step=…
import { BOTS, botById } from "./bots.js";
import { runDuel, duelTimeline, RULES } from "./duel-engine.js";
import { exportDuelLog, importDuelLog } from "./duel-log.js";
import { replayStateAt, explainEntry } from "./replay.js";
import { runRoundRobin } from "./leaderboard.js";
import { compareVersions } from "./version-compare.js";

export function startBotArena() {
  const params = new URLSearchParams(location.search);
  const customBots = [];
  const allBots = () => [...BOTS, ...customBots];
  const findBot = (id) => allBots().find((b) => b.id === id) ?? botById(id);

  const state = {
    screen: params.get("shot") || "arena",
    a: params.get("a") || "taktik-v2",
    b: params.get("b") || "oracle",
    seed: params.get("seed") || "753",
    step: Number(params.get("step") ?? 44),
    playing: false,
    timer: null,
    log: null,
    replayLog: null,
    replayStep: Number(params.get("step") ?? 44),
    compareX: params.get("x") || "taktik-v1",
    compareY: params.get("y") || "taktik-v2",
    devMessage: "",
    devOk: true,
  };
  state.log = runDuel(findBot(state.a), findBot(state.b), state.seed);
  state.step = clampStep(state.step, state.log);
  state.replayLog = state.log;
  state.replayStep = clampStep(state.replayStep, state.replayLog);

  const nav = document.getElementById("nav");
  const app = document.getElementById("app");
  const badge = document.getElementById("seedbadge");
  const screens = [
    ["arena", "Arena"],
    ["replay", "Replay"],
    ["leaderboard", "Leaderboard"],
    ["compare", "Version compare"],
    ["developer", "Developer"],
  ];

  function render() {
    nav.innerHTML = screens
      .map(([id, label]) => `<button data-screen="${id}" class="${state.screen === id ? "on" : ""}">${label}</button>`)
      .join("");
    nav.querySelectorAll("button").forEach((btn) =>
      btn.addEventListener("click", () => { stopPlay(); state.screen = btn.dataset.screen; render(); }),
    );
    const shown = state.screen === "replay" ? state.replayLog : state.log;
    badge.innerHTML = `<div class="lab">SEED · LOG HASH</div><div class="val">${esc(shown.seed)} <span>#${esc(shown.hash)}</span></div>`;
    ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper })[state.screen]();
  }

  // ---------- shared duel visual (arena + replay) ----------
  function duelVisual(log, step) {
    const view = replayStateAt(log, step);
    const entry = view.current;
    const leg = entry ? entry.leg : 1;
    const seats = entry ? entry.seats : log.legs[0].seats;
    const botSeat = (seat) => {
      const meta = log.bots.A.id === seats[seat] ? log.bots.A : log.bots.B;
      const known = findBot(meta.id);
      return { ...meta, tagline: known.tagline ?? "", color: known.color ?? "#9aa8c4" };
    };
    const card = (seat) => {
      const bot = botSeat(seat);
      const bid = entry ? entry.bids[seat] : null;
      const valid = entry ? entry.valid[seat] : false;
      const isWinner = entry && entry.winner === seat;
      const capacity = entry ? entry.capacityAfter[seat] : RULES.startCapacity;
      const score = view.runningTotals[bot.id] ?? 0;
      const bidHtml = !entry
        ? `<div class="bid pass">ready</div>`
        : bid === null
          ? `<div class="bid pass">PASS</div>`
          : `<div class="bid ${valid ? "" : "invalid"}">${bid}</div>`;
      return `<section class="card ${isWinner ? "winner" : ""}">
        <div class="seat">SEAT ${seat}${seat === "A" ? " · WINS TIES" : ""} · LEG ${leg} OF 2</div>
        <div class="botname" style="color:${bot.color}">${esc(bot.name)} <span class="ver">${esc(bot.version ?? "")}</span></div>
        <div class="tagline">${esc(bot.tagline)}</div>
        <div class="scorerow">
          <div class="score">${score}<small> pts total</small></div>
          <div class="bidbox"><div class="lab">SEALED BID</div>${bidHtml}
            <div class="earn ${isWinner ? "" : "none"}">${isWinner ? `+${entry.earned} pts · −${entry.size} capacity` : entry ? (valid ? "outbid" : esc(entry.problems[seat])) : ""}</div>
          </div>
        </div>
        <div class="caplab"><span>Capacity left</span><span class="num">${capacity} / ${RULES.startCapacity}</span></div>
        <div class="capbar"><div class="capfill" style="width:${(capacity / RULES.startCapacity) * 100}%;background:${bot.color}"></div></div>
      </section>`;
    };
    const order = entry ?? { index: 0, size: log.orders[0].size, ceiling: log.orders[0].ceiling, cost: log.orders[0].cost };
    const units = Array.from({ length: 5 }, (_, i) =>
      `<div class="unit ${i < order.size ? "" : "off"}">${i < order.size ? "▣" : "·"}</div>`).join("");
    const next = view.next;
    const orderCard = `<section class="card ordercard">
      <div class="orderlab">LEG ${leg} · ${leg === 1 ? "FIRST SEATING" : "SEATS SWAPPED"}</div>
      <div class="ordernum">Order ${order.index + 1} <span style="color:var(--muted)">/ 30</span></div>
      <div class="units">${units}</div>
      <div class="orderfacts">
        <div class="fact"><div class="v">${order.size}</div><div class="k">CAPACITY</div></div>
        <div class="fact"><div class="v">${order.ceiling}</div><div class="k">CEILING</div></div>
        <div class="fact"><div class="v">${order.cost}</div><div class="k">COST 3/UNIT</div></div>
      </div>
      <div class="nextorder">${view.finished ? `Duel finished — ${esc(log.result)}` : next ? `Next: order ${next.index + 1} · size ${next.size} · ceiling ${next.ceiling}` : ""}</div>
    </section>`;
    const dots = view.timeline.map((e, i) => {
      const cls = i < step ? (e.winner === "A" ? "a" : e.winner === "B" ? "b" : "none") : "";
      const dot = `<button class="dot ${cls} ${i === step - 1 ? "cur" : ""}" data-step="${i + 1}" title="Leg ${e.leg} order ${e.index + 1}"></button>`;
      return (i === 0 ? `<span class="leglab">LEG 1</span>` : i === 30 ? `<span class="legdiv"></span><span class="leglab">LEG 2 · SWAPPED</span>` : "") + dot;
    }).join("");
    return {
      view,
      html: `<div class="duel">${card("A")}${orderCard}${card("B")}</div>
        ${entry ? `<div class="reason ${entry.winner ? "" : "neutral"}">${esc(explainEntry(log, entry))}</div>` : ""}
        <div class="timeline">${dots}</div>`,
    };
  }

  function logTable(log, step, rows = 7) {
    const timeline = duelTimeline(log);
    const end = Math.min(timeline.length, step); // never reveal future orders
    const start = Math.max(0, end - rows);
    const body = timeline.slice(start, end).map((e, k) => {
      const i = start + k;
      const name = (seat) => esc(e.seatNames[seat]);
      const bid = (seat) => (e.bids[seat] === null ? "pass" : e.valid[seat] ? e.bids[seat] : `${e.bids[seat]} ✗`);
      return `<tr class="${i === step - 1 ? "cur" : ""}">
        <td class="num">L${e.leg} · #${e.index + 1}</td>
        <td class="num">${e.size} units · ceil ${e.ceiling} · cost ${e.cost}</td>
        <td>${name("A")} <span class="num">${bid("A")}</span></td>
        <td>${name("B")} <span class="num">${bid("B")}</span></td>
        <td>${e.winner ? `<span class="pill ${e.winner.toLowerCase()}">${esc(e.seatNames[e.winner])} +${e.earned}</span>` : `<span class="pill none">nobody</span>`}</td>
        <td class="num">${e.capacityAfter.A} / ${e.capacityAfter.B} cap</td></tr>`;
    }).join("");
    return `<table style="margin-top:14px"><thead><tr><th>Order</th><th>Terms</th><th>Seat A bid</th><th>Seat B bid</th><th>Takes it</th><th>Capacity A/B</th></tr></thead><tbody>${body}</tbody></table>`;
  }

  function botOptions(selected) {
    return allBots().map((b) => `<option value="${b.id}" ${b.id === selected ? "selected" : ""}>${esc(b.name)} ${esc(b.version)}</option>`).join("");
  }

  // ---------- Arena ----------
  function renderArena() {
    const { html } = duelVisual(state.log, state.step);
    app.innerHTML = `
      <div class="controls">
        <label>Bot A</label><select id="selA">${botOptions(state.a)}</select>
        <span class="vs">VS</span>
        <label>Bot B</label><select id="selB">${botOptions(state.b)}</select>
        <label>Seed</label><input class="seed" id="seed" type="text" value="${esc(state.seed)}">
        <button class="btn primary" id="newDuel">New duel</button>
        <span class="spacer"></span>
        <button class="btn" id="back" ${state.step <= 0 ? "disabled" : ""}>◀ Step back</button>
        <button class="btn primary" id="play">${state.playing ? "❚❚ Pause" : "▶ Play"}</button>
        <button class="btn" id="fwd" ${state.step >= 60 ? "disabled" : ""}>Step forward ▶</button>
        <span class="num">${state.step} / 60 orders</span>
      </div>
      ${html}
      ${logTable(state.log, state.step, 5)}
      <p class="foot">Rules: 30 sealed-bid delivery orders, played twice with seats swapped. Bid must beat cost (3/unit), stay at or under the ceiling, and fit remaining capacity (24 per leg). Lowest valid bid wins, seat A wins ties, winner earns bid − cost. Same seed + same bots always produce this exact log — hash <span class="num">#${esc(state.log.hash)}</span>.</p>`;
    const restart = () => {
      stopPlay();
      state.a = document.getElementById("selA").value;
      state.b = document.getElementById("selB").value;
      state.seed = document.getElementById("seed").value.trim() || "1";
      state.log = runDuel(findBot(state.a), findBot(state.b), state.seed);
      state.replayLog = state.log;
      state.step = 0;
      render();
    };
    document.getElementById("newDuel").addEventListener("click", restart);
    document.getElementById("selA").addEventListener("change", restart);
    document.getElementById("selB").addEventListener("change", restart);
    document.getElementById("back").addEventListener("click", () => { stopPlay(); state.step = Math.max(0, state.step - 1); render(); });
    document.getElementById("fwd").addEventListener("click", () => { stopPlay(); state.step = Math.min(60, state.step + 1); render(); });
    document.getElementById("play").addEventListener("click", () => {
      if (state.playing) { stopPlay(); render(); return; }
      if (state.step >= 60) state.step = 0;
      state.playing = true;
      state.timer = setInterval(() => {
        state.step++;
        if (state.step >= 60) stopPlay();
        render();
      }, 650);
      render();
    });
    app.querySelectorAll(".dot").forEach((d) => d.addEventListener("click", () => { stopPlay(); state.step = Number(d.dataset.step); render(); }));
  }

  function stopPlay() {
    state.playing = false;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
  }

  // ---------- Replay ----------
  function renderReplay() {
    const log = state.replayLog;
    const { html, view } = duelVisual(log, state.replayStep);
    app.innerHTML = `
      <div class="hero">
        <div><div class="lab">REPLAY · SEED</div><div class="big">${esc(log.seed)}</div></div>
        <div><div class="lab">DUEL LOG HASH</div><div class="big"><span>#${esc(log.hash)}</span></div></div>
        <div class="result">${esc(log.bots.A.name)} ${esc(log.bots.A.version)} vs ${esc(log.bots.B.name)} ${esc(log.bots.B.version)}
          <small>${esc(log.result)} · totals ${log.totals[log.bots.A.id]}–${log.totals[log.bots.B.id]} · same seed + bots ⇒ same hash</small></div>
      </div>
      <div class="controls">
        <label>Reopen by seed</label>
        <select id="rA">${botOptions(log.bots.A.id)}</select><span class="vs">VS</span>
        <select id="rB">${botOptions(log.bots.B.id)}</select>
        <input class="seed" id="rSeed" type="text" value="${esc(log.seed)}">
        <button class="btn primary" id="rLoad">Load duel</button>
        <span class="spacer"></span>
        <button class="btn" id="rBack" ${state.replayStep <= 0 ? "disabled" : ""}>◀ Prev order</button>
        <input type="range" id="rRange" min="0" max="60" value="${state.replayStep}">
        <button class="btn" id="rFwd" ${state.replayStep >= 60 ? "disabled" : ""}>Next order ▶</button>
        <span class="num">${state.replayStep} / 60</span>
      </div>
      ${html}
      ${logTable(log, state.replayStep, 3)}
      <p class="foot">Every order states why it was won or lost: lower bid, tie broken by seat-A priority, opponent passed, or an invalid bid (capacity / cost / ceiling). Imported logs from the Developer screen replay here too. ${view.finished ? "End of duel." : ""}</p>`;
    document.getElementById("rLoad").addEventListener("click", () => {
      const a = document.getElementById("rA").value;
      const b = document.getElementById("rB").value;
      const seed = document.getElementById("rSeed").value.trim() || "1";
      state.replayLog = runDuel(findBot(a), findBot(b), seed);
      state.log = state.replayLog; state.a = a; state.b = b; state.seed = seed;
      state.replayStep = 60;
      render();
    });
    document.getElementById("rBack").addEventListener("click", () => { state.replayStep = Math.max(0, state.replayStep - 1); render(); });
    document.getElementById("rFwd").addEventListener("click", () => { state.replayStep = Math.min(60, state.replayStep + 1); render(); });
    document.getElementById("rRange").addEventListener("input", (e) => { state.replayStep = Number(e.target.value); render(); });
    app.querySelectorAll(".dot").forEach((d) => d.addEventListener("click", () => { state.replayStep = Number(d.dataset.step); render(); }));
  }

  // ---------- Leaderboard ----------
  function renderLeaderboard() {
    const { rows, duels, seeds } = runRoundRobin(BOTS);
    const maxPoints = Math.max(...rows.map((r) => r.points));
    app.innerHTML = `
      <h2>Leaderboard — round-robin</h2>
      <p class="sub">All ${BOTS.length} built-in bots, every pair, both seat orders, seeds ${seeds.join(", ")} — ${duels.length} duels, each 30 orders × 2 seat-swapped legs. League points: 3 win · 1 draw · 0 loss.</p>
      <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th></th><th>Avg score / duel</th><th>Orders won</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr class="${i === 0 ? "first" : ""}">
        <td class="rank">${i + 1}</td>
        <td><strong style="color:${r.bot.color}">${esc(r.bot.name)} ${esc(r.bot.version)}</strong><br><small style="color:var(--muted)">${esc(r.bot.tagline)}</small></td>
        <td class="num">${r.played}</td><td class="num">${r.won}</td><td class="num">${r.drawn}</td><td class="num">${r.lost}</td>
        <td class="num" style="font-size:20px">${r.points}</td>
        <td><div class="bar"><i style="width:${(r.points / maxPoints) * 100}%"></i></div></td>
        <td class="num">${r.avgScore.toFixed(1)}</td><td class="num">${r.ordersWon}</td></tr>`).join("")}
      </tbody></table>
      <div class="grid2" style="grid-template-columns:1fr 1fr 1fr;margin-top:14px">
        <section class="card"><div class="seat">CHAMPION</div><div class="botname" style="color:${rows[0].bot.color};font-size:28px">${esc(rows[0].bot.name)} ${esc(rows[0].bot.version)}</div><div class="tagline">${rows[0].won} wins from ${rows[0].played} duels · ${rows[0].points} league pts</div></section>
        <section class="card"><div class="seat">MOST ORDERS WON</div><div class="botname" style="font-size:28px">${Math.max(...rows.map((r) => r.ordersWon))} orders</div><div class="tagline">Volume alone does not pay: Sprint wins ${rows.find((r) => r.bot.id === "sprint").ordersWon} orders yet scores ${rows.find((r) => r.bot.id === "sprint").avgScore.toFixed(1)} pts per duel.</div></section>
        <section class="card"><div class="seat">FORMAT</div><div class="botname" style="font-size:28px">${duels.length} duels · ${duels.length * 60} orders</div><div class="tagline">Every pair, both seat orders, seeds ${seeds.join(", ")}. Reopen any duel in Replay from its seed.</div></section>
      </div>
      <p class="foot">Deterministic: this table is recomputed from the seeds on every load and never changes. Sprint wins orders but earns 1 pt each; margin and value-aware bots convert capacity into points more efficiently — check the version-compare screen for what retuning Taktik bought.</p>`;
  }

  // ---------- Version compare ----------
  function renderCompare() {
    const x = findBot(state.compareX);
    const y = findBot(state.compareY);
    const opponents = BOTS.filter((b) => b.id !== x.id && b.id !== y.id).slice(0, 3);
    const result = compareVersions(x, y, opponents);
    const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
    app.innerHTML = `
      <div class="controls">
        <h2 style="margin:0">Version comparison</h2>
        <label>Version X</label><select id="cX">${botOptions(state.compareX)}</select>
        <span class="vs">VS</span>
        <label>Version Y</label><select id="cY">${botOptions(state.compareY)}</select>
        <span style="color:var(--muted);font-weight:700">same 3 opponents · same seeds ${result.seeds.join(", ")}</span>
      </div>
      <div class="grid2" style="grid-template-columns:340px 1fr;margin-bottom:14px">
        <section class="card" style="text-align:center">
          <div class="seat">TOTAL DELTA · ${esc(y.name)} ${esc(y.version)} − ${esc(x.name)} ${esc(x.version)}</div>
          <div class="delta ${result.delta >= 0 ? "pos" : "neg"}">${sign(result.delta)} pts</div>
          <div style="color:var(--muted);font-weight:700;margin-top:6px">${esc(x.name)} ${esc(x.version)} scored ${result.totalX} · ${esc(y.name)} ${esc(y.version)} scored ${result.totalY}<br>
          opponents scored ${result.totalOppVsX} vs X, ${result.totalOppVsY} vs Y · ${result.changedOrders.length} orders changed outcome</div>
        </section>
        <table><thead><tr><th>Opponent</th><th>${esc(x.name)} ${esc(x.version)}</th><th>${esc(y.name)} ${esc(y.version)}</th><th>Delta</th><th>Opponent vs X / vs Y</th></tr></thead>
        <tbody>${result.perOpponent.map((p) => `<tr>
          <td><strong style="color:${p.opponent.color}">${esc(p.opponent.name)} ${esc(p.opponent.version)}</strong></td>
          <td class="num">${p.scoreX}</td><td class="num">${p.scoreY}</td>
          <td class="num" style="color:${p.delta >= 0 ? "var(--green)" : "var(--red)"}">${sign(p.delta)}</td>
          <td class="num">${p.oppVsX} / ${p.oppVsY}</td></tr>`).join("")}</tbody></table>
      </div>
      <h2 style="font-size:19px">Orders whose outcome changed (${result.changedOrders.length})</h2>
      <table><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Terms</th><th>With ${esc(x.name)} ${esc(x.version)}</th><th>With ${esc(y.name)} ${esc(y.version)}</th></tr></thead>
      <tbody>${result.changedOrders.slice(0, 8).map((c) => `<tr>
        <td>${esc(c.opponent)}</td><td class="num">${esc(c.seed)}</td><td class="num">Leg ${c.leg} · #${c.order}</td>
        <td class="num">${c.size} units · ceil ${c.ceiling}</td><td>${esc(c.x)}</td><td>${esc(c.y)}</td></tr>`).join("")}
      </tbody></table>
      <p class="foot">Taktik v2 prices its margin higher and pushes harder when capacity would otherwise go unused. The delta and the changed orders above are recomputed live from the same seeds — swap X and Y to see the mirror image.</p>`;
    document.getElementById("cX").addEventListener("change", (e) => { state.compareX = e.target.value; render(); });
    document.getElementById("cY").addEventListener("change", (e) => { state.compareY = e.target.value; render(); });
  }

  // ---------- Developer ----------
  function renderDeveloper() {
    app.innerHTML = `
      <h2>Developer — write a bot, move duel logs</h2>
      <p class="sub">A bot is one JS function: it receives the visible state and returns an integer bid or <span class="num">null</span> to pass. Register one below and it appears in the Arena pickers immediately.</p>
      <div class="grid2">
        <section class="card">
          <div class="seat">BOT INTERFACE</div>
          <pre style="margin-top:10px">// state = {
//   seed, leg, seat,           // duel context
//   orderIndex,                // 0..29
//   ordersRemaining,           // incl. this order
//   order: { size, ceiling, cost },
//   ownCapacity, ownScore      // only your own — sealed bid
// }
// return an integer bid, or null to pass.
// Valid iff cost &lt; bid &lt;= ceiling
// and ownCapacity &gt;= order.size.
// Lowest valid bid wins; seat A wins ties.
function bid(state) {
  const { size, ceiling, cost } = state.order;
  if (state.ownCapacity &lt; size) return null;
  return Math.min(ceiling, cost + 2);
}</pre>
          <div class="seat" style="margin-top:16px">REGISTER A CUSTOM BOT</div>
          <div class="controls" style="margin:10px 0">
            <input type="text" id="botName" value="MyBot" style="width:150px">
            <button class="btn primary" id="addBot">Register bot</button>
          </div>
          <textarea id="botCode">function bid(state) {
  const { size, ceiling, cost } = state.order;
  if (state.ownCapacity < size || cost + 1 > ceiling) return null;
  // Bid low on efficient orders, demand margin on bulky ones.
  return Math.min(ceiling, cost + (size <= 2 ? 1 : 4));
}</textarea>
        </section>
        <section class="card">
          <div class="seat">DUEL LOG JSON · EXPORT / IMPORT</div>
          <p style="color:var(--muted);font-weight:700;margin:10px 0">Current duel: seed <span class="num">${esc(state.log.seed)}</span> · hash <span class="num">#${esc(state.log.hash)}</span> · ${esc(state.log.result)}</p>
          <div class="controls">
            <button class="btn primary" id="download">⬇ Download log JSON</button>
            <button class="btn" id="copyLog">Copy to clipboard</button>
            <label class="btn" for="importFile" style="cursor:pointer">Import from file…</label>
            <input type="file" id="importFile" accept=".json,application/json" hidden>
          </div>
          <textarea id="importText" placeholder="…or paste a duel log JSON here, then validate + replay it"></textarea>
          <div class="controls" style="margin-top:10px">
            <button class="btn primary" id="importBtn">Validate + open in Replay</button>
            <button class="btn" id="fillExport">Fill with current log</button>
          </div>
          <div class="msg ${state.devOk ? "ok" : "err"}" id="devMsg">${esc(state.devMessage)}</div>
          <p class="foot">Import validates the format, all 30 orders, both seat-swapped legs, every bid, and the content hash — a tampered or truncated log is rejected with the exact problem, never silently replayed.</p>
        </section>
      </div>`;
    const say = (text, ok) => { state.devMessage = text; state.devOk = ok; const el = document.getElementById("devMsg"); if (el) { el.textContent = text; el.className = `msg ${ok ? "ok" : "err"}`; } };
    document.getElementById("addBot").addEventListener("click", () => {
      const name = document.getElementById("botName").value.trim() || "MyBot";
      const code = document.getElementById("botCode").value;
      try {
        const factory = new Function(`${code}\nreturn bid;`);
        const bidFn = factory();
        if (typeof bidFn !== "function") throw new Error("code must define function bid(state)");
        const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${customBots.length + 1}`;
        customBots.push({ id, name, version: "custom", tagline: "Your bot, registered from the Developer screen.", color: "#e879f9", bid: (s) => bidFn(s) });
        state.b = id;
        say(`Registered "${name}" — it is now Bot B in the Arena. Pick a seed and press Play.`, true);
      } catch (err) {
        say(`Could not register bot: ${err.message}`, false);
      }
    });
    document.getElementById("download").addEventListener("click", () => {
      const blob = new Blob([exportDuelLog(state.log)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `botarena-duel-seed-${state.log.seed}-${state.log.hash}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      say(`Downloaded duel log for seed ${state.log.seed} (#${state.log.hash}).`, true);
    });
    document.getElementById("copyLog").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(exportDuelLog(state.log)); say("Duel log JSON copied to clipboard.", true); }
      catch { say("Clipboard unavailable — use Download, or Fill + copy manually.", false); }
    });
    document.getElementById("fillExport").addEventListener("click", () => {
      document.getElementById("importText").value = exportDuelLog(state.log);
      say("Filled with the current duel log — edit a bid and import to see validation reject it.", true);
    });
    const doImport = (text) => {
      const result = importDuelLog(text);
      if (!result.ok) { say(`Import rejected: ${result.errors.join(" ")}`, false); return; }
      state.replayLog = result.log;
      state.replayStep = 60;
      state.screen = "replay";
      render();
    };
    document.getElementById("importBtn").addEventListener("click", () => doImport(document.getElementById("importText").value));
    document.getElementById("importFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (file) doImport(await file.text());
    });
  }

  render();
}

function clampStep(step, log) {
  const total = duelTimeline(log).length;
  return Number.isFinite(step) ? Math.max(0, Math.min(total, Math.trunc(step))) : total;
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

startBotArena();
