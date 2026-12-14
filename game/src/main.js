// Tidebound Bastion entry point: input (mouse + keyboard), move and attack
// animation, the enemy turn driver, campaign flow across the three maps,
// and the deterministic screenshot scenes the dossier is judged by.

import {
  createBattle, activeUnit, unitAt, reachableTiles, pathTo, canAttack,
  forecastAttack, resolveAttack, useAbility, endActivation, planEnemyActivation,
  unitById, advanceTide, battleStars, logLine, manhattan,
} from "./engine.js";
import { classOf } from "./units.js";
import { tileAt } from "./maps.js";
import {
  drawScene, pixelToTile, tileCenter, buttonRects, overlayButton, VIEW_W, VIEW_H,
} from "./render.js";
import { initAudio, toggleMute, isMuted, sfx } from "./audio.js";
import { applyShot } from "./shots.js";

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);
const shotName = params.get("shot");
const seed = Number(params.get("seed") || 7);

let mapIndex = shotName === "boss" ? 2 : 0;
let carriedHp = null;
let totalStars = 0;
let state = createBattle(mapIndex, seed);
let busy = false;

const ui = {
  screen: shotName ? "battle" : "title",
  mode: "move",
  reachable: null,
  targets: [],
  hover: null,
  cursor: null,
  inspect: null,
  forecast: null,
  forecastTarget: null,
  pathPreview: null,
  positions: {},
  floaters: [],
  banner: null,
  message: "",
  canUndo: false,
  animating: false,
  muted: false,
  stars: 0,
  totalStars: 0,
  lastMap: false,
};

let undoSnapshot = null;
let moveAnim = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function refresh() {
  const unit = activeUnit(state);
  ui.reachable = null;
  ui.targets = [];
  ui.pathPreview = null;
  if (!ui.inspect || !ui.inspect.alive) ui.inspect = unit;
  if (state.over || ui.screen !== "battle" || !unit || unit.side !== "player") return;
  if (!unit.moved && ui.mode === "move") ui.reachable = reachableTiles(state, unit);
  if (ui.mode === "ability") ui.targets = abilityTargets(unit);
  else ui.targets = state.units.filter((u) => u.alive && u.side === "enemy" && canAttack(state, unit, u));
  if (ui.forecastTarget && ui.forecastTarget.alive && canAttack(state, unit, ui.forecastTarget)) {
    ui.forecast = { attacker: unit, defender: ui.forecastTarget, fc: forecastAttack(state, unit, ui.forecastTarget) };
  }
}

function abilityTargets(unit) {
  if (unit.cls === "warden") {
    return state.units.filter((u) => u.alive && u.side === "enemy" && manhattan(unit, u) === 1);
  }
  if (unit.cls === "arbalist") {
    return state.units.filter((u) => u.alive && u.side === "enemy" && canAttack(state, unit, u));
  }
  if (unit.cls === "tidecaller") {
    return state.units.filter((u) => u.alive && u.id !== unit.id && manhattan(unit, u) <= 3
      && (u.side === "enemy" || u.hp < u.maxHp));
  }
  if (unit.cls === "boatwright") {
    const tiles = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = unit.x + dx, y = unit.y + dy;
      const ch = tileAt(state.map, x, y);
      if ((ch === "w" || ch === "~") && !unitAt(state, x, y)) tiles.push({ x, y });
    }
    return tiles;
  }
  return [];
}

function drainEvents() {
  for (const ev of state.events.splice(0)) {
    if (ev.kind === "tide") {
      ui.banner = { text: ev.text, sub: "", until: performance.now() + 1500 };
      sfx.tide();
      if (ev.text.includes("RISING")) sfx.conch();
    } else {
      ui.floaters.push({ x: ev.x, y: ev.y, text: ev.text, color: ev.color, life: 1 });
      if (ev.kind === "hit") sfx.hit();
      if (ev.kind === "miss") sfx.miss();
      if (ev.kind === "heal") sfx.heal();
      if (ev.text === "DOWN!") sfx.down();
      if (ev.text === "SHOVE!") sfx.shove();
      if (ev.text === "FLOODED!") sfx.splash();
    }
  }
}

async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  ui.animating = true;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = tileCenter(path[i - 1].x, path[i - 1].y);
    const to = tileCenter(path[i].x, path[i].y);
    unit.facing = path[i].x >= path[i - 1].x ? 1 : -1;
    const start = performance.now();
    const dur = 170;
    await new Promise((resolve) => {
      moveAnim = { unit, from, to, start, dur, resolve };
    });
    unit.x = path[i].x;
    unit.y = path[i].y;
  }
  delete ui.positions[unit.id];
  ui.animating = false;
}

async function animateAttack(attacker, defender) {
  const home = tileCenter(attacker.x, attacker.y);
  const target = tileCenter(defender.x, defender.y);
  const ranged = manhattan(attacker, defender) > 1;
  if (ranged) {
    sfx.shoot();
    ui.floaters.push({ x: defender.x, y: defender.y, text: "➶", color: "#ffffff", life: 0.55 });
    await sleep(300);
  } else {
    ui.positions[attacker.id] = {
      px: home.px + (target.px - home.px) * 0.38,
      py: home.py + (target.py - home.py) * 0.38,
    };
    await sleep(170);
    delete ui.positions[attacker.id];
    await sleep(90);
  }
}

async function finishActivation(unit) {
  drainEvents();
  endActivation(state, unit);
  drainEvents();
  ui.mode = "move";
  ui.canUndo = false;
  undoSnapshot = null;
  ui.forecast = null;
  ui.forecastTarget = null;
  ui.inspect = activeUnit(state);
  refresh();
  await maybeEndBattle();
  if (!state.over) await runEnemyTurns();
  refresh();
}

async function maybeEndBattle() {
  if (!state.over || ui.screen !== "battle") return;
  await sleep(900);
  if (state.won) {
    ui.stars = battleStars(state);
    totalStars += ui.stars;
    ui.totalStars = totalStars;
    ui.lastMap = mapIndex >= 2;
    ui.screen = "victory";
    sfx.victory();
  } else {
    ui.screen = "defeat";
    sfx.defeat();
  }
}

async function runEnemyTurns() {
  let guard = 0;
  while (!state.over && activeUnit(state) && activeUnit(state).side === "enemy" && guard++ < 12) {
    const unit = activeUnit(state);
    ui.inspect = unit;
    ui.message = "";
    refresh();
    await sleep(520);
    const plan = planEnemyActivation(state, unit);
    if (plan.kind === "callTide") {
      unit.cooldown = 3;
      logLine(state, `${unit.name} blows the conch — CALL THE TIDE!`);
      sfx.conch();
      ui.floaters.push({ x: unit.x, y: unit.y, text: "CALL THE TIDE!", color: "#7ee3ff", life: 1 });
      await sleep(650);
      advanceTide(state, "the cultist's conch");
      drainEvents();
      await sleep(500);
    } else {
      if (plan.path.length > 1) {
        await animateMove(unit, plan.path);
        unit.x = plan.dest.x;
        unit.y = plan.dest.y;
        unit.moved = true;
      }
      const target = plan.targetId ? unitById(state, plan.targetId) : null;
      if (target && target.alive && canAttack(state, unit, target)) {
        await animateAttack(unit, target);
        resolveAttack(state, unit, target);
        drainEvents();
        await sleep(520);
      } else {
        await sleep(240);
      }
    }
    endActivation(state, unit);
    drainEvents();
    ui.inspect = activeUnit(state);
    refresh();
    await maybeEndBattle();
    if (state.over) break;
    await sleep(260);
  }
}

async function playerMove(unit, tile) {
  const path = pathTo(ui.reachable, tile.x, tile.y);
  undoSnapshot = { x: unit.x, y: unit.y };
  await animateMove(unit, path);
  unit.x = tile.x;
  unit.y = tile.y;
  unit.moved = true;
  ui.canUndo = true;
  ui.message = "";
  sfx.select();
  refresh();
}

async function playerAttack(unit, defender) {
  busy = true;
  await animateAttack(unit, defender);
  resolveAttack(state, unit, defender);
  drainEvents();
  await sleep(480);
  busy = false;
  await finishActivation(unit);
}

async function playerAbility(unit, tile) {
  const targetUnit = unitAt(state, tile.x, tile.y);
  const target = unit.cls === "boatwright" ? tile : targetUnit;
  if (unit.cls === "arbalist" && targetUnit) await animateAttack(unit, targetUnit);
  const result = useAbility(state, unit, target);
  if (!result.ok) {
    ui.message = result.why;
    sfx.error();
    return;
  }
  drainEvents();
  busy = true;
  await sleep(560);
  busy = false;
  await finishActivation(unit);
}

function startBattle(index, hp) {
  mapIndex = index;
  state = createBattle(index, seed, hp);
  ui.screen = "battle";
  ui.mode = "move";
  ui.inspect = activeUnit(state);
  ui.forecast = null;
  ui.forecastTarget = null;
  ui.floaters = [];
  ui.message = "";
  ui.canUndo = false;
  const unit = activeUnit(state);
  ui.cursor = unit ? { x: unit.x, y: unit.y } : null;
  refresh();
  if (unit && unit.side === "enemy") runEnemyTurns().then(refresh);
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    px: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    py: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

function inside(px, py, r) {
  return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

async function handleButton(id) {
  const unit = activeUnit(state);
  if (id === "start") {
    totalStars = 0;
    carriedHp = null;
    startBattle(0, null);
    sfx.select();
  } else if (id === "next") {
    carriedHp = state.units
      .filter((u) => u.side === "player")
      .map((u) => Math.min(u.maxHp, Math.max(1, u.hp) + 8));
    startBattle(mapIndex + 1, carriedHp);
  } else if (id === "again") {
    totalStars = 0;
    carriedHp = null;
    startBattle(0, null);
  } else if (id === "retry") {
    startBattle(mapIndex, carriedHp);
  } else if (id === "help") {
    ui.screen = "help";
  } else if (id === "closeHelp") {
    ui.screen = "battle";
    refresh();
  } else if (id === "sound") {
    ui.muted = toggleMute();
  } else if (id === "ability" && unit && unit.side === "player") {
    if (unit.cooldown > 0) {
      ui.message = `${classOf(unit).ability} recharges in ${unit.cooldown} round(s).`;
      sfx.error();
      return;
    }
    ui.mode = ui.mode === "ability" ? "move" : "ability";
    ui.message = "";
    sfx.select();
    refresh();
  } else if (id === "wait" && unit && unit.side === "player" && !busy) {
    busy = true;
    logLine(state, `${unit.name} waits, watching the water.`);
    await finishActivation(unit);
    busy = false;
  } else if (id === "undo" && unit && undoSnapshot) {
    unit.x = undoSnapshot.x;
    unit.y = undoSnapshot.y;
    unit.moved = false;
    ui.canUndo = false;
    undoSnapshot = null;
    ui.message = "";
    sfx.select();
    refresh();
  }
}

async function handleTileClick(tile) {
  if (busy || ui.animating || ui.screen !== "battle" || state.over) return;
  const unit = activeUnit(state);
  if (!unit || unit.side !== "player") return;
  ui.cursor = tile;
  const clicked = unitAt(state, tile.x, tile.y);
  if (ui.mode === "ability") {
    const isTarget = ui.targets.some((t) => t.x === tile.x && t.y === tile.y);
    if (isTarget) {
      await playerAbility(unit, tile);
    } else {
      ui.message = `${classOf(unit).ability}: click a gold-ringed target, or Esc to cancel.`;
      sfx.error();
    }
    return;
  }
  if (clicked && clicked.side === "enemy") {
    if (canAttack(state, unit, clicked)) {
      await playerAttack(unit, clicked);
    } else {
      ui.inspect = clicked;
      ui.message = `${clicked.name} is out of ${unit.name}'s range (${classOf(unit).weapon}). Move closer first.`;
      sfx.error();
    }
    return;
  }
  if (clicked && clicked.id !== unit.id) {
    ui.inspect = clicked;
    sfx.select();
    return;
  }
  if (ui.reachable && ui.reachable.has(`${tile.x},${tile.y}`) && !(tile.x === unit.x && tile.y === unit.y)) {
    busy = true;
    await playerMove(unit, tile);
    busy = false;
    return;
  }
  ui.inspect = unit;
}

canvas.addEventListener("pointermove", (event) => {
  const { px, py } = canvasPoint(event);
  const tile = pixelToTile(px, py);
  ui.hover = tile;
  if (!tile || ui.screen !== "battle") return;
  ui.cursor = tile;
  const unit = activeUnit(state);
  const hovered = unitAt(state, tile.x, tile.y);
  if (hovered) ui.inspect = hovered;
  else if (unit) ui.inspect = unit;
  ui.forecast = null;
  ui.forecastTarget = null;
  if (unit && unit.side === "player" && hovered && hovered.side === "enemy"
      && canAttack(state, unit, hovered)) {
    const piercing = ui.mode === "ability" && unit.cls === "arbalist";
    ui.forecast = {
      attacker: unit,
      defender: hovered,
      fc: forecastAttack(state, unit, hovered, piercing
        ? { ignoreCover: true, ignoreDrift: true, bonusDamage: 3 }
        : {}),
    };
    ui.forecastTarget = hovered;
  }
  ui.pathPreview = null;
  if (unit && unit.side === "player" && ui.mode === "move" && ui.reachable
      && ui.reachable.has(`${tile.x},${tile.y}`)) {
    ui.pathPreview = pathTo(ui.reachable, tile.x, tile.y);
  }
});

canvas.addEventListener("pointerdown", async (event) => {
  initAudio();
  const { px, py } = canvasPoint(event);
  const overlay = overlayButton(ui);
  if (overlay && inside(px, py, overlay)) {
    await handleButton(overlay.id);
    return;
  }
  if (ui.screen === "help" || ui.screen === "title" || ui.screen === "victory" || ui.screen === "defeat") return;
  for (const b of buttonRects(state, ui)) {
    if (inside(px, py, b)) {
      if (b.enabled) await handleButton(b.id);
      else sfx.error();
      return;
    }
  }
  const tile = pixelToTile(px, py);
  if (tile) await handleTileClick(tile);
});

window.addEventListener("keydown", async (event) => {
  initAudio();
  const key = event.key.toLowerCase();
  if (key === "m") {
    ui.muted = toggleMute();
    return;
  }
  if (key === "h") {
    ui.screen = ui.screen === "help" ? "battle" : "help";
    refresh();
    return;
  }
  if (ui.screen === "title" && (key === "enter" || key === " ")) {
    await handleButton("start");
    return;
  }
  if (ui.screen !== "battle") {
    if (key === "enter" || key === " ") {
      const overlay = overlayButton(ui);
      if (overlay) await handleButton(overlay.id);
    }
    return;
  }
  const unit = activeUnit(state);
  if (!ui.cursor && unit) ui.cursor = { x: unit.x, y: unit.y };
  const moves = {
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  };
  if (moves[key] && ui.cursor) {
    event.preventDefault();
    ui.cursor = {
      x: Math.max(0, Math.min(11, ui.cursor.x + moves[key][0])),
      y: Math.max(0, Math.min(8, ui.cursor.y + moves[key][1])),
    };
    const hovered = unitAt(state, ui.cursor.x, ui.cursor.y);
    ui.inspect = hovered || unit;
    ui.forecast = null;
    if (unit && unit.side === "player" && hovered && hovered.side === "enemy"
        && canAttack(state, unit, hovered)) {
      ui.forecast = { attacker: unit, defender: hovered, fc: forecastAttack(state, unit, hovered) };
      ui.forecastTarget = hovered;
    }
    ui.pathPreview = ui.reachable && ui.reachable.has(`${ui.cursor.x},${ui.cursor.y}`)
      ? pathTo(ui.reachable, ui.cursor.x, ui.cursor.y)
      : null;
  } else if (key === "enter" && ui.cursor) {
    await handleTileClick(ui.cursor);
  } else if (key === "1") {
    await handleButton("ability");
  } else if (key === " ") {
    event.preventDefault();
    await handleButton("wait");
  } else if (key === "escape") {
    ui.mode = "move";
    ui.message = "";
    refresh();
  }
});

function frame(now) {
  if (moveAnim) {
    const t = Math.min(1, (now - moveAnim.start) / moveAnim.dur);
    const ease = t * (2 - t);
    ui.positions[moveAnim.unit.id] = {
      px: moveAnim.from.px + (moveAnim.to.px - moveAnim.from.px) * ease,
      py: moveAnim.from.py + (moveAnim.to.py - moveAnim.from.py) * ease - Math.sin(t * Math.PI) * 7,
    };
    if (t >= 1) {
      const done = moveAnim.resolve;
      moveAnim = null;
      done();
    }
  }
  if (!shotName) {
    for (const f of ui.floaters) f.life -= 0.011;
    ui.floaters = ui.floaters.filter((f) => f.life > 0);
    for (const u of state.units) if (u.flash > 0) u.flash -= 0.04;
  }
  const unit = activeUnit(state);
  statusEl.textContent = state.over
    ? (state.won ? "Map cleared" : "Defeat")
    : unit
      ? `Round ${state.round}. ${unit.name} to act.`
      : "";
  drawScene(ctx, state, ui, shotName ? 1400 : now);
  requestAnimationFrame(frame);
}

if (shotName) {
  applyShot(state, ui, shotName);
  ui.muted = isMuted();
  refresh();
  if (ui.forecastTarget && activeUnit(state)) {
    const unit = activeUnit(state);
    if (canAttack(state, unit, ui.forecastTarget)) {
      ui.forecast = {
        attacker: unit,
        defender: ui.forecastTarget,
        fc: forecastAttack(state, unit, ui.forecastTarget),
      };
    }
  }
  if (shotName === "cover") {
    ui.pathPreview = ui.reachable ? pathTo(ui.reachable, 4, 2) : null;
    ui.cursor = { x: 6, y: 3 };
  }
} else {
  ui.inspect = activeUnit(state);
  refresh();
}

window.__tidebound = { get state() { return state; }, ui, startBattle };
requestAnimationFrame(frame);
