import React from 'react';
import type { BoardMap } from '../../game/mapgen/generateMap';
import { piecesFor } from '../../game/mapgen/roads';
import {
  cliffGeometry,
  drawnRows,
  groundMargin,
  CELL_CQI,
  SHEAR,
  PITCH,
  BORDER_ROWS,
} from './mapGeometry';
import { Ground, Bridges, Scenery } from './LandscapeArt';
import { landscape, cellRandom } from './landscape';

const SCENERY_DIR = 'assets/scenery';
/** The year's rounds in order, as on the season dial. */
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
// Road images are 380px with the cell in their middle 270px; the ends overlap the neighbours.
const ROAD_SCALE = 380 / 270;

/** A generated board: painted terrain with a river, the dragon's cliff (the dragon on it once the player on turn
 * can fight it), road images and bridges over them. */
const seasonOf = (yearTurn: number) => SEASONS[(yearTurn - 1) % SEASONS.length];

/** onArtTurn reports the year turn whose art is shown: it trails yearTurn until the new ground is painted. */
const RoadMapView: React.FC<{
  map: BoardMap;
  yearTurn: number;
  dragonAwake: boolean;
  onArtTurn?: (yearTurn: number) => void;
}> = ({ map, yearTurn, dragonAwake, onArtTurn }) => {
  const [artTurn, setArtTurn] = React.useState(yearTurn);
  const season = seasonOf(artTurn);
  const next = artTurn !== yearTurn && seasonOf(yearTurn) !== season ? seasonOf(yearTurn) : undefined;
  React.useEffect(() => {
    if (!next) setArtTurn(yearTurn);
  }, [next, yearTurn]);
  // Before paint, so the tiles switch in the same frame as the ground.
  React.useLayoutEffect(() => onArtTurn?.(artTurn), [artTurn, onArtTurn]);
  const cliff = cliffGeometry(map);
  const terrain = React.useMemo(() => landscape(map), [map]);
  const { salt } = terrain;
  const margin = groundMargin(map);
  const width = map.cols + 2 * margin;
  const height = drawnRows(map);
  const props = { terrain, width, height, margin, season };
  const cellW = 100 / width;
  const cellH = 100 / height;

  return (
    <div className="map-landscape" data-season={season} aria-hidden>
      <div
        className="map-squares"
        style={{
          width: width * CELL_CQI + 'cqi',
          height: height * CELL_CQI + 'cqi',
          transform: `translate(-50%, -50%) matrix(1,0,${SHEAR},${PITCH},0,0)`,
        }}
      >
        <Ground {...props} next={next} onNextReady={() => setArtTurn(yearTurn)} />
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
                left: (x + margin + 0.5 - ROAD_SCALE / 2) * cellW + '%',
                top: `${(y + BORDER_ROWS + 0.5 - ROAD_SCALE / 2) * cellH}%`,
                width: `${ROAD_SCALE * cellW}%`,
                height: `${ROAD_SCALE * cellH}%`,
                transform: `rotate(${piece.quarterTurns * 90}deg)${piece.mirror ? ' scaleX(-1)' : ''}`,
              }}
            />
          );
        })}
        <Bridges {...props} />
      </div>
      <Scenery terrain={terrain} map={map} />
      <img
        className="map-cliff"
        src={`${SCENERY_DIR}/${dragonAwake ? 'cliff_dragon' : 'cliff'}.png`}
        alt=""
        draggable={false}
        style={{
          left: cliff.x + '%',
          top: cliff.y + '%',
          width: cliff.width + 'cqi',
          height: cliff.height + 'cqi',
          zIndex: cliff.zIndex,
        }}
      />
    </div>
  );
};

export const RoadMap = React.memo(RoadMapView);
export default RoadMap;
