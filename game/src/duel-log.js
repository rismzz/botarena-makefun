// Duel log identity + JSON export/import with validation.
//
// Every duel produces one self-contained JSON log (seed, bots, the 30
// orders, both seat-swapped legs with every bid and reason, totals). The
// short hash below fingerprints the log's content: same seed + same bots →
// same log → same hash, which is what the replay screen displays so a duel
// can be identified and checked at a glance. Export is the log as JSON;
// import validates the shape and the hash before the log may be replayed.
export function hashDuelLog(log) {
  const { hash, ...content } = log;
  const text = stableStringify(content);
  // cyrb53: fast, deterministic, good avalanche for a short fingerprint.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return value.toString(16).toUpperCase().padStart(12, "0").slice(-8);
}

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

// Parse + validate an imported duel log. Returns { ok, log } or
// { ok: false, errors: [...] } with every problem found, in plain words.
export function importDuelLog(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${err.message}`] };
  }
  const errors = validateDuelLog(log);
  if (errors.length > 0) return { ok: false, errors };
  if (log.hash !== undefined && log.hash !== hashDuelLog(log)) {
    return {
      ok: false,
      errors: [`Hash mismatch: log claims ${log.hash}, content hashes to ${hashDuelLog(log)}. The log was edited or corrupted.`],
    };
  }
  if (log.hash === undefined) log.hash = hashDuelLog(log);
  return { ok: true, log, errors: [] };
}

export function validateDuelLog(log) {
  const errors = [];
  if (!log || typeof log !== "object") return ["Log is not a JSON object."];
  if (log.format !== "botarena-duel-log") errors.push(`format must be "botarena-duel-log" (got ${JSON.stringify(log.format)}).`);
  if (log.version !== 1) errors.push(`version must be 1 (got ${JSON.stringify(log.version)}).`);
  if (typeof log.seed !== "string" || log.seed === "") errors.push("seed must be a non-empty string.");
  for (const seat of ["A", "B"]) {
    const bot = log.bots?.[seat];
    if (!bot || typeof bot.id !== "string" || typeof bot.name !== "string") {
      errors.push(`bots.${seat} must have string id and name.`);
    }
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    errors.push(`orders must be an array of exactly 30 orders (got ${Array.isArray(log.orders) ? log.orders.length : typeof log.orders}).`);
  } else {
    log.orders.forEach((order, i) => {
      if (!Number.isInteger(order.size) || order.size < 1 || order.size > 5) errors.push(`orders[${i}].size must be an integer 1–5.`);
      if (!Number.isInteger(order.ceiling) || order.ceiling < 8 || order.ceiling > 28) errors.push(`orders[${i}].ceiling must be an integer 8–28.`);
      if (order.cost !== order.size * 3) errors.push(`orders[${i}].cost must be size × 3.`);
    });
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) {
    errors.push("legs must contain exactly 2 legs (the seat-swapped pair).");
  } else {
    log.legs.forEach((leg, li) => {
      if (!Array.isArray(leg.entries) || leg.entries.length !== 30) {
        errors.push(`legs[${li}].entries must contain exactly 30 entries.`);
        return;
      }
      leg.entries.forEach((entry, i) => {
        for (const seat of ["A", "B"]) {
          const bid = entry.bids?.[seat];
          if (bid !== null && !Number.isInteger(bid)) errors.push(`legs[${li}].entries[${i}].bids.${seat} must be an integer or null (pass).`);
        }
        if (![null, "A", "B"].includes(entry.winner)) errors.push(`legs[${li}].entries[${i}].winner must be "A", "B" or null.`);
        if (typeof entry.reason !== "string" || entry.reason === "") errors.push(`legs[${li}].entries[${i}].reason is missing.`);
      });
    });
    // The second leg must really be the seat swap of the first.
    const [first, second] = log.legs;
    if (first.seats && second.seats && (first.seats.A !== second.seats.B || first.seats.B !== second.seats.A)) {
      errors.push("legs[1] is not the seat swap of legs[0].");
    }
  }
  if (!log.totals || typeof log.totals !== "object") errors.push("totals are missing.");
  return errors.slice(0, 12);
}

// JSON with sorted keys, so the hash does not depend on key order.
function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}
