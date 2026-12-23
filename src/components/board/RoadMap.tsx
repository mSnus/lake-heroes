import React from 'react';
import type { BoardMap } from '../../game/mapgen/generateMap';
import { piecesFor } from '../../game/mapgen/roads';
import { dragonLair, drawnCols, MAP_MARGIN_COLS } from './mapGeometry';

const SCENERY_DIR = 'assets/scenery';

/** The year's rounds in order, as on the season dial; each names a sprite sheet. */
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
/** A season's sheet: these squares side by side. */
const SPRITES = ['grass', 'water', 'bushes', 'trees', 'rocks'];

/** One square cut from the season's sheet; summer lies beneath until that sheet has loaded. */
const scenerySprite = (name: string, season: string): React.CSSProperties => ({
  backgroundImage: [season, 'summer'].map((s) => `url(${SCENERY_DIR}/${s}.png)`).join(', '),
  backgroundSize: `${SPRITES.length * 100}% 100%`,
  backgroundPosition: `${(SPRITES.indexOf(name) / (SPRITES.length - 1)) * 100}% 0`,
});

// Scenery for empty cells, with its share; road cells and the cliff sit on plain grass.
const SCENERY: [string, number][] = [
  ['grass', 0.45],
  ['bushes', 0.2],
  ['trees', 0.2],
  ['rocks', 0.1],
  ['water', 0.05],
];
// Road images are 380px with the cell in their middle 270px; the ends overlap the neighbours.
const ROAD_SCALE = 380 / 270;
// The cliff art covers exactly 2x3 cells.
const CLIFF_RATIO = 3 / 2;

/** Stable per-cell pseudo-random in [0,1), varied by the map itself so boards differ. */
const cellRandom = (i: number, salt: number) => {
  const r = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return r - Math.floor(r);
};

function scenery(roll: number): string {
  let acc = 0;
  for (const [name, share] of SCENERY) {
    acc += share;
    if (roll < acc) return name;
  }

  return SCENERY[0][0];
}

/** A generated board: scenery on every cell in the season's colours, the dragon's cliff (the dragon on it once the
 * player on turn can fight it), and road images drawn over them. */
export const RoadMap: React.FC<{ map: BoardMap; yearTurn: number; dragonAwake: boolean }> = ({
  map,
  yearTurn,
  dragonAwake,
}) => {
  const season = SEASONS[(yearTurn - 1) % SEASONS.length];
  const lair = dragonLair(map);
  const salt = map.cells.reduce((sum, m, i) => sum + m * (i + 1), 0) % 997;
  const cellW = 100 / drawnCols(map);
  const left = (x: number) => `${(x + MAP_MARGIN_COLS) * cellW}%`;
  const cellH = 100 / map.rows;
  const inLair = (x: number, y: number) => x >= lair.x && x < lair.x + lair.w && y >= lair.y && y < lair.y + lair.h;
  // As wide as the lair: a one-cell lair (older maps) shrinks the cliff to one column.
  const cliffW = lair.w;
  const cliffH = cliffW * CLIFF_RATIO;

  return (
    <div className="map-squares" aria-hidden>
      {Array.from({ length: drawnCols(map) * map.rows }, (_, k) => {
        const x = (k % drawnCols(map)) - MAP_MARGIN_COLS;
        const y = Math.floor(k / drawnCols(map));
        const inside = x >= 0 && x < map.cols;
        // Map cells keep their own index (their old scenery); margin cells take indexes past the map's.
        const i = inside ? y * map.cols + x : map.cells.length + k;
        const name = (inside && map.cells[i]) || inLair(x, y) ? 'grass' : scenery(cellRandom(i, salt));
        return (
          <div
            key={`s${k}`}
            className="map-square"
            style={{
              left: left(x),
              top: `${y * cellH}%`,
              // 1px of overlap hides sub-pixel seams between neighbouring squares.
              width: `calc(${cellW}% + 1px)`,
              height: `calc(${cellH}% + 1px)`,
              ...scenerySprite(name, season),
            }}
          />
        );
      })}

      <img
        className="map-cliff"
        src={`${SCENERY_DIR}/${dragonAwake ? 'cliff_dragon' : 'cliff'}.png`}
        alt=""
        draggable={false}
        style={{
          left: left(lair.x),
          top: `${(lair.y + lair.h / 2 - cliffH / 2) * cellH}%`,
          width: `${cliffW * cellW}%`,
          height: `${cliffH * cellH}%`,
        }}
      />

      {map.cells.map((mask, i) => {
        const pieces = mask ? piecesFor(mask) : [];
        if (!pieces.length) return null;
        const piece = pieces[Math.floor(cellRandom(i, salt + 1) * pieces.length)];
        const x = i % map.cols;
        const y = Math.floor(i / map.cols);
        return (
          <img
            key={`r${i}`}
            className="map-road"
            src={`assets/roads/${piece.image}.png`}
            alt=""
            draggable={false}
            style={{
              left: left(x + 0.5 - ROAD_SCALE / 2),
              top: `${(y + 0.5 - ROAD_SCALE / 2) * cellH}%`,
              width: `${ROAD_SCALE * cellW}%`,
              height: `${ROAD_SCALE * cellH}%`,
              transform: `rotate(${piece.quarterTurns * 90}deg)${piece.mirror ? ' scaleX(-1)' : ''}`,
            }}
          />
        );
      })}
    </div>
  );
};

export default RoadMap;
