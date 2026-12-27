import React from 'react';
import type { BoardMap } from '../../game/mapgen/generateMap';
import { piecesFor } from '../../game/mapgen/roads';
import { dragonLair, drawnCols, MAP_MARGIN_COLS } from './mapGeometry';
import { Ground, Bridges } from './LandscapeArt';
import { landscape, cellRandom } from './landscape';

const SCENERY_DIR = 'assets/scenery';
/** The year's rounds in order, as on the season dial. */
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
// Road images are 380px with the cell in their middle 270px; the ends overlap the neighbours.
const ROAD_SCALE = 380 / 270;
// The cliff art covers exactly 2x3 cells.
const CLIFF_RATIO = 3 / 2;

/** A generated board: painted terrain with a river, the dragon's cliff (the dragon on it once the player on turn
 * can fight it), road images and bridges over them. */
const RoadMapView: React.FC<{ map: BoardMap; yearTurn: number; dragonAwake: boolean }> = ({
  map,
  yearTurn,
  dragonAwake,
}) => {
  const season = SEASONS[(yearTurn - 1) % SEASONS.length];
  const lair = dragonLair(map);
  const terrain = React.useMemo(() => landscape(map), [map]);
  const { salt } = terrain;
  const props = { terrain, width: drawnCols(map), height: map.rows, season };
  const cellW = 100 / drawnCols(map);
  const left = (x: number) => `${(x + MAP_MARGIN_COLS) * cellW}%`;
  const cellH = 100 / map.rows;
  // As wide as the lair: a one-cell lair (older maps) shrinks the cliff to one column.
  const cliffW = lair.w;
  const cliffH = cliffW * CLIFF_RATIO;

  return (
    <div className="map-squares" data-season={season} aria-hidden>
      <Ground {...props} />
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
      <Bridges {...props} />
    </div>
  );
};

export const RoadMap = React.memo(RoadMapView);
export default RoadMap;
