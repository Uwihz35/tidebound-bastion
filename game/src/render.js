// Canvas renderer for Tidebound Bastion: the reef board with its flooding
// low sand and current arrows, distinct unit silhouettes, move and range
// overlays that never hide the board, the initiative rail, the damage
// forecast card, and the tide meter that counts down to the flood.

import { MAP_W, MAP_H, tileAt, terrainAt } from "./maps.js";
import { classOf } from "./units.js";
import {
  TIDE_PHASES, activeUnit, boatAt, isFlooded, upcomingOrder, willFlood,
} from "./engine.js";

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const BOARD_X = 24;
export const BOARD_Y = 84;
export const TILE = 64;
export const SIDE_X = 808;
export const SIDE_W = 448;

const INK = "#eaf6f8";
const DIM = "#9fc6cf";
const GOLD = "#ffd166";
const CYAN = "#7ee3ff";
const CORAL = "#ff7a6b";

export function tileCenter(x, y) {
  return { px: BOARD_X + x * TILE + TILE / 2, py: BOARD_Y + y * TILE + TILE / 2 };
}

export function pixelToTile(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return { x, y };
}

export function buttonRects(state, ui) {
  const unit = activeUnit(state);
  const mine = unit && unit.side === "player" && !state.over && ui.screen === "battle";
  const abilityReady = mine && unit.cooldown === 0;
  const y = 512;
  return [
    {
      id: "ability", x: SIDE_X + 14, y, w: 204, h: 52, enabled: !!abilityReady,
      label: unit && unit.side === "player" ? `⚡ ${classOf(unit).ability}` : "⚡ Ability",
      sub: !mine ? "enemy turn" : unit.cooldown > 0 ? `ready in ${unit.cooldown} round(s)` : "key 1 · click a target",
      active: ui.mode === "ability",
    },
    {
      id: "wait", x: SIDE_X + 230, y, w: 204, h: 52, enabled: !!mine,
      label: "⏳ Wait / End Turn", sub: "key Space", active: false,
    },
    {
      id: "undo", x: SIDE_X + 14, y: y + 62, w: 130, h: 40,
      enabled: !!(mine && ui.canUndo), label: "↩ Undo move", sub: "", active: false,
    },
    {
      id: "help", x: SIDE_X + 156, y: y + 62, w: 130, h: 40,
      enabled: true, label: "? How to play", sub: "", active: ui.screen === "help",
    },
    {
      id: "sound", x: SIDE_X + 298, y: y + 62, w: 136, h: 40,
      enabled: true, label: ui.muted ? "🔇 Sound off" : "🔊 Sound on", sub: "", active: false,
    },
  ];
}

export function overlayButton(ui) {
  if (ui.screen === "title") return { id: "start", x: 440, y: 560, w: 400, h: 64, label: "▶  DEFEND THE BASTION" };
  if (ui.screen === "victory") {
    return {
      id: ui.lastMap ? "again" : "next", x: 440, y: 548, w: 400, h: 60,
      label: ui.lastMap ? "↻  PLAY THE CAMPAIGN AGAIN" : "▶  SAIL TO THE NEXT MAP",
    };
  }
  if (ui.screen === "defeat") return { id: "retry", x: 440, y: 548, w: 400, h: 60, label: "↻  TRY THIS MAP AGAIN" };
  if (ui.screen === "help") return { id: "closeHelp", x: 490, y: 624, w: 300, h: 52, label: "CLOSE" };
  return null;
}

function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974711) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = "rgba(7,38,52,0.92)") {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "rgba(126,227,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = "left", weight = "700", font = "Verdana, sans-serif") {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight, maxLines = 3) {
  ctx.font = `600 ${size}px Verdana, sans-serif`;
  const words = String(str).split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => text(ctx, l, x, y + i * lineHeight, size, color, "left", "600"));
  return Math.min(lines.length, maxLines);
}

export function drawScene(ctx, state, ui, time) {
  drawBackdrop(ctx, time);
  drawTopBar(ctx, state, ui);
  drawBoard(ctx, state, ui, time);
  drawSidebar(ctx, state, ui, time);
  drawHintBar(ctx, state, ui);
  drawFloaters(ctx, ui);
  if (ui.banner && time < ui.banner.until) drawBanner(ctx, ui.banner.text, ui.banner.sub);
  if (ui.screen === "title") drawTitle(ctx, state, ui, time);
  if (ui.screen === "help") drawHelp(ctx, ui);
  if (ui.screen === "victory") drawEndCard(ctx, state, ui, true);
  if (ui.screen === "defeat") drawEndCard(ctx, state, ui, false);
}

function drawBackdrop(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, "#0a3448");
  g.addColorStop(0.55, "#062636");
  g.addColorStop(1, "#041824");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 32) {
      const y = 690 + i * 6 + Math.sin(x / 90 + time / 900 + i) * 3;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopBar(ctx, state, ui) {
  panel(ctx, 24, 14, 1232, 58, "rgba(6,32,44,0.95)");
  text(ctx, "🌊 TIDEBOUND BASTION", 44, 36, 25, GOLD, "left", "800", "Georgia, serif");
  text(ctx, state.map.name, 44, 60, 14, DIM, "left", "600");
  text(ctx, `ROUND ${state.round}`, 560, 36, 20, INK, "center", "800");
  text(ctx, state.map.objective, 560, 59, 13.5, DIM, "center", "600");
  const phase = TIDE_PHASES[state.tide];
  const phaseColors = ["#8affc1", "#ffd166", "#ff7a6b", "#7ee3ff"];
  text(ctx, `TIDE: ${phase.label}`, 1010, 33, 20, phaseColors[state.tide], "center", "800");
  for (let i = 0; i < 4; i++) {
    const x = 1010 - 66 + i * 44;
    roundRect(ctx, x, 45, 36, 8, 4);
    ctx.fillStyle = i <= state.tide ? phaseColors[state.tide] : "rgba(255,255,255,0.18)";
    ctx.fill();
  }
  text(ctx, phase.note, 1010, 64, 11, DIM, "center", "600");
  if (ui.screen === "battle" && phase.id === "rising") {
    const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 180);
    ctx.save();
    ctx.globalAlpha = pulse;
    text(ctx, "⚠ FLOOD AT ROUND END — GET TO HIGH GROUND OR A SKIFF ⚠", 408, 36, 0, CORAL);
    ctx.restore();
  }
}

function drawBoard(ctx, state, ui, time) {
  ctx.save();
  roundRect(ctx, BOARD_X - 6, BOARD_Y - 6, MAP_W * TILE + 12, MAP_H * TILE + 12, 14);
  ctx.fillStyle = "#0b4258";
  ctx.fill();
  ctx.strokeStyle = "rgba(126,227,255,0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.clip();
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) drawTile(ctx, state, x, y, time);
  }
  drawMoveOverlay(ctx, state, ui, time);
  for (const boat of state.boats) drawBoat(ctx, boat.x, boat.y, time, !!state.units.find((u) => u.alive && u.x === boat.x && u.y === boat.y));
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const unit of sorted) drawUnit(ctx, state, unit, ui, time);
  drawTargeting(ctx, state, ui, time);
  ctx.restore();
}

function drawTile(ctx, state, x, y, time) {
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  const ch = tileAt(state.map, x, y);
  const flooded = isFlooded(state, x, y);
  const warning = willFlood(state, x, y);
  const jitter = hash2(x, y) * 14 - 7;
  let base = "#3f7d4e";
  if (ch === "~") base = "#11607e";
  else if (ch === "w") base = "#e3c98f";
  else if (ch === ".") base = "#4c8a52";
  else if (ch === "T") base = "#8a6d4f";
  else if (ch === "P") base = "#47855a";
  else if (ch === "#") base = "#5d6b73";
  else if (ch === "B") base = "#11607e";
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = jitter > 0 ? "#ffffff" : "#000000";
  ctx.fillRect(px, py, TILE, TILE);
  ctx.restore();

  if (ch === "~" || flooded || ch === "B") {
    const depth = ch === "~" ? 1 : flooded ? 0.82 : 0.9;
    const g = ctx.createLinearGradient(px, py, px, py + TILE);
    g.addColorStop(0, `rgba(46,166,196,${depth})`);
    g.addColorStop(1, `rgba(10,80,110,${depth})`);
    ctx.fillStyle = g;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = "rgba(190,242,255,0.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      const wy = py + 16 + i * 28 + Math.sin(time / 500 + x + y * 2 + i * 2) * 2.5;
      ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + 22, wy - 5, px + 32, wy);
      ctx.quadraticCurveTo(px + 44, wy + 5, px + 56, wy);
      ctx.stroke();
    }
  }
  if (ch === "w" && !flooded) {
    ctx.fillStyle = "rgba(255,244,214,0.8)";
    for (let i = 0; i < 4; i++) {
      const sx = px + 10 + hash2(x, y, i + 3) * 44;
      const sy = py + 10 + hash2(y, x, i + 9) * 44;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 3.4, 2.2, hash2(x, y, i) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (ch === "." || ch === "P") {
    ctx.strokeStyle = "rgba(20,70,35,0.45)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const gx = px + 8 + hash2(x, y, i + 20) * 48;
      const gy = py + 46 + hash2(y, x, i + 30) * 12;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 3, gy - 9);
      ctx.moveTo(gx + 4, gy);
      ctx.lineTo(gx + 7, gy - 10);
      ctx.stroke();
    }
  }
  if (warning) {
    ctx.save();
    ctx.fillStyle = "rgba(64,196,255,0.34)";
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = `rgba(126,227,255,${0.65 + 0.35 * Math.sin(time / 160)})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    ctx.setLineDash([]);
    text(ctx, "💧", px + TILE - 13, py + 14, 17, CYAN, "center");
    ctx.restore();
  }
  const cur = state.map.currents.find((c) => c.x === x && c.y === y);
  if (cur) drawCurrentArrow(ctx, px, py, cur, time, flooded || ch === "~");
  if (ch === "B") drawBridge(ctx, px, py);
  if (ch === "T") drawTower(ctx, px, py);
  if (ch === "P") drawPalm(ctx, px, py, x, y);
  if (ch === "#") drawRock(ctx, px, py, x, y);
  ctx.strokeStyle = "rgba(4,30,42,0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawCurrentArrow(ctx, px, py, cur, time, inWater) {
  const cx = px + TILE / 2;
  const cy = py + TILE / 2;
  const drift = ((time / 420) % 1) * 14 - 7;
  ctx.save();
  ctx.translate(cx + cur.dx * drift, cy + cur.dy * drift);
  ctx.rotate(Math.atan2(cur.dy, cur.dx));
  ctx.globalAlpha = inWater ? 0.98 : 0.9;
  ctx.fillStyle = inWater ? "#d8f7ff" : "#0e7d9e";
  ctx.strokeStyle = "#075a78";
  ctx.lineWidth = 1.5;
  for (const off of [-15, 3]) {
    ctx.beginPath();
    ctx.moveTo(off - 8, -11);
    ctx.lineTo(off + 7, 0);
    ctx.lineTo(off - 8, 11);
    ctx.lineTo(off - 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawBridge(ctx, px, py) {
  ctx.save();
  ctx.fillStyle = "#9a6b3f";
  ctx.fillRect(px + 3, py + 14, TILE - 6, TILE - 28);
  ctx.strokeStyle = "#6e4a28";
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(px + 8 + i * 12, py + 14);
    ctx.lineTo(px + 8 + i * 12, py + TILE - 14);
    ctx.stroke();
  }
  ctx.fillStyle = "#7c552f";
  ctx.fillRect(px + 3, py + 11, TILE - 6, 6);
  ctx.fillRect(px + 3, py + TILE - 17, TILE - 6, 6);
  ctx.restore();
}

function drawTower(ctx, px, py) {
  ctx.save();
  ctx.fillStyle = "#a8845c";
  ctx.fillRect(px + 12, py + 22, 40, 36);
  ctx.fillStyle = "#8a6d4f";
  for (let i = 0; i < 4; i++) ctx.fillRect(px + 10 + i * 12, py + 14, 8, 12);
  ctx.fillStyle = "#c49a68";
  ctx.fillRect(px + 8, py + 24, 48, 7);
  ctx.fillStyle = "#5d4630";
  ctx.fillRect(px + 27, py + 38, 11, 20);
  ctx.strokeStyle = "rgba(60,40,20,0.6)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 12, py + 22, 40, 36);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(px + 32, py + 2);
  ctx.lineTo(px + 46, py + 7);
  ctx.lineTo(px + 32, py + 12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#5d4630";
  ctx.beginPath();
  ctx.moveTo(px + 32, py + 2);
  ctx.lineTo(px + 32, py + 16);
  ctx.stroke();
  ctx.restore();
}

function drawPalm(ctx, px, py, x, y) {
  const cx = px + 20 + hash2(x, y, 51) * 22;
  const baseY = py + TILE - 8;
  ctx.save();
  ctx.strokeStyle = "#7c552f";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  ctx.quadraticCurveTo(cx + 5, baseY - 24, cx + 11, baseY - 40);
  ctx.stroke();
  ctx.strokeStyle = "#2e7d46";
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.92 + i * 0.36;
    ctx.beginPath();
    ctx.moveTo(cx + 11, baseY - 40);
    ctx.quadraticCurveTo(
      cx + 11 + Math.cos(a) * 17, baseY - 40 + Math.sin(a) * 15 - 5,
      cx + 11 + Math.cos(a) * 27, baseY - 40 + Math.sin(a) * 22 + 7,
    );
    ctx.stroke();
  }
  ctx.fillStyle = "#6e4a28";
  ctx.beginPath();
  ctx.arc(cx + 8, baseY - 36, 4, 0, Math.PI * 2);
  ctx.arc(cx + 15, baseY - 35, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRock(ctx, px, py, x, y) {
  ctx.save();
  const s = hash2(x, y, 77) * 8;
  ctx.fillStyle = "#71808a";
  ctx.beginPath();
  ctx.moveTo(px + 8, py + 52);
  ctx.lineTo(px + 16, py + 24 + s);
  ctx.lineTo(px + 34, py + 12);
  ctx.lineTo(px + 52, py + 28);
  ctx.lineTo(px + 57, py + 52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#93a5b0";
  ctx.beginPath();
  ctx.moveTo(px + 16, py + 24 + s);
  ctx.lineTo(px + 34, py + 12);
  ctx.lineTo(px + 40, py + 34);
  ctx.lineTo(px + 24, py + 42);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(30,45,55,0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBoat(ctx, x, y, time, occupied) {
  const { px, py } = tileCenter(x, y);
  const bob = Math.sin(time / 480 + x * 2 + y) * 2;
  ctx.save();
  ctx.translate(px, py + 14 + bob);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(0, 12, 27, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#a96f35";
  ctx.beginPath();
  ctx.moveTo(-28, -4);
  ctx.lineTo(28, -4);
  ctx.lineTo(19, 11);
  ctx.lineTo(-19, 11);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#c98a4b";
  ctx.fillRect(-28, -9, 56, 7);
  ctx.strokeStyle = "#6e4a28";
  ctx.lineWidth = 2;
  ctx.strokeRect(-28, -9, 56, 7);
  if (!occupied) {
    ctx.strokeStyle = "#7c552f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(0, -30);
    ctx.stroke();
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath();
    ctx.moveTo(1, -30);
    ctx.lineTo(17, -18);
    ctx.lineTo(1, -11);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawMoveOverlay(ctx, state, ui, time) {
  const unit = activeUnit(state);
  if (!unit || unit.side !== "player" || ui.screen !== "battle" || ui.animating) return;
  if (ui.mode === "move" && ui.reachable) {
    for (const tile of ui.reachable.values()) {
      if (tile.x === unit.x && tile.y === unit.y) continue;
      const px = BOARD_X + tile.x * TILE;
      const py = BOARD_Y + tile.y * TILE;
      const danger = willFlood(state, tile.x, tile.y) && !boatAt(state, tile.x, tile.y);
      ctx.fillStyle = danger ? "rgba(255,170,60,0.30)" : "rgba(70,170,255,0.20)";
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = danger ? "rgba(255,190,80,0.9)" : "rgba(150,220,255,0.85)";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      text(ctx, String(tile.cost), px + TILE - 10, py + TILE - 10, 13, "#eaf6ff", "center", "800");
    }
  }
  if (ui.pathPreview && ui.pathPreview.length > 1) {
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.setLineDash([2, 10]);
    ctx.lineDashOffset = -time / 40;
    ctx.beginPath();
    ui.pathPreview.forEach((t, i) => {
      const { px, py } = tileCenter(t.x, t.y);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const end = ui.pathPreview[ui.pathPreview.length - 1];
    const c = tileCenter(end.x, end.y);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c.px, c.py, 15 + Math.sin(time / 150) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (ui.cursor) {
    const px = BOARD_X + ui.cursor.x * TILE;
    const py = BOARD_Y + ui.cursor.y * TILE;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 3;
    const L = 14;
    for (const [cx, cy, sx, sy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * L);
      ctx.stroke();
    }
  }
}

function drawTargeting(ctx, state, ui, time) {
  if (ui.screen !== "battle") return;
  const unit = activeUnit(state);
  if (!unit || unit.side !== "player") return;
  for (const target of ui.targets || []) {
    const { px, py } = tileCenter(target.x, target.y);
    const ability = ui.mode === "ability";
    ctx.save();
    ctx.strokeStyle = ability ? GOLD : CORAL;
    ctx.lineWidth = 4;
    const r = 27 + Math.sin(time / 140) * 2.5;
    ctx.beginPath();
    ctx.arc(px, py - 4, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.moveTo(px + dx * (r - 6), py - 4 + dy * (r - 6));
      ctx.lineTo(px + dx * (r + 7), py - 4 + dy * (r + 7));
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function drawUnitFigure(ctx, unit, px, py, scale, time, opts = {}) {
  const cls = classOf(unit);
  const look = cls.look;
  const bob = Math.sin(time / 420 + unit.bobSeed) * 1.6;
  const f = unit.facing || 1;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.scale(scale * f, scale);
  if (opts.dim) ctx.globalAlpha = 0.55;
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 24, 19, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // eel mount first, it carries the rider
  if (look.gear === "lance") {
    ctx.strokeStyle = "#3fae7a";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-24, 20);
    ctx.quadraticCurveTo(-8, 8, 8, 18);
    ctx.quadraticCurveTo(20, 25, 29, 13);
    ctx.stroke();
    ctx.fillStyle = "#3fae7a";
    ctx.beginPath();
    ctx.ellipse(30, 11, 8, 6, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#123";
    ctx.beginPath();
    ctx.arc(33, 9, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // legs
  ctx.strokeStyle = "#26313a";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-4, 8);
  ctx.lineTo(-7, 23);
  ctx.moveTo(5, 8);
  ctx.lineTo(9, 23);
  ctx.stroke();
  // body / coat
  ctx.fillStyle = look.body;
  ctx.beginPath();
  ctx.moveTo(-11, 14);
  ctx.lineTo(-8, -12);
  ctx.quadraticCurveTo(0, -17, 9, -12);
  ctx.lineTo(12, 14);
  ctx.quadraticCurveTo(0, 18, -11, 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // sash / belt
  ctx.fillStyle = look.trim;
  ctx.fillRect(-10, 2, 21, 5);
  // head
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(1, -21, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1c242c";
  ctx.beginPath();
  ctx.arc(4.5, -22, 1.6, 0, Math.PI * 2);
  ctx.fill();
  drawHat(ctx, look);
  ctx.fillStyle = "#1c242c";
  ctx.beginPath();
  ctx.arc(4.5, -21, 1.7, 0, Math.PI * 2);
  ctx.fill();
  drawGear(ctx, look, unit);
  ctx.restore();
}

function drawHat(ctx, look) {
  ctx.save();
  if (look.hat === "helm") {
    ctx.fillStyle = "#b9c6cf";
    ctx.beginPath();
    ctx.arc(1, -23, 9.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-9, -24, 20, 4);
    ctx.fillStyle = look.trim;
    ctx.fillRect(-1, -36, 4, 9);
  } else if (look.hat === "hood") {
    ctx.fillStyle = look.body;
    ctx.beginPath();
    ctx.arc(0, -22, 11, Math.PI * 0.95, Math.PI * 2.02);
    ctx.quadraticCurveTo(10, -14, 6, -13);
    ctx.quadraticCurveTo(0, -18, -7, -13);
    ctx.quadraticCurveTo(-11, -15, -11, -22);
    ctx.closePath();
    ctx.fill();
  } else if (look.hat === "circlet") {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1, -24, 8.5, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = CYAN;
    ctx.beginPath();
    ctx.arc(1, -31, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (look.hat === "cap") {
    ctx.fillStyle = "#e8dcc0";
    ctx.beginPath();
    ctx.arc(1, -24, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(4, -25, 13, 3.5);
  } else if (look.hat === "bandana") {
    ctx.fillStyle = "#c0392b";
    ctx.beginPath();
    ctx.arc(1, -23, 9.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-9, -25, 20, 5);
    ctx.beginPath();
    ctx.moveTo(-8, -22);
    ctx.lineTo(-16, -12);
    ctx.lineTo(-6, -14);
    ctx.closePath();
    ctx.fill();
  } else if (look.hat === "crown") {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-8, -27);
    ctx.lineTo(-8, -37);
    ctx.lineTo(-3, -30);
    ctx.lineTo(1, -39);
    ctx.lineTo(5, -30);
    ctx.lineTo(10, -37);
    ctx.lineTo(10, -27);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2ec4b6";
    ctx.beginPath();
    ctx.arc(1, -29, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGear(ctx, look, unit) {
  ctx.save();
  ctx.lineCap = "round";
  const gear = look.gear;
  if (gear === "spearShield") {
    ctx.strokeStyle = "#7c552f";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(15, 16);
    ctx.lineTo(21, -34);
    ctx.stroke();
    ctx.fillStyle = "#d7e3ea";
    ctx.beginPath();
    ctx.moveTo(21, -42);
    ctx.lineTo(25, -31);
    ctx.lineTo(17, -31);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2e7fa8";
    ctx.beginPath();
    ctx.moveTo(-17, -14);
    ctx.lineTo(-6, -17);
    ctx.lineTo(-6, 4);
    ctx.quadraticCurveTo(-11, 13, -17, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-11.5, -11);
    ctx.lineTo(-8.5, -3);
    ctx.lineTo(-14.5, -3);
    ctx.closePath();
    ctx.fill();
  } else if (gear === "crossbow") {
    ctx.strokeStyle = "#6e4a28";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(26, -10);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(24, -10, 13, -1.25, 1.25);
    ctx.stroke();
    ctx.strokeStyle = "#e8dcc0";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(28, -22);
    ctx.lineTo(15, -9);
    ctx.lineTo(28, 2);
    ctx.stroke();
    ctx.fillStyle = "#d7e3ea";
    ctx.beginPath();
    ctx.moveTo(31, -10);
    ctx.lineTo(24, -13);
    ctx.lineTo(24, -7);
    ctx.closePath();
    ctx.fill();
  } else if (gear === "staff" || gear === "conch") {
    ctx.strokeStyle = "#5d4630";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(14, 18);
    ctx.lineTo(18, -28);
    ctx.stroke();
    const orb = ctx.createRadialGradient(18, -33, 1, 18, -33, 9);
    orb.addColorStop(0, "#eaffff");
    orb.addColorStop(0.5, gear === "staff" ? "#2ec4b6" : "#ffb3a7");
    orb.addColorStop(1, gear === "staff" ? "#0b6e63" : "#a83a3a");
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(18, -33, 8, 0, Math.PI * 2);
    ctx.fill();
    if (gear === "conch") {
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(18, -33, 4.5, 0, Math.PI * 1.6);
      ctx.stroke();
    }
  } else if (gear === "gaff" || gear === "lance" || gear === "trident") {
    ctx.strokeStyle = "#7c552f";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(12, 16);
    ctx.lineTo(24, -30);
    ctx.stroke();
    ctx.strokeStyle = "#d7e3ea";
    ctx.lineWidth = 3;
    if (gear === "gaff") {
      ctx.beginPath();
      ctx.arc(24, -33, 6, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
    } else if (gear === "lance") {
      ctx.fillStyle = "#d7e3ea";
      ctx.beginPath();
      ctx.moveTo(27, -42);
      ctx.lineTo(30, -29);
      ctx.lineTo(21, -29);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      for (const dx of [-6, 0, 6]) {
        ctx.moveTo(24 + dx, -28);
        ctx.lineTo(24 + dx, -42);
      }
      ctx.moveTo(18, -34);
      ctx.lineTo(30, -34);
      ctx.stroke();
    }
  } else if (gear === "cutlass") {
    ctx.strokeStyle = "#d7e3ea";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(11, -4);
    ctx.quadraticCurveTo(26, -12, 29, -27);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, -1);
    ctx.lineTo(14, -8);
    ctx.stroke();
  } else if (gear === "sling") {
    ctx.strokeStyle = "#e8dcc0";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(11, -8);
    ctx.quadraticCurveTo(26, -26, 20, -36);
    ctx.stroke();
    ctx.fillStyle = "#f2e3c9";
    ctx.beginPath();
    ctx.arc(20, -37, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8a6d3b";
    ctx.beginPath();
    ctx.arc(-12, 8, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (gear === "anchor") {
    ctx.strokeStyle = "#39434c";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(16, -30);
    ctx.lineTo(16, 8);
    ctx.moveTo(6, -22);
    ctx.lineTo(26, -22);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, -2, 13, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.fillStyle = "#39434c";
    for (const sx of [3, 29]) {
      ctx.beginPath();
      ctx.moveTo(sx, 2);
      ctx.lineTo(sx + (sx < 16 ? -4 : 4), -7);
      ctx.lineTo(sx + (sx < 16 ? 5 : -5), -4);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawUnit(ctx, state, unit, ui, time) {
  const override = ui.positions && ui.positions[unit.id];
  const { px, py } = override || tileCenter(unit.x, unit.y);
  const isActive = state.activeId === unit.id && ui.screen === "battle";
  const terrain = terrainAt(state.map, unit.x, unit.y);
  const lift = terrain.high ? -10 : 0;
  ctx.save();
  // side ring
  ctx.strokeStyle = unit.side === "player" ? CYAN : CORAL;
  ctx.lineWidth = isActive ? 4 : 2.5;
  ctx.globalAlpha = isActive ? 0.75 + 0.25 * Math.sin(time / 140) : 0.85;
  ctx.beginPath();
  ctx.ellipse(px, py + 23 + lift, isActive ? 27 : 23, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (isActive) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    const ay = py - 58 + Math.sin(time / 180) * 3;
    ctx.moveTo(px - 9, ay);
    ctx.lineTo(px + 9, ay);
    ctx.lineTo(px, ay + 12);
    ctx.closePath();
    ctx.fill();
  }
  drawUnitFigure(ctx, unit, px, py + 2 + lift, unit.cls === "brute" || unit.cls === "tideking" ? 1.34 : 1.18, time, {
    dim: unit.acted && !isActive,
  });
  if (unit.flash > 0) {
    ctx.globalAlpha = Math.min(0.65, unit.flash);
    ctx.fillStyle = "#ffdddd";
    ctx.beginPath();
    ctx.arc(px, py - 8 + lift, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // name + HP
  const w = 54;
  const bx = px - w / 2;
  const by = py + 31 + lift;
  ctx.fillStyle = "rgba(3,22,32,0.82)";
  roundRect(ctx, bx - 2, by - 13, w + 4, 24, 5);
  ctx.fill();
  text(ctx, unit.name, px, by - 6, 13, unit.side === "player" ? "#c9f2ff" : "#ffd2cb", "center", "800");
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(bx, by + 2, w, 6);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? "#57d977" : frac > 0.25 ? "#ffd166" : "#ff6b6b";
  ctx.fillRect(bx, by + 2, w * frac, 6);
  text(ctx, `${unit.hp}`, px + w / 2 + 11, by + 5, 11, INK, "left", "800");
  if (unit.cooldown === 0 && unit.side === "player") {
    text(ctx, "⚡", px - w / 2 - 9, by - 6, 13, GOLD, "center");
  }
  ctx.restore();
}

function drawSidebar(ctx, state, ui, time) {
  panel(ctx, SIDE_X, BOARD_Y, SIDE_W, 576);
  drawTurnOrder(ctx, state, ui);
  drawUnitCard(ctx, state, ui, time);
  drawButtons(ctx, state, ui);
  drawLog(ctx, state);
}

function drawTurnOrder(ctx, state, ui) {
  text(ctx, "⏭ TURN ORDER", SIDE_X + 16, BOARD_Y + 20, 16, GOLD, "left", "800");
  text(ctx, "fastest first", SIDE_X + SIDE_W - 16, BOARD_Y + 20, 12, DIM, "right", "600");
  const order = upcomingOrder(state, 8);
  order.forEach((unit, i) => {
    const x = SIDE_X + 14 + i * 53;
    const y = BOARD_Y + 34;
    const isActive = unit.id === state.activeId;
    roundRect(ctx, x, y, 48, 62, 8);
    ctx.fillStyle = isActive ? "rgba(255,209,102,0.28)" : unit.side === "player" ? "rgba(46,127,168,0.35)" : "rgba(168,58,58,0.35)";
    ctx.fill();
    ctx.strokeStyle = isActive ? GOLD : unit.side === "player" ? "rgba(126,227,255,0.6)" : "rgba(255,122,107,0.6)";
    ctx.lineWidth = isActive ? 3 : 1.5;
    ctx.stroke();
    drawUnitFigure(ctx, unit, x + 24, y + 26, 0.62, 0, {});
    text(ctx, unit.name.slice(0, 7), x + 24, y + 50, 10.5, INK, "center", "800");
    if (isActive) text(ctx, "NOW", x + 24, y + 8, 10, GOLD, "center", "800");
    else text(ctx, String(i), x + 24, y + 8, 10, DIM, "center", "700");
  });
}

function drawUnitCard(ctx, state, ui, time) {
  const y0 = BOARD_Y + 112;
  const unit = ui.inspect || activeUnit(state);
  if (!unit) return;
  const cls = classOf(unit);
  const isActive = unit.id === state.activeId;
  roundRect(ctx, SIDE_X + 14, y0, SIDE_W - 28, 196, 10);
  ctx.fillStyle = "rgba(10,52,72,0.85)";
  ctx.fill();
  ctx.strokeStyle = unit.side === "player" ? "rgba(126,227,255,0.55)" : "rgba(255,122,107,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  drawUnitFigure(ctx, unit, SIDE_X + 54, y0 + 60, 1.08, time, {});
  text(ctx, `${unit.name} · ${cls.name}`, SIDE_X + 104, y0 + 24, 20, INK, "left", "800", "Georgia, serif");
  text(ctx, isActive ? (unit.side === "player" ? "★ YOUR MOVE" : "★ ENEMY TURN") : unit.side === "player" ? "Defender" : "Enemy", SIDE_X + 104, y0 + 47, 13, isActive ? GOLD : DIM, "left", "800");
  // HP bar
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, SIDE_X + 104, y0 + 58, 300, 14, 6);
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? "#57d977" : frac > 0.25 ? "#ffd166" : "#ff6b6b";
  roundRect(ctx, SIDE_X + 104, y0 + 58, 300 * frac, 14, 6);
  ctx.fill();
  text(ctx, `HP ${unit.hp}/${unit.maxHp}`, SIDE_X + 254, y0 + 65, 13, "#06222e", "center", "800");
  const range = cls.rangeMin === cls.rangeMax ? `${cls.rangeMax}` : `${cls.rangeMin}–${cls.rangeMax}`;
  text(ctx, `👣 Move ${unit.move}   🎯 Range ${range}   ⚔ ${cls.weapon} ${cls.damage} dmg`, SIDE_X + 20, y0 + 92, 14.5, INK, "left", "700");
  text(ctx, `⚡ ${cls.ability}${unit.cooldown > 0 ? ` (ready in ${unit.cooldown})` : ""}`, SIDE_X + 20, y0 + 114, 14.5, GOLD, "left", "800");
  wrapText(ctx, cls.abilityText, SIDE_X + 20, y0 + 134, SIDE_W - 60, 13, DIM, 17, 2);
  const tile = terrainAt(state.map, unit.x, unit.y);
  const boat = boatAt(state, unit.x, unit.y);
  const ground = boat ? "on a skiff (safe)" : isFlooded(state, unit.x, unit.y) ? "SWIMMING!" : willFlood(state, unit.x, unit.y) ? `${tile.name} — FLOODS SOON!` : tile.name;
  text(ctx, `📍 ${ground}${tile.cover ? ` · cover ${tile.cover}%` : ""}${tile.high ? " · +1 range" : ""}`, SIDE_X + 20, y0 + 178, 13.5,
    ground.includes("FLOODS") || ground.includes("SWIM") ? CORAL : CYAN, "left", "800");

  if (ui.forecast) drawForecast(ctx, state, ui);
}

function drawForecast(ctx, state, ui) {
  const { attacker, defender, fc } = ui.forecast;
  const y0 = BOARD_Y + 316;
  roundRect(ctx, SIDE_X + 14, y0, SIDE_W - 28, 86, 10);
  ctx.fillStyle = "rgba(84,32,28,0.92)";
  ctx.fill();
  ctx.strokeStyle = CORAL;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, `⚔ FORECAST: ${attacker.name} → ${defender.name}`, SIDE_X + 28, y0 + 18, 15.5, "#ffd2cb", "left", "800");
  text(ctx, `${fc.damage} DMG`, SIDE_X + 70, y0 + 50, 24, GOLD, "center", "800");
  text(ctx, `${fc.hit}% HIT`, SIDE_X + 185, y0 + 50, 24, fc.hit >= 70 ? "#8affc1" : "#ffd166", "center", "800");
  text(ctx, `${fc.crit}% CRIT`, SIDE_X + 276, y0 + 50, 17, INK, "center", "800");
  text(ctx, fc.lethal ? "☠ LETHAL" : fc.counter ? `counter ${fc.counter.damage} @ ${fc.counter.hit}%` : "no counter",
    SIDE_X + SIDE_W - 24, y0 + 50, 13.5, fc.lethal ? CORAL : DIM, "right", "800");
  const why = fc.reasons.length ? fc.reasons.join(" · ") : "clear shot";
  text(ctx, why, SIDE_X + 28, y0 + 74, 12.5, DIM, "left", "600");
}

function drawButtons(ctx, state, ui) {
  for (const b of buttonRects(state, ui)) {
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.active ? "rgba(255,209,102,0.9)" : b.enabled ? "rgba(20,88,110,0.95)" : "rgba(40,60,70,0.7)";
    ctx.fill();
    ctx.strokeStyle = b.active ? GOLD : "rgba(126,227,255,0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + (b.sub ? 18 : b.h / 2), b.h > 44 ? 16.5 : 14.5,
      b.active ? "#4a3200" : b.enabled ? INK : DIM, "center", "800");
    if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + 38, 11.5, b.active ? "#6b4d00" : DIM, "center", "600");
  }
}

function drawLog(ctx, state) {
  const y0 = BOARD_Y + 544;
  const lines = state.log.slice(-2);
  lines.forEach((line, i) => {
    wrapText(ctx, `• ${line}`, SIDE_X + 16, y0 + i * 17, SIDE_W - 32, 12, i === lines.length - 1 ? INK : DIM, 15, 1);
  });
}

function drawHintBar(ctx, state, ui) {
  panel(ctx, 24, 672, 1232, 38, "rgba(6,32,44,0.95)");
  let hint = ui.message;
  if (!hint) {
    const unit = activeUnit(state);
    if (ui.screen !== "battle") hint = "Mouse or WASD + Enter to play · H help · M sound";
    else if (!unit) hint = "";
    else if (unit.side === "enemy") hint = `${unit.name} is moving… watch the water.`;
    else if (ui.mode === "ability") hint = `${classOf(unit).ability}: click a highlighted target (Esc to cancel).`;
    else if (!unit.moved) hint = `${unit.name}: click a blue tile to move (orange = floods soon), click a red-ringed enemy to attack, or press 1 for ${classOf(unit).ability}.`;
    else hint = `${unit.name}: click a red-ringed enemy to attack, press 1 for ${classOf(unit).ability}, or Space to wait.`;
  }
  text(ctx, hint, 640, 691, 15, INK, "center", "700");
}

function drawFloaters(ctx, ui) {
  for (const f of ui.floaters) {
    const { px, py } = tileCenter(f.x, f.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.font = "800 24px Verdana, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(3,22,32,0.9)";
    const yy = py - 44 - (1 - f.life) * 34;
    ctx.strokeText(f.text, px, yy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, px, yy);
    ctx.restore();
  }
}

function drawBanner(ctx, title, sub) {
  ctx.save();
  ctx.fillStyle = "rgba(4,24,36,0.72)";
  ctx.fillRect(0, 300, VIEW_W, 120);
  text(ctx, title, 640, 348, 46, GOLD, "center", "800", "Georgia, serif");
  if (sub) text(ctx, sub, 640, 392, 18, INK, "center", "700");
  ctx.restore();
}

function drawTitle(ctx, state, ui, time) {
  ctx.save();
  ctx.fillStyle = "rgba(3,20,30,0.66)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, "🌊", 640, 118, 54, CYAN, "center");
  text(ctx, "TIDEBOUND BASTION", 640, 182, 64, GOLD, "center", "800", "Georgia, serif");
  text(ctx, "Benteng Pasang-Surut · turn-based tactics on a reef that drowns every few rounds", 640, 226, 19, INK, "center", "700");
  panel(ctx, 290, 256, 700, 272, "rgba(7,38,52,0.96)");
  const lines = [
    "⚔  Four defenders, one flooding reef, three maps to hold.",
    "⏭  Initiative order: fastest acts first — plan around the queue.",
    "💧  Every round the tide steps: LOW → RISING → HIGH → FALLING.",
    "      Cyan tiles flood at round end. Low sand becomes deep water:",
    "      anyone caught there takes damage and is swept downstream.",
    "➡  Currents push swimmers and bend arrows (−20% hit through one).",
    "⛵  Towers and skiffs stay dry. Shove raiders into the sea!",
  ];
  lines.forEach((line, i) => text(ctx, line, 330, 292 + i * 31, 17.5, INK, "left", "600"));
  const btn = overlayButton(ui);
  drawOverlayButton(ctx, btn, time);
  text(ctx, "Mouse + keyboard · sound on first click · no downloads, plays offline", 640, 656, 14, DIM, "center", "600");
  ctx.restore();
}

function drawHelp(ctx, ui) {
  ctx.save();
  ctx.fillStyle = "rgba(3,20,30,0.78)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 240, 70, 800, 540, "rgba(7,38,52,0.98)");
  text(ctx, "HOW TO PLAY", 640, 112, 34, GOLD, "center", "800", "Georgia, serif");
  const lines = [
    ["Your turn", "The gold arrow marks the active unit. Blue tiles are its move range"],
    ["", "(the number is the path cost; orange tiles flood at round end)."],
    ["Attack", "Red-ringed enemies are in weapon range. Hover one for the forecast:"],
    ["", "damage, hit %, crit, cover, drift, flanking and the counterattack."],
    ["Ability (1)", "Warden shoves · Arbalist pierces cover · Tidecaller drags or heals ·"],
    ["", "Boatwright launches a skiff. Each recharges over 3 rounds."],
    ["The tide", "LOW → RISING (cyan warning) → HIGH (flood + sweep) → FALLING."],
    ["", "Skiffs drift with the current and keep their rider dry."],
    ["Terrain", "Tower: +1 range, +10 hit, cover. Palms: 25% cover, slow."],
    ["", "Reef rock blocks shots. Bridges never flood. Deep water: eels only."],
    ["Keys", "WASD/arrows cursor · Enter select · 1 ability · Space wait ·"],
    ["", "Esc cancel · H help · M mute. Win a map by defeating every enemy."],
  ];
  lines.forEach(([head, body], i) => {
    if (head) text(ctx, head, 290, 158 + i * 35, 16.5, GOLD, "left", "800");
    text(ctx, body, 470, 158 + i * 35, 16, INK, "left", "600");
  });
  drawOverlayButton(ctx, overlayButton(ui), 0);
  ctx.restore();
}

function drawEndCard(ctx, state, ui, won) {
  ctx.save();
  ctx.fillStyle = won ? "rgba(6,40,34,0.66)" : "rgba(40,10,10,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 340, 150, 600, 380, "rgba(7,38,52,0.97)");
  text(ctx, won ? "🏆 MAP CLEARED!" : "🌊 THE TIDE TAKES THE BASTION", 640, 214, won ? 42 : 32, won ? GOLD : CORAL, "center", "800", "Georgia, serif");
  if (won) {
    const stars = ui.stars || 1;
    text(ctx, "★".repeat(stars) + "☆".repeat(3 - stars), 640, 272, 52, GOLD, "center", "800");
    text(ctx, `${state.map.name} held in ${state.round} rounds`, 640, 326, 19, INK, "center", "700");
    const alive = state.units.filter((u) => u.alive && u.side === "player");
    text(ctx, `Defenders standing: ${alive.map((u) => `${u.name} ${u.hp}HP`).join(" · ")}`, 640, 362, 16, DIM, "center", "600");
    text(ctx, ui.lastMap ? "The Tide King is beaten. The reef breathes again — campaign complete!" : "Your party sails on, mending wounds (+8 HP each).", 640, 404, 16.5, CYAN, "center", "700");
    text(ctx, `Campaign stars so far: ${ui.totalStars} / 9`, 640, 442, 16, DIM, "center", "600");
  } else {
    text(ctx, `${state.map.name} fell in round ${state.round}.`, 640, 286, 19, INK, "center", "700");
    text(ctx, "Remember: cyan tiles flood at round end, currents sweep", 640, 336, 16.5, DIM, "center", "600");
    text(ctx, "swimmers, and a shove into deep water is worth 5 damage.", 640, 364, 16.5, DIM, "center", "600");
  }
  drawOverlayButton(ctx, overlayButton(ui), performance.now());
  ctx.restore();
}

function drawOverlayButton(ctx, btn, time) {
  if (!btn) return;
  const pulse = 0.5 + 0.5 * Math.sin(time / 260);
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
  const g = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
  g.addColorStop(0, "#f2c14e");
  g.addColorStop(1, "#d99a26");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = `rgba(255,240,200,${0.55 + pulse * 0.45})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2, 21, "#3d2a00", "center", "800");
}
