import { lairBlock, type BoardMap } from '../../game/mapgen/generateMap';

/** One grid cell's side, in units of the board viewport's width (cqi): 4 cells across when zoomed in. */
export const CELL_CQI = 25;
/** Matches .board-generated .tile's own box (1.875x the classic 14.8cqi). */
export const TILE_CQI = 27.75;
// Oblique projection in cell units. Ground art is transformed once around its
// centre. Upright sprites and hit targets use the same matrix at their feet.
export const PITCH = 0.7;
export const SHEAR = -0.32;
export const BORDER_ROWS = 2;
const BORDER_COLS = 2;
export const drawnRows = (map: BoardMap) => map.rows + 2 * BORDER_ROWS;
export const drawnCols = (map: BoardMap) => map.cols + 2 * BORDER_COLS;
// Overscan the ground alone to cover the triangles left by the shear.
export const groundMargin = (map: BoardMap) =>
  BORDER_COLS + Math.ceil((Math.abs(SHEAR) * drawnRows(map)) / 2);

export function layerSizeCqi(map: BoardMap): { w: number; h: number } {
  return { w: drawnCols(map) * CELL_CQI, h: drawnRows(map) * CELL_CQI * PITCH };
}

export function project(map: BoardMap, x: number, y: number) {
  return cqiToPct(
    map,
    (x + BORDER_COLS + SHEAR * (y - map.rows / 2)) * CELL_CQI,
    (y + BORDER_ROWS) * CELL_CQI * PITCH
  );
}

export const depth = (y: number) => Math.round((y + BORDER_ROWS) * 100);

export function cliffGeometry(map: BoardMap) {
  const { x, y, w, h } = dragonLair(map);
  const centre = project(map, x + w / 2, y + h / 2);
  // Leave clearance for titles and roads immediately north of the peak.
  const width = w * CELL_CQI * 0.88;
  const height = width * 1.5;
  // Raise the summit while keeping the foot inside its reserved footprint.
  const rise = cqiToPct(map, 0, (height - h * CELL_CQI * PITCH) * 0.36).y;
  return { x: centre.x, y: centre.y - rise, width, height, zIndex: depth(y + h - 0.5) };
}

/** A cqi offset as a percentage of the map layer, per axis. */
export function cqiToPct(map: BoardMap, dx: number, dy: number): { x: number; y: number } {
  const { w, h } = layerSizeCqi(map);
  return { x: (dx / w) * 100, y: (dy / h) * 100 };
}

/** Top-left of a slot's tile box, in % of the map layer -- same convention as the classic map.json. */
export function slotPosition(
  map: BoardMap,
  slot: number
): { x: number; y: number; textPos: string | null } {
  const { x, y } = map.slots[slot];
  const center = project(map, x + 0.5, y + 0.5);
  const half = cqiToPct(map, TILE_CQI / 2, TILE_CQI / 2);
  return { x: center.x - half.x, y: center.y - half.y, textPos: null };
}

/** The scenery cell nearest the middle of the map -- the lair on maps saved before the 2x3 lair block existed. */
function nearestEmptyToCentre(map: BoardMap): { x: number; y: number } {
  let best = { x: 0, y: 0 };
  let bestDist = Infinity;
  map.cells.forEach((mask, i) => {
    if (mask) return;
    const x = i % map.cols;
    const y = Math.floor(i / map.cols);
    const d = Math.hypot(x + 0.5 - map.cols / 2, y + 0.5 - map.rows / 2);
    if (d < bestDist) {
      bestDist = d;
      best = { x, y };
    }
  });
  return best;
}

/** Where the dragon's cliff stands, in cells: the reserved block, or one empty cell on an older map whose roads cross it. */
export function dragonLair(map: BoardMap): { x: number; y: number; w: number; h: number } {
  const block = lairBlock(map.cols, map.rows);
  const clear = map.cells.every((mask, i) => {
    const x = i % map.cols;
    const y = Math.floor(i / map.cols);
    return !mask || x < block.x || x >= block.x + block.w || y < block.y || y >= block.y + block.h;
  });
  if (clear) return block;
  const cell = nearestEmptyToCentre(map);
  return { ...cell, w: 1, h: 1 };
}
