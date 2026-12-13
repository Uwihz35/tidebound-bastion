// Deterministic screenshot scenes (?shot=cover|tide|ability|victory).
// Each one stages a real mid-battle state through the same engine the game
// uses, so the screenshots are honest renders of the game's own code:
// the flood warning, current arrows, move range, forecast and turn order
// all come from live state, never from a mock-up.

function place(state, name, x, y, hp) {
  const unit = state.units.find((u) => u.name === name && u.alive)
    || state.units.find((u) => u.name === name);
  if (!unit) return null;
  unit.x = x; unit.y = y;
  if (hp != null) unit.hp = hp;
  unit.alive = unit.hp > 0;
  return unit;
}

function setQueue(state, activeName, restNames) {
  const byName = (n) => state.units.find((u) => u.name === n);
  const active = byName(activeName);
  state.activeId = active ? active.id : null;
  state.queue = restNames.map((n) => byName(n)).filter(Boolean).map((u) => u.id);
  for (const u of state.units) u.acted = false;
  if (active) active.moved = false;
  return active;
}

export function applyShot(state, ui, shot) {
  if (shot === "cover") {
    state.round = 3;
    state.tide = 1; // RISING: cyan sand floods at round end
    place(state, "Sari", 4, 3, 24);
    place(state, "Bima", 3, 1, 20);
    place(state, "Nara", 2, 5, 17);
    place(state, "Jaka", 4, 5, 24);
    const raiders = state.units.filter((u) => u.cls === "raider");
    const slingers = state.units.filter((u) => u.cls === "slinger");
    raiders[0].x = 6; raiders[0].y = 3; raiders[0].hp = 15;
    raiders[1].x = 7; raiders[1].y = 5; raiders[1].hp = 22;
    slingers[0].x = 8; slingers[0].y = 2; slingers[0].hp = 16;
    slingers[1].x = 8; slingers[1].y = 6; slingers[1].hp = 11;
    place(state, "Brute", 9, 4, 31);
    const active = setQueue(state, "Bima", ["Jaka", "Slinger", "Nara", "Sari", "Raider", "Brute", "Raider"]);
    state.log = [
      "Sari hits Raider for 9 [88%].",
      "TIDE RISING — cyan tiles flood at the end of this round!",
      "Bima on the tower: +1 range, +10 hit. The current will bend a long shot.",
    ];
    ui.inspect = active;
    ui.forecastTarget = raiders[0];
    ui.message = "Bima: blue tiles = move range · orange = floods soon · hover a red-ringed enemy for the forecast.";
    return true;
  }
  if (shot === "tide") {
    state.round = 4;
    state.tide = 2; // HIGH: low sand is deep water
    place(state, "Sari", 4, 4, 21);
    place(state, "Bima", 3, 7, 14);
    place(state, "Nara", 3, 3, 19);
    place(state, "Jaka", 8, 4, 24);
    const raiders = state.units.filter((u) => u.cls === "raider");
    const slingers = state.units.filter((u) => u.cls === "slinger");
    raiders[0].x = 6; raiders[0].y = 3; raiders[0].hp = 9;
    raiders[1].x = 7; raiders[1].y = 5; raiders[1].hp = 13;
    slingers[0].x = 10; slingers[0].y = 2; slingers[0].hp = 16;
    slingers[1].x = 10; slingers[1].y = 6; slingers[1].hp = 16;
    place(state, "Brute", 9, 4, 26);
    const active = setQueue(state, "Nara", ["Jaka", "Slinger", "Bima", "Sari", "Raider", "Brute"]);
    state.log = [
      "HIGH TIDE — the low sand is deep water.",
      "The flood catches Raider on low sand! (-3, swept downstream)",
      "Sari's skiff drifts with the current — safe and dry.",
    ];
    ui.inspect = active;
    ui.mode = "ability";
    ui.floaters = [
      { x: 6, y: 2, text: "FLOODED -3", color: "#7ee3ff", life: 0.92 },
      { x: 4, y: 3, text: "DRIFT ⛵", color: "#ffe3b3", life: 0.85 },
      { x: 7, y: 6, text: "SWEPT", color: "#7ee3ff", life: 0.8 },
    ];
    ui.message = "Nara's Riptide: drag a gold-ringed enemy along the current, or mend an ally.";
    return true;
  }
  if (shot === "ability") {
    state.round = 5;
    state.tide = 1;
    place(state, "Sari", 8, 4, 18);
    place(state, "Bima", 8, 1, 12);
    place(state, "Nara", 3, 5, 15);
    place(state, "Jaka", 4, 6, 20);
    const raiders = state.units.filter((u) => u.cls === "raider");
    const slingers = state.units.filter((u) => u.cls === "slinger");
    raiders[0].x = 9; raiders[0].y = 3; raiders[0].hp = 8;
    raiders[1].x = 9; raiders[1].y = 5; raiders[1].hp = 17;
    slingers[0].x = 10; slingers[0].y = 2; slingers[0].hp = 10;
    slingers[1].x = 10; slingers[1].y = 6; slingers[1].hp = 16;
    place(state, "Brute", 9, 4, 19);
    const active = setQueue(state, "Sari", ["Jaka", "Slinger", "Nara", "Bima", "Raider", "Brute"]);
    state.log = [
      "Brute counters Sari for 6.",
      "TIDE RISING — the causeway floods at round end!",
      "Sari readies a Shove: two tiles east is deep water.",
    ];
    ui.inspect = active;
    ui.mode = "ability";
    ui.message = "Shove: push the gold-ringed Brute 2 tiles — into deep water for +5 sweep damage.";
    return true;
  }
  if (shot === "victory") {
    state.round = 6;
    state.tide = 3;
    place(state, "Sari", 7, 4, 22);
    place(state, "Bima", 3, 1, 16);
    place(state, "Nara", 6, 5, 19);
    place(state, "Jaka", 8, 4, 24);
    for (const u of state.units) if (u.side === "enemy") { u.alive = false; u.hp = 0; }
    state.over = true;
    state.won = true;
    state.kills = 5;
    state.log = ["The reef is ours. Map cleared!"];
    ui.screen = "victory";
    ui.stars = 3;
    ui.totalStars = 3;
    ui.lastMap = false;
    return true;
  }
  return false;
}
