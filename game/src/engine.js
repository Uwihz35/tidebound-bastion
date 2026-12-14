// Tidebound Bastion rules engine: initiative order, the four-step tide,
// currents that sweep units and bend shots, combat forecasts with cover and
// counterattacks, four player abilities, and an enemy planner that reads
// the flood warning and runs for high ground like everyone else.

import { MAPS, MAP_W, MAP_H, tileAt, terrainAt, currentAt } from "./maps.js";
import { PLAYER_ROSTER, makeUnit, classOf } from "./units.js";

export const TIDE_PHASES = [
  { id: "low", label: "LOW TIDE", note: "The reef is dry. Cross while you can." },
  { id: "rising", label: "TIDE RISING", note: "Cyan tiles flood at the end of this round!" },
  { id: "high", label: "HIGH TIDE", note: "Low sand is deep water. Skiffs drift with the current." },
  { id: "falling", label: "TIDE FALLING", note: "Still flooded, draining next round." },
];

export function mulberry(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createBattle(mapIndex, seed = 7, carriedHp = null) {
  const map = MAPS[mapIndex];
  const units = [];
  let id = 1;
  PLAYER_ROSTER.forEach((p, i) => {
    const s = map.players[i];
    const u = makeUnit(id++, p.cls, p.name, s.x, s.y);
    if (carriedHp && carriedHp[i] != null) u.hp = Math.max(1, Math.min(u.maxHp, carriedHp[i]));
    units.push(u);
  });
  for (const e of map.enemies) units.push(makeUnit(id++, e.cls, e.name, e.x, e.y));
  const state = {
    mapIndex, map, units,
    boats: map.boats.map((b) => ({ x: b.x, y: b.y })),
    round: 1, tide: 0, queue: [], activeId: null,
    over: false, won: false, kills: 0, seed,
    rng: mulberry(seed * 1000 + mapIndex * 97 + 13),
    log: [], events: [],
  };
  logLine(state, `${map.name} — ${map.objective}`);
  logLine(state, "Low tide. The cyan-marked sand floods when the tide peaks.");
  startRound(state);
  return state;
}

export function logLine(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

export function unitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

export function activeUnit(state) {
  return unitById(state, state.activeId);
}

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function boatAt(state, x, y) {
  return state.boats.find((b) => b.x === x && b.y === y) || null;
}

export function isFlooded(state, x, y) {
  const phase = TIDE_PHASES[state.tide].id;
  return (phase === "high" || phase === "falling") && terrainAt(state.map, x, y).floodable;
}

export function willFlood(state, x, y) {
  return TIDE_PHASES[state.tide].id === "rising" && terrainAt(state.map, x, y).floodable;
}

export function isSafeTile(state, unit, x, y) {
  if (boatAt(state, x, y)) return true;
  if (unit && unit.cls === "eelrider") return true;
  const t = terrainAt(state.map, x, y);
  return t.safe && !isFlooded(state, x, y);
}

function initiativeOrder(state) {
  return state.units
    .filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? a.id - b.id : a.side === "player" ? -1 : 1))
    .map((u) => u.id);
}

export function startRound(state) {
  state.queue = initiativeOrder(state);
  for (const u of state.units) {
    u.acted = false; u.moved = false;
    if (u.cooldown > 0) u.cooldown -= 1;
  }
  advanceToNext(state);
}

export function upcomingOrder(state, count = 9) {
  const ids = [];
  if (state.activeId != null) ids.push(state.activeId);
  for (const id of state.queue) if (id !== state.activeId) ids.push(id);
  if (ids.length < count) {
    for (const id of initiativeOrder(state)) {
      if (ids.length >= count) break;
      if (!ids.includes(id)) ids.push(id);
    }
  }
  return ids.slice(0, count).map((id) => unitById(state, id)).filter(Boolean);
}

function advanceToNext(state) {
  while (state.queue.length > 0) {
    const id = state.queue.shift();
    const u = unitById(state, id);
    if (u && u.alive) {
      state.activeId = id;
      u.moved = false;
      return u;
    }
  }
  state.activeId = null;
  return null;
}

export function moveCost(state, unit, x, y) {
  const t = terrainAt(state.map, x, y);
  const ch = tileAt(state.map, x, y);
  if (ch === "#") return 99;
  if (ch === "~") {
    if (boatAt(state, x, y)) return 1;
    return unit.cls === "eelrider" ? 1 : 99;
  }
  if (isFlooded(state, x, y)) {
    if (boatAt(state, x, y)) return 1;
    return unit.cls === "eelrider" ? 1 : 3;
  }
  return t.cost;
}

export function reachableTiles(state, unit) {
  const best = new Map();
  const key = (x, y) => `${x},${y}`;
  best.set(key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, from: null });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const step = moveCost(state, unit, nx, ny);
      if (step >= 99) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { x: nx, y: ny, cost, from: key(cur.x, cur.y) });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  for (const [k, tile] of [...best.entries()]) {
    const occupant = unitAt(state, tile.x, tile.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

export function pathTo(reachable, x, y) {
  const path = [];
  let k = `${x},${y}`;
  while (k) {
    const tile = reachable.get(k);
    if (!tile) return [];
    path.unshift({ x: tile.x, y: tile.y });
    k = tile.from;
  }
  return path;
}

export function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function lineTiles(a, b) {
  const tiles = [];
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 40; guard++) {
    if (!(x === a.x && y === a.y) && !(x === b.x && y === b.y)) tiles.push({ x, y });
    if (x === b.x && y === b.y) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return tiles;
}

export function hasLineOfSight(state, a, b) {
  return !lineTiles(a, b).some((t) => tileAt(state.map, t.x, t.y) === "#");
}

export function weaponRange(state, unit) {
  const cls = classOf(unit);
  const high = terrainAt(state.map, unit.x, unit.y).high;
  return { min: cls.rangeMin, max: cls.rangeMax + (high && cls.rangeMax > 1 ? 1 : 0) };
}

export function canAttack(state, attacker, defender, fromTile = null) {
  const from = fromTile || attacker;
  const range = weaponRange(state, { ...attacker, x: from.x, y: from.y });
  const d = manhattan(from, defender);
  if (d < range.min || d > range.max) return false;
  if (d > 1 && !hasLineOfSight(state, from, defender)) return false;
  return true;
}

export function forecastAttack(state, attacker, defender, options = {}) {
  const cls = classOf(attacker);
  const from = options.fromTile || attacker;
  const reasons = [];
  let hit = cls.hit;
  let damage = cls.damage + (options.bonusDamage || 0);
  const defenderTerrain = terrainAt(state.map, defender.x, defender.y);
  const attackerTerrain = terrainAt(state.map, from.x, from.y);
  if (attackerTerrain.high && !defenderTerrain.high) { hit += 10; reasons.push("high ground +10"); }
  if (defenderTerrain.cover && !options.ignoreCover) {
    hit -= defenderTerrain.cover;
    reasons.push(`cover -${defenderTerrain.cover}`);
  }
  const driftTiles = lineTiles(from, defender).filter((t) => currentAt(state.map, t.x, t.y));
  const drift = driftTiles.length > 0 && manhattan(from, defender) > 1 && !options.ignoreDrift
    && attacker.cls !== "slinger";
  if (drift) { hit -= 20; reasons.push("current drift -20"); }
  if (isFlooded(state, defender.x, defender.y) && !boatAt(state, defender.x, defender.y)) {
    hit += 10; damage += 2; reasons.push("swimming target +10, +2 dmg");
  }
  const flanker = state.units.find((u) => u.alive && u.side === attacker.side && u.id !== attacker.id
    && manhattan(u, defender) === 1
    && ((u.x - defender.x) * (from.x - defender.x) < 0
      || (u.y - defender.y) * (from.y - defender.y) < 0));
  if (flanker) { hit += 10; damage += 2; reasons.push(`flanked by ${flanker.name} +10, +2 dmg`); }
  hit = Math.max(5, Math.min(100, hit));
  let counter = null;
  const counterRange = weaponRange(state, defender);
  const dist = manhattan(from, defender);
  if (defender.alive && dist >= counterRange.min && dist <= counterRange.max
      && (dist === 1 || hasLineOfSight(state, defender, from))) {
    counter = {
      damage: Math.ceil(classOf(defender).damage / 2),
      hit: Math.max(5, classOf(defender).hit - 15),
    };
  }
  return {
    damage, hit, crit: cls.crit, drift, reasons, counter,
    lethal: damage >= defender.hp,
    expected: (damage * hit) / 100,
  };
}

function pushEvent(state, kind, x, y, text, color) {
  state.events.push({ kind, x, y, text, color });
}

export function hurtUnit(state, unit, amount, why) {
  if (!unit.alive || amount <= 0) return;
  unit.hp -= amount;
  unit.flash = 1;
  pushEvent(state, "damage", unit.x, unit.y, `-${amount}`, "#ffd166");
  if (unit.hp <= 0) {
    unit.hp = 0;
    unit.alive = false;
    if (unit.side === "enemy") state.kills += 1;
    pushEvent(state, "text", unit.x, unit.y, "DOWN!", "#ff6b6b");
    logLine(state, `${unit.name} (${classOf(unit).name}) goes down${why ? ` — ${why}` : ""}.`);
  }
  checkBattleEnd(state);
}

export function checkBattleEnd(state) {
  if (state.over) return;
  const players = state.units.some((u) => u.alive && u.side === "player");
  const enemies = state.units.some((u) => u.alive && u.side === "enemy");
  if (!enemies) {
    state.over = true; state.won = true;
    logLine(state, "The reef is ours. Map cleared!");
  } else if (!players) {
    state.over = true; state.won = false;
    logLine(state, "The bastion falls silent beneath the tide.");
  }
}

export function resolveAttack(state, attacker, defender, options = {}) {
  const fc = forecastAttack(state, attacker, defender, options);
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  const roll = state.rng() * 100;
  if (roll < fc.hit) {
    const crit = state.rng() * 100 < fc.crit;
    const dmg = fc.damage + (crit ? 4 : 0);
    logLine(state, `${attacker.name} hits ${defender.name} for ${dmg}${crit ? " (CRIT!)" : ""} [${fc.hit}%].`);
    pushEvent(state, "hit", defender.x, defender.y, crit ? `CRIT ${dmg}` : `${dmg}`, crit ? "#ffe66d" : "#ffffff");
    hurtUnit(state, defender, dmg, "struck down");
    if (attacker.cls === "brute" && defender.alive) {
      shoveUnit(state, defender, Math.sign(defender.x - attacker.x), Math.sign(defender.y - attacker.y), 1, 0);
    }
  } else {
    const why = fc.drift ? "the current bends the shot" : fc.reasons.some((r) => r.startsWith("cover")) ? "cover turns it aside" : "it splashes wide";
    logLine(state, `${attacker.name} misses ${defender.name} — ${why} [${fc.hit}%].`);
    pushEvent(state, "miss", defender.x, defender.y, "MISS", "#b8f1e4");
  }
  if (!state.over && defender.alive && fc.counter && options.allowCounter !== false) {
    const counterRoll = state.rng() * 100;
    if (counterRoll < fc.counter.hit) {
      logLine(state, `${defender.name} counters for ${fc.counter.damage}.`);
      hurtUnit(state, attacker, fc.counter.damage, "countered");
    } else {
      pushEvent(state, "miss", attacker.x, attacker.y, "COUNTER MISS", "#b8f1e4");
      logLine(state, `${defender.name}'s counter misses.`);
    }
  }
  return fc;
}

export function shoveUnit(state, unit, dx, dy, distance, bonusDamage) {
  let swept = false;
  for (let step = 0; step < distance; step++) {
    const nx = unit.x + dx, ny = unit.y + dy;
    const blocked = nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H
      || tileAt(state.map, nx, ny) === "#" || unitAt(state, nx, ny);
    if (blocked) {
      hurtUnit(state, unit, 3, "slammed into the reef");
      logLine(state, `${unit.name} slams into the reef (+3).`);
      break;
    }
    unit.x = nx; unit.y = ny;
    if (tileAt(state.map, nx, ny) === "~" && !boatAt(state, nx, ny) && unit.cls !== "eelrider") {
      hurtUnit(state, unit, 5, "swept into deep water");
      logLine(state, `${unit.name} is swept into deep water (+5)!`);
      swept = true;
      // A swimmer claws back to the nearest dry edge.
      const shore = nearestShore(state, unit);
      if (shore && unit.alive) { unit.x = shore.x; unit.y = shore.y; }
      break;
    }
  }
  if (!swept && bonusDamage > 0) hurtUnit(state, unit, bonusDamage, "shoved");
  const cur = currentAt(state.map, unit.x, unit.y);
  if (unit.alive && cur && isFlooded(state, unit.x, unit.y) && !boatAt(state, unit.x, unit.y)
      && unit.cls !== "eelrider") {
    logLine(state, `The current grabs ${unit.name}!`);
    shoveUnit(state, unit, cur.dx, cur.dy, 1, 2);
  }
}

function nearestShore(state, unit) {
  let best = null;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (tileAt(state.map, x, y) === "~" || tileAt(state.map, x, y) === "#") continue;
    if (unitAt(state, x, y)) continue;
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (!best || d < best.d) best = { x, y, d };
  }
  return best;
}

export function useAbility(state, unit, target) {
  const cls = classOf(unit);
  if (unit.cooldown > 0) return { ok: false, why: `${cls.ability} recharges in ${unit.cooldown} round(s).` };
  if (unit.cls === "warden") {
    if (!target || target.side === unit.side || manhattan(unit, target) !== 1) {
      return { ok: false, why: "Shove needs an adjacent enemy." };
    }
    logLine(state, `${unit.name} SHOVES ${target.name}!`);
    pushEvent(state, "text", target.x, target.y, "SHOVE!", "#ffd166");
    shoveUnit(state, target, Math.sign(target.x - unit.x), Math.sign(target.y - unit.y), 2, 2);
  } else if (unit.cls === "arbalist") {
    if (!target || target.side === unit.side || !canAttack(state, unit, target)) {
      return { ok: false, why: "Piercing Bolt needs an enemy in range." };
    }
    logLine(state, `${unit.name} looses a PIERCING BOLT at ${target.name}.`);
    resolveAttack(state, unit, target, { ignoreCover: true, ignoreDrift: true, bonusDamage: 3 });
  } else if (unit.cls === "tidecaller") {
    if (!target || manhattan(unit, target) > 3) return { ok: false, why: "Riptide reaches 3 tiles." };
    if (target.side === unit.side) {
      const healed = Math.min(10, target.maxHp - target.hp);
      target.hp += healed;
      pushEvent(state, "heal", target.x, target.y, `+${healed} HP`, "#8affc1");
      logLine(state, `${unit.name}'s Riptide mends ${target.name} for ${healed}.`);
    } else {
      const cur = currentAt(state.map, target.x, target.y) || nearestCurrent(state, target);
      const dx = cur ? cur.dx : Math.sign(target.x - unit.x);
      const dy = cur ? cur.dy : 0;
      logLine(state, `${unit.name} calls a RIPTIDE on ${target.name}!`);
      pushEvent(state, "text", target.x, target.y, "RIPTIDE!", "#7ee3ff");
      shoveUnit(state, target, dx, dy, 2, 3);
    }
  } else if (unit.cls === "boatwright") {
    const tile = target;
    if (!tile || Math.abs(tile.x - unit.x) + Math.abs(tile.y - unit.y) !== 1) {
      return { ok: false, why: "Launch Skiff needs an adjacent low or water tile." };
    }
    const ch = tileAt(state.map, tile.x, tile.y);
    if ((ch !== "w" && ch !== "~") || boatAt(state, tile.x, tile.y) || unitAt(state, tile.x, tile.y)) {
      return { ok: false, why: "A skiff needs open low sand or water." };
    }
    state.boats.push({ x: tile.x, y: tile.y });
    pushEvent(state, "text", tile.x, tile.y, "SKIFF!", "#ffe3b3");
    logLine(state, `${unit.name} launches a skiff. Stand on it to ride the flood.`);
  } else {
    return { ok: false, why: "That ability is passive." };
  }
  unit.cooldown = 3;
  checkBattleEnd(state);
  return { ok: true };
}

function nearestCurrent(state, unit) {
  let best = null;
  for (const c of state.map.currents) {
    const d = Math.abs(c.x - unit.x) + Math.abs(c.y - unit.y);
    if (!best || d < best.d) best = { ...c, d };
  }
  return best;
}

export function endActivation(state, unit) {
  const cur = currentAt(state.map, unit.x, unit.y);
  if (unit.alive && cur && isFlooded(state, unit.x, unit.y)
      && !boatAt(state, unit.x, unit.y) && unit.cls !== "eelrider") {
    logLine(state, `The current pushes ${unit.name} downstream.`);
    pushEvent(state, "text", unit.x, unit.y, "SWEPT", "#7ee3ff");
    shoveUnit(state, unit, cur.dx, cur.dy, 1, 1);
  }
  unit.acted = true;
  checkBattleEnd(state);
  if (state.over) return;
  const next = advanceToNext(state);
  if (!next) endRound(state);
}

export function advanceTide(state, cause) {
  const before = TIDE_PHASES[state.tide].id;
  state.tide = (state.tide + 1) % TIDE_PHASES.length;
  const now = TIDE_PHASES[state.tide];
  logLine(state, `— ${now.label}${cause ? ` (${cause})` : ""}. ${now.note}`);
  pushEvent(state, "tide", 5, 4, now.label, "#7ee3ff");
  if (before === "rising" && now.id === "high") floodSweep(state);
  if (now.id === "low") logLine(state, "The water drains off the reef. Low sand is dry again.");
}

function floodSweep(state) {
  for (const boat of [...state.boats]) {
    const rider = unitAt(state, boat.x, boat.y);
    const cur = currentAt(state.map, boat.x, boat.y) || nearestCurrent(state, boat);
    if (!cur) continue;
    const nx = boat.x + cur.dx, ny = boat.y + cur.dy;
    const ch = tileAt(state.map, nx, ny);
    if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H || ch === "#" || boatAt(state, nx, ny)) continue;
    const occupant = unitAt(state, nx, ny);
    if (occupant && occupant !== rider) continue;
    boat.x = nx; boat.y = ny;
    if (rider) {
      rider.x = nx; rider.y = ny;
      logLine(state, `${rider.name}'s skiff drifts with the current — safe and dry.`);
      pushEvent(state, "text", nx, ny, "DRIFT", "#ffe3b3");
    }
  }
  for (const unit of state.units) {
    if (!unit.alive || unit.cls === "eelrider") continue;
    if (!terrainAt(state.map, unit.x, unit.y).floodable) continue;
    if (boatAt(state, unit.x, unit.y)) continue;
    logLine(state, `The flood catches ${unit.name} on low sand!`);
    pushEvent(state, "text", unit.x, unit.y, "FLOODED!", "#7ee3ff");
    hurtUnit(state, unit, 3, "caught by the flood");
    if (!unit.alive) continue;
    const cur = currentAt(state.map, unit.x, unit.y) || nearestCurrent(state, unit);
    if (cur) shoveUnit(state, unit, cur.dx, cur.dy, 2, 0);
  }
}

export function endRound(state) {
  advanceTide(state, `end of round ${state.round}`);
  state.round += 1;
  const king = state.units.find((u) => u.alive && u.cls === "tideking");
  if (king && state.round % 2 === 0 && TIDE_PHASES[state.tide].id === "rising") {
    logLine(state, "The Tide King blows his conch — the flood comes early!");
    advanceTide(state, "the Tide King's conch");
  }
  if (!state.over) startRound(state);
}

// Enemy planner: score every reachable tile by the best shot from it, the
// cover and height it offers, and whether the flood is about to take it.
export function planEnemyActivation(state, unit) {
  if (unit.cls === "cultist" && TIDE_PHASES[state.tide].id === "rising" && unit.cooldown === 0) {
    return { kind: "callTide" };
  }
  const reach = reachableTiles(state, unit);
  const players = state.units.filter((u) => u.alive && u.side === "player");
  let best = null;
  for (const tile of reach.values()) {
    let score = 0;
    let target = null;
    for (const p of players) {
      if (canAttack(state, unit, p, tile)) {
        const fc = forecastAttack(state, unit, p, { fromTile: tile });
        const value = fc.expected + (fc.lethal && fc.hit >= 60 ? 14 : 0) + (p.hp <= 10 ? 4 : 0);
        if (!target || value > target.value) target = { unit: p, value, fc };
      }
    }
    if (target) score += 30 + target.value * 3;
    const t = terrainAt(state.map, tile.x, tile.y);
    score += t.cover * 0.12 + (t.high ? 4 : 0);
    if (willFlood(state, tile.x, tile.y) && !boatAt(state, tile.x, tile.y) && unit.cls !== "eelrider") score -= 26;
    if (isFlooded(state, tile.x, tile.y) && !boatAt(state, tile.x, tile.y) && unit.cls !== "eelrider") score -= 12;
    if (boatAt(state, tile.x, tile.y)) score += 5;
    const nearest = Math.min(...players.map((p) => Math.abs(p.x - tile.x) + Math.abs(p.y - tile.y)));
    score -= nearest * (target ? 0.4 : 2.2);
    score -= tile.cost * 0.15;
    if (!best || score > best.score) best = { tile, target: target ? target.unit : null, score };
  }
  return {
    kind: "moveAttack",
    path: best ? pathTo(reach, best.tile.x, best.tile.y) : [{ x: unit.x, y: unit.y }],
    dest: best ? { x: best.tile.x, y: best.tile.y } : { x: unit.x, y: unit.y },
    targetId: best && best.target ? best.target.id : null,
  };
}

export function battleStars(state) {
  const alive = state.units.filter((u) => u.alive && u.side === "player").length;
  let stars = 1;
  if (alive >= 3) stars += 1;
  if (state.round <= 6 && alive === 4) stars += 1;
  return stars;
}
