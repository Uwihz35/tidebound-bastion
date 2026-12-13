// The three maps of the Tidebound Bastion campaign.
// Terrain legend:  ~ deep water   w low sand (floods at high tide)
//                  . dry grass    T watchtower (high, +1 range)
//                  P palm grove (cover)   # reef rock (blocks shots)
//                  B plank bridge (always safe)
// Currents are listed per map: arrows that sweep swimmers and bend bolts.

export const MAP_W = 12;
export const MAP_H = 9;

export const TERRAIN = {
  "~": { name: "Deep water", cost: 99, floodable: false, cover: 0, high: false, safe: false },
  "w": { name: "Low sand", cost: 1, floodable: true, cover: 0, high: false, safe: false },
  ".": { name: "Dry grass", cost: 1, floodable: false, cover: 0, high: false, safe: true },
  "T": { name: "Watchtower", cost: 2, floodable: false, cover: 15, high: true, safe: true },
  "P": { name: "Palm grove", cost: 2, floodable: false, cover: 25, high: false, safe: true },
  "#": { name: "Reef rock", cost: 99, floodable: false, cover: 0, high: false, safe: false },
  "B": { name: "Plank bridge", cost: 1, floodable: false, cover: 0, high: false, safe: true },
};

export const MAPS = [
  {
    name: "1 · First Flood at Karang Sari",
    objective: "Defeat the raiders before the reef goes under.",
    rows: [
      "~~..P...#~~~",
      "~..T.ww..P.~",
      "~....www..#~",
      ".P..wwww.Bw~",
      "...ww##ww...",
      ".P..wwww.Bw~",
      "~....www..P~",
      "~..T.ww...#~",
      "~~..P...#~~~",
    ],
    currents: [
      { x: 5, y: 3, dx: 1, dy: 0 }, { x: 6, y: 3, dx: 1, dy: 0 },
      { x: 5, y: 5, dx: -1, dy: 0 }, { x: 6, y: 5, dx: -1, dy: 0 },
      { x: 5, y: 2, dx: 0, dy: 1 }, { x: 6, y: 6, dx: 0, dy: -1 },
    ],
    boats: [{ x: 4, y: 4 }, { x: 8, y: 4 }],
    players: [{ x: 1, y: 4 }, { x: 3, y: 1 }, { x: 2, y: 6 }, { x: 1, y: 2 }],
    enemies: [
      { cls: "raider", name: "Raider", x: 9, y: 3 },
      { cls: "raider", name: "Raider", x: 9, y: 5 },
      { cls: "slinger", name: "Slinger", x: 9, y: 2 },
      { cls: "slinger", name: "Slinger", x: 10, y: 6 },
      { cls: "brute", name: "Brute", x: 10, y: 4 },
    ],
  },
  {
    name: "2 · The Sunken Causeway",
    objective: "Cross the causeway. The cultist calls the tide early.",
    rows: [
      "~..P~~#~~P.~",
      "..T.wwBww...",
      ".P..wwBww.#~",
      "~~.wwwBwww.~",
      "...w##B##w..",
      "~~.wwwBwww.~",
      ".P..wwBww.P~",
      "..T.wwBww...",
      "~..P~~#~~..~",
    ],
    currents: [
      { x: 4, y: 3, dx: 0, dy: 1 }, { x: 7, y: 3, dx: 0, dy: 1 },
      { x: 4, y: 5, dx: 0, dy: -1 }, { x: 7, y: 5, dx: 0, dy: -1 },
      { x: 5, y: 1, dx: 1, dy: 0 }, { x: 6, y: 7, dx: -1, dy: 0 },
      { x: 3, y: 4, dx: 1, dy: 0 }, { x: 8, y: 4, dx: -1, dy: 0 },
    ],
    boats: [{ x: 5, y: 4 }, { x: 6, y: 2 }],
    players: [{ x: 1, y: 4 }, { x: 2, y: 1 }, { x: 1, y: 6 }, { x: 2, y: 7 }],
    enemies: [
      { cls: "raider", name: "Raider", x: 9, y: 3 },
      { cls: "eelrider", name: "Eel Rider", x: 8, y: 5 },
      { cls: "slinger", name: "Slinger", x: 10, y: 1 },
      { cls: "cultist", name: "Cultist", x: 10, y: 4 },
      { cls: "brute", name: "Brute", x: 9, y: 6 },
      { cls: "raider", name: "Raider", x: 10, y: 7 },
    ],
  },
  {
    name: "3 · Throne of Wrecks",
    objective: "Bring down the Tide King on his drowning throne.",
    rows: [
      "~~P..#~~P..~",
      "~..T.ww..T.~",
      ".P..wwww..P~",
      "..wwB##Bww..",
      ".P.ww#TT#wP.",
      "..wwB##Bww..",
      ".P..wwww..P~",
      "~..T.ww..T.~",
      "~~P..#~~P..~",
    ],
    currents: [
      { x: 3, y: 3, dx: 1, dy: 0 }, { x: 8, y: 3, dx: -1, dy: 0 },
      { x: 3, y: 5, dx: 1, dy: 0 }, { x: 8, y: 5, dx: -1, dy: 0 },
      { x: 5, y: 2, dx: 0, dy: 1 }, { x: 6, y: 6, dx: 0, dy: -1 },
      { x: 4, y: 4, dx: 0, dy: 1 }, { x: 7, y: 4, dx: 0, dy: -1 },
    ],
    boats: [{ x: 4, y: 3 }, { x: 7, y: 5 }, { x: 5, y: 6 }],
    players: [{ x: 1, y: 4 }, { x: 3, y: 1 }, { x: 2, y: 6 }, { x: 1, y: 2 }],
    enemies: [
      { cls: "tideking", name: "Tide King", x: 6, y: 4 },
      { cls: "eelrider", name: "Eel Rider", x: 9, y: 3 },
      { cls: "eelrider", name: "Eel Rider", x: 9, y: 5 },
      { cls: "cultist", name: "Cultist", x: 10, y: 2 },
      { cls: "slinger", name: "Slinger", x: 10, y: 6 },
      { cls: "brute", name: "Brute", x: 9, y: 4 },
    ],
  },
];

export function tileAt(map, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return "~";
  return map.rows[y][x];
}

export function terrainAt(map, x, y) {
  return TERRAIN[tileAt(map, x, y)];
}

export function currentAt(map, x, y) {
  return map.currents.find((c) => c.x === x && c.y === y) || null;
}
