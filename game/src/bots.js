// Bot interface + the built-in deterministic bots.
//
// A bot is a plain object: { id, name, version, tagline, bid(state) }.
// state is everything a bot may see on one order (sealed bid, so never the
// opponent's bid): { seed, leg, seat, orderIndex, ordersRemaining,
// order: { size, ceiling, cost }, ownCapacity, ownScore }.
// bid(state) returns one integer bid, or null to pass. A bid only counts if
// cost < bid <= ceiling and ownCapacity >= order.size (the engine enforces
// this; bots below also check it themselves). A bot that needs per-duel
// state (Zufall-fix) may instead provide createBidder(seed, seat, leg),
// returning a bid(state) function; the engine calls it fresh for every leg,
// which keeps every duel perfectly reproducible from its seed.
export const BOTS = [
  sprintBot(),
  margeBot(),
  taktikBot("taktik-v1", "Taktik", "v1", { greed: 0.30, reserve: 0.60, latePush: 0.08 }),
  taktikBot("taktik-v2", "Taktik", "v2", { greed: 0.46, reserve: 0.34, latePush: 0.38 }),
  zufallBot(),
  oracleBot(),
];

export function botById(id) {
  return BOTS.find((bot) => bot.id === id) ?? BOTS[0];
}

// The smallest legal bid for an order, or null when no legal bid exists.
export function lowestValidBid(state) {
  const { size, ceiling, cost } = state.order;
  if (state.ownCapacity < size || cost + 1 > ceiling) return null;
  return cost + 1;
}

function clampBid(state, bid) {
  const low = lowestValidBid(state);
  if (low === null) return null;
  return Math.max(low, Math.min(state.order.ceiling, Math.round(bid)));
}

// Sprint: bid the bare minimum (cost + 1) on everything it can carry.
// Wins almost every contested order, earns 1 point each, burns capacity fast.
function sprintBot() {
  return {
    id: "sprint",
    name: "Sprint",
    version: "v1",
    tagline: "Lowest legal bid, every order — pure volume.",
    color: "#ffb020",
    bid: (state) => lowestValidBid(state),
  };
}

// Marge: asks for a fat margin — about 55% of the headroom above cost —
// and passes when the ceiling leaves almost nothing on the table.
function margeBot() {
  return {
    id: "marge",
    name: "Marge",
    version: "v1",
    tagline: "Holds out for margin; passes on thin ceilings.",
    color: "#ff5d8f",
    bid(state) {
      const { ceiling, cost } = state.order;
      const headroom = ceiling - cost;
      if (headroom < 3) return null;
      return clampBid(state, cost + Math.max(2, Math.ceil(headroom * 0.55)));
    },
  };
}

// Taktik: adaptive. It compares remaining capacity with the orders still to
// come: capacity-rich late in a leg it bids low to convert spare units into
// points; capacity-poor it gets picky and only bids where the margin per
// capacity unit is worth spending. v1 and v2 are the same strategy with
// different parameters (v2 prices margin higher and pushes harder late) — the pair
// the version-comparison screen is built around.
function taktikBot(id, name, version, params) {
  return {
    id,
    name,
    version,
    tagline:
      version === "v1"
        ? "Adaptive: capacity vs. orders left decides the bid."
        : "Adaptive, retuned: prices margin, harder late push.",
    color: version === "v1" ? "#38bdf8" : "#818cf8",
    bid(state) {
      const { size, ceiling, cost } = state.order;
      const headroom = ceiling - cost;
      if (headroom < 1 || state.ownCapacity < size) return null;
      const ordersLeft = Math.max(1, state.ordersRemaining);
      // Expected demand ahead: average order size is 3 units.
      const scarcity = state.ownCapacity / (ordersLeft * 3);
      const marginPerUnit = headroom / size;
      if (scarcity < params.reserve && marginPerUnit < 2.2) return null;
      let share = params.greed;
      if (scarcity > 0.9) share -= params.latePush; // spare capacity: go low
      else if (scarcity < 0.35) share += 0.25; // scarce: make it pay
      return clampBid(state, cost + Math.max(1, Math.ceil(headroom * share)));
    },
  };
}

// Zufall-fix: seeded pseudo-random. The same seed, seat and leg always
// produce the same bids, so its duels replay exactly like everyone else's.
function zufallBot() {
  return {
    id: "zufall-fix",
    name: "Zufall-fix",
    version: "v1",
    tagline: "Seeded pseudo-random bids — chaotic, but replayable.",
    color: "#34d399",
    createBidder(seed, seat, leg) {
      let a = hashSeed(`${seed}|zufall-fix|${seat}|${leg}`);
      const next = () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      return (state) => {
        const low = lowestValidBid(state);
        if (low === null) return null;
        if (next() < 0.15) return null; // passes about one order in seven
        const span = state.order.ceiling - low;
        return low + Math.floor(next() * (span + 1));
      };
    },
  };
}

// Oracle: value-aware. It prices capacity: an order is only worth winning
// when the achievable margin per capacity unit beats the going rate, and it
// shades its bid by how efficient the order is (small size, high ceiling =
// bid low to secure it; bulky, thin ceiling = demand more or pass).
function oracleBot() {
  return {
    id: "oracle",
    name: "Oracle",
    version: "v1",
    tagline: "Prices every capacity unit before it bids.",
    color: "#f472b6",
    bid(state) {
      const { size, ceiling, cost } = state.order;
      const headroom = ceiling - cost;
      if (headroom < 1 || state.ownCapacity < size) return null;
      const efficiency = headroom / size; // best possible margin per unit
      const ordersLeft = Math.max(1, state.ordersRemaining);
      const capacityPressure = state.ownCapacity / (ordersLeft * 3);
      // Walk away from bulky, thin orders while capacity is still precious.
      if (efficiency < 1.1 && capacityPressure < 0.75) return null;
      if (efficiency < 0.6) return null;
      // Efficient orders: bid just above cost to lock them in. Inefficient
      // ones: only take them at a price that compensates for the capacity.
      const share = efficiency >= 3 ? 0.48 : efficiency >= 1.8 ? 0.62 : 0.80;
      return clampBid(state, cost + Math.max(1, Math.ceil(headroom * share)));
    },
  };
}

// Small string hash (FNV-1a) so textual seeds work everywhere.
export function hashSeed(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
