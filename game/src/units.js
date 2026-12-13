// Unit classes for Tidebound Bastion: silhouettes, stats, weapons and abilities.
// Every class is drawn from its `look` recipe in render.js, so classes stay
// readable at a glance: spear+shield, crossbow, tide staff, boatwright tools,
// and on the enemy side a cutlass, sling, anchor-maul, eel mount and conch.

export const CLASSES = {
  warden: {
    name: "Warden", side: "player", hp: 30, move: 4, speed: 6,
    weapon: "Reef Spear", rangeMin: 1, rangeMax: 1, damage: 9, hit: 88, crit: 10,
    ability: "Shove", abilityText: "Push an adjacent enemy 2 tiles. Into deep water or a current: +5 sweep damage.",
    blurb: "Holds the causeway. Shoves raiders into the tide.",
    look: { body: "#2e7fa8", trim: "#f2c14e", skin: "#e8b48c", gear: "spearShield", hat: "helm" },
  },
  arbalist: {
    name: "Arbalist", side: "player", hp: 20, move: 4, speed: 8,
    weapon: "Coral Arbalest", rangeMin: 2, rangeMax: 4, damage: 8, hit: 82, crit: 15,
    ability: "Piercing Bolt", abilityText: "Shoot through cover: ignores cover and current drift, +3 damage.",
    blurb: "Deadliest from a tower. Currents bend her bolts.",
    look: { body: "#7a4fa3", trim: "#ffd166", skin: "#c98a5e", gear: "crossbow", hat: "hood" },
  },
  tidecaller: {
    name: "Tidecaller", side: "player", hp: 21, move: 4, speed: 7,
    weapon: "Surge Staff", rangeMin: 1, rangeMax: 3, damage: 7, hit: 85, crit: 8,
    ability: "Riptide", abilityText: "Drag an enemy within 3 tiles 2 tiles along the nearest current, or heal an ally for 10.",
    blurb: "Reads the water. Moves enemies where the sea wants them.",
    look: { body: "#1f9d8a", trim: "#b8f1e4", skin: "#8a5a3b", gear: "staff", hat: "circlet" },
  },
  boatwright: {
    name: "Boatwright", side: "player", hp: 24, move: 5, speed: 9,
    weapon: "Gaff Hook", rangeMin: 1, rangeMax: 1, damage: 7, hit: 90, crit: 12,
    ability: "Launch Skiff", abilityText: "Drop a skiff on an adjacent low or water tile. Anyone standing on it rides the tide safely.",
    blurb: "Fast, and never without a boat when the water comes.",
    look: { body: "#c96f2e", trim: "#ffe3b3", skin: "#e8b48c", gear: "gaff", hat: "cap" },
  },
  raider: {
    name: "Reef Raider", side: "enemy", hp: 22, move: 4, speed: 7,
    weapon: "Cutlass", rangeMin: 1, rangeMax: 1, damage: 8, hit: 85, crit: 10,
    ability: "Boarding Rush", abilityText: "+2 move after wounding a defender.",
    blurb: "First over the reef, first into the water.",
    look: { body: "#a83a3a", trim: "#2b2b33", skin: "#c98a5e", gear: "cutlass", hat: "bandana" },
  },
  slinger: {
    name: "Slinger", side: "enemy", hp: 16, move: 4, speed: 8,
    weapon: "Shell Sling", rangeMin: 2, rangeMax: 3, damage: 6, hit: 80, crit: 10,
    ability: "Skip-Stone", abilityText: "A stone that skips off water: no current drift.",
    blurb: "Lobs shells from behind the palms.",
    look: { body: "#8a6d3b", trim: "#e8dcc0", skin: "#8a5a3b", gear: "sling", hat: "bandana" },
  },
  brute: {
    name: "Anchor Brute", side: "enemy", hp: 38, move: 3, speed: 4,
    weapon: "Anchor Maul", rangeMin: 1, rangeMax: 1, damage: 12, hit: 78, crit: 8,
    ability: "Hullbreaker", abilityText: "Smashes skiffs and shoves defenders back.",
    blurb: "Slow as a falling anchor, and just as final.",
    look: { body: "#5b4a68", trim: "#c0c8d4", skin: "#a8764f", gear: "anchor", hat: "helm" },
  },
  eelrider: {
    name: "Eel Rider", side: "enemy", hp: 20, move: 6, speed: 10,
    weapon: "Eel Lance", rangeMin: 1, rangeMax: 1, damage: 8, hit: 86, crit: 14,
    ability: "Current Born", abilityText: "Moves freely through deep water and rides currents without harm.",
    blurb: "The flood is his road, not his grave.",
    look: { body: "#2f6e4f", trim: "#a7e8bd", skin: "#c98a5e", gear: "lance", hat: "hood" },
  },
  cultist: {
    name: "Conch Cultist", side: "enemy", hp: 19, move: 4, speed: 6,
    weapon: "Conch Blast", rangeMin: 1, rangeMax: 3, damage: 7, hit: 84, crit: 8,
    ability: "Call the Tide", abilityText: "Hastens the flood: the tide advances one extra step.",
    blurb: "Blows the conch, and the sea answers early.",
    look: { body: "#274156", trim: "#e8f4f8", skin: "#e8b48c", gear: "conch", hat: "circlet" },
  },
  tideking: {
    name: "The Tide King", side: "enemy", hp: 52, move: 4, speed: 7,
    weapon: "Trident of Wrecks", rangeMin: 1, rangeMax: 2, damage: 11, hit: 86, crit: 12,
    ability: "Drown the Bastion", abilityText: "Every other round the flood comes a round early, and his guard rides the current.",
    blurb: "He does not fear the water. He schedules it.",
    look: { body: "#123a5c", trim: "#ffd166", skin: "#a8764f", gear: "trident", hat: "crown" },
  },
};

export const PLAYER_ROSTER = [
  { cls: "warden", name: "Sari" },
  { cls: "arbalist", name: "Bima" },
  { cls: "tidecaller", name: "Nara" },
  { cls: "boatwright", name: "Jaka" },
];

export function makeUnit(id, cls, name, x, y) {
  const base = CLASSES[cls];
  return {
    id, cls, name, side: base.side, x, y,
    hp: base.hp, maxHp: base.hp,
    move: base.move, speed: base.speed,
    cooldown: 0, acted: false, moved: false, alive: true,
    facing: base.side === "player" ? 1 : -1,
    flash: 0, bobSeed: (id * 37) % 10,
  };
}

export function classOf(unit) {
  return CLASSES[unit.cls];
}
