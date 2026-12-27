import type { BoardMap } from '../../game/mapgen/generateMap';
import { DIRS } from '../../game/mapgen/roads';
import { dragonLair, MAP_MARGIN_COLS } from './mapGeometry';

// No game RNG. Replays, network peers and loaded games must agree on every feature.
export function cellRandom(i: number, salt: number) {
  let n = Math.imul(i + 1, 0x9e3779b1) ^ salt;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function landscape(map: BoardMap) {
  const { rows, cols, cells } = map;
  const lair = dragonLair(map);
  const salt = cells.reduce((n, m) => Math.imul(n ^ m, 16777619), 2166136261);
  // A river follows a column boundary. Count each link once from its west end.
  // Pin bends at crossings so bridges always line up with the original road art.
  const channels = [];
  for (let x = 1; x < cols; x++) {
    if (x >= lair.x && x <= lair.x + lair.w) continue;
    const bridges = [];
    for (let y = 0; y < rows; y++) {
      const mask = cells[y * cols + x - 1];
      for (const dir of [1, 2, 3]) {
        if (mask & (1 << dir)) {
          const dy = DIRS[dir][1];
          bridges.push({ x, y: y + 0.5 + dy / 2, angle: dy * 45 });
        }
      }
    }

    const score = Math.abs(bridges.length - 2) * 2 + cellRandom(x, salt);
    if (bridges.length) channels.push({ x, bridges, score });
  }

  const river = channels.sort((a, b) => a.score - b.score)[0];
  const course: { x: number; y: number }[] = [];
  if (river) {
    for (let i = 0; i <= rows * 32; i++) {
      const y = i / 32;
      const clearance = river.bridges.reduce((v, b) => Math.min(v, Math.abs(b.y - y)), 1);
      const bend = 0.16 * Math.sin(y * 3.1 + (salt % 13)) + 0.074 * Math.sin(y * 6.4);
      course.push({ x: river.x + bend * Math.min(1, clearance * 2) ** 2, y });
    }
  }

  const scenery = [];
  for (let y = 0; y < rows; y++) {
    for (let x = -MAP_MARGIN_COLS; x < cols + MAP_MARGIN_COLS; x++) {
      if (x >= 0 && x < cols && cells[y * cols + x]) continue;
      if (x >= lair.x && x < lair.x + lair.w && y >= lair.y && y < lair.y + lair.h) continue;
      const i = y * (cols + 2 * MAP_MARGIN_COLS) + x + MAP_MARGIN_COLS;
      const roll = cellRandom(i, salt + 2);
      const bank = river && Math.abs(x + 0.5 - river.x) < 1;
      const margin = x < 0 || x >= cols;
      if (!margin && roll < 0.15) continue;
      const ridge = cellRandom(Math.floor((x + 1) / 2) + Math.floor(y / 2) * cols, salt + 8);
      const kind =
        !bank && (ridge < 0.23 || (margin && y === 0)) ? 0 : roll < 0.35 ? 3 : ridge < 0.62 ? 1 : 2;
      const size = (kind === 0 ? 1.12 : kind === 3 ? 0.61 : 0.79) + cellRandom(i, salt + 3) * 0.17;
      const shift = bank ? Math.sign(x + 0.5 - river.x) * 0.13 : 0;
      scenery.push({ x: x + 0.5 + shift, y: y + 0.5, kind, size, mirror: roll > 0.62 });
    }
  }

  return { salt, course, bridges: river?.bridges ?? [], scenery };
}
