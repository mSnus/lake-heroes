import React from 'react';
import { cellRandom, landscape } from './landscape';
import type { BoardMap } from '../../game/mapgen/generateMap';
import { BORDER_ROWS, CELL_CQI, depth, project } from './mapGeometry';

type Terrain = ReturnType<typeof landscape>;
type Props = { terrain: Terrain; width: number; height: number; margin: number; season: string };

// Paint once per season, independently of camera transforms, dice and player animation.
export function Ground({ terrain, width, height, margin, season }: Props) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = new Image();
    image.onload = () => {
      const unit = 144;
      ctx.setTransform(unit, 0, 0, unit, 0, 0);
      // Mirror adjacent swatches so they share the exact same edge texels.
      const size = image.naturalHeight;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          ctx.save();
          ctx.translate(x + (x % 2), y + (y % 2));
          ctx.scale(x % 2 ? -1 : 1, y % 2 ? -1 : 1);
          ctx.drawImage(image, 5, 5, size - 10, size - 10, 0, 0, 1, 1);
          ctx.restore();
        }

      // Broad washes soften repeated grass texture across cells.
      for (let i = 0; i < width * height; i++) {
        const x = cellRandom(i, terrain.salt + 4) * width,
          y = cellRandom(i, terrain.salt + 5) * height;
        const wash = ctx.createRadialGradient(x, y, 0, x, y, 1.35);
        wash.addColorStop(0, i % 2 ? '#233e5329' : '#fff3af40');
        wash.addColorStop(1, 'transparent');
        ctx.fillStyle = wash;
        ctx.fillRect(x - 1.35, y - 1.35, 2.7, 2.7);
      }
    };

    image.src = 'assets/scenery/' + season + '.png';
    return () => {
      image.onload = null;
    };
  }, [terrain, width, height, margin, season]);
  const winter = season === 'winter';
  const d = React.useMemo(
    () =>
      terrain.course
        .map(
          ({ x, y }, i) =>
            (i ? 'L' : 'M') + ((x + margin) * 100).toFixed(2) + ' ' + (y + BORDER_ROWS) * 100
        )
        .join(' '),
    [terrain, margin]
  );
  return (
    <>
      <div className="map-pasture" />
      <div className="map-snowfield" />
      <canvas ref={ref} width={144 * width} height={144 * height} />
      <svg viewBox={`0 0 ${100 * width} ${100 * height}`} fill="none" strokeLinejoin="round">
        {[
          [43, '#44301610'],
          [36, '#44301626'],
          [31, winter ? '#929cba' : '#7b723d'],
          [28, winter ? '#fafcff' : '#d7c587'],
          [25, winter ? '#6d8399' : '#745434'],
          [23, '#316172'],
          [21, winter ? '#b4d7e5' : '#59c7be'],
          [15, winter ? '#90bdcf' : '#2f99a4'],
          [9, winter ? '#80afc6' : '#227a91'],
        ].map(([w, c]) => (
          <path key={w} d={d} stroke={String(c)} strokeWidth={w} />
        ))}
        <path d={d} transform="translate(-8 0)" stroke="#123046" opacity=".27" strokeWidth="6" />
        <path d={d} transform="translate(9 0)" stroke="#e0fff3" opacity=".55" strokeWidth="1.6" />
        <path
          d={d}
          className="map-current"
          stroke="#e2ffff"
          strokeWidth="1.25"
          strokeDasharray="9 16 2 7 4 22"
          opacity=".8"
        />
        {terrain.course.map(({ x, y }, i) => {
          const r = cellRandom(i, terrain.salt + 10);
          if (r < 0.66) return null;
          return (
            <ellipse
              key={i}
              cx={(x + margin) * 100 + (i % 2 ? -1 : 1) * (11 + 4 * r)}
              cy={(y + BORDER_ROWS) * 100}
              rx={2.2 * r}
              ry={3.3 * r}
              fill={winter ? '#eeeaf4' : r > 0.83 ? '#9b966b' : '#676952'}
              stroke="#392c2444"
              strokeWidth=".7"
            />
          );
        })}
      </svg>
    </>
  );
}

export function Scenery({ terrain, map }: { terrain: Terrain; map: BoardMap }) {
  return (
    <>
      {terrain.scenery.map(({ x, y, size, kind, mirror }, i) => {
        const pos = project(map, x, y);
        return (
          <span
            key={i}
            className={'map-grove grove-' + kind}
            style={{
              left: pos.x + '%',
              top: pos.y + '%',
              width: size * CELL_CQI + 'cqi',
              height: size * CELL_CQI + 'cqi',
              zIndex: depth(y),
            }}
          >
            <span
              className="grove-art"
              style={{
                backgroundPosition: (kind % 2) * 100 + '% ' + (kind >> 1) * 100 + '%',
                scale: mirror ? '-1 1' : undefined,
              }}
            />
          </span>
        );
      })}
    </>
  );
}

export function Bridges({ terrain, width, height, margin }: Props) {
  return (
    <svg viewBox={`0 0 ${100 * width} ${100 * height}`}>
      {terrain.bridges.map(({ x, y, angle }, i) => (
        <g
          key={i}
          transform={`translate(${(x + margin) * 100} ${(y + BORDER_ROWS) * 100}) rotate(${angle}) scale(${angle ? 1.32 : 1} 1)`}
        >
          <rect x="-18" y="-5" width="41" height="21" rx="3" fill="#191f3677" />
          <rect x="-20" y="-9" width="40" height="21" rx="1" fill="#482c1d" />
          {Array.from({ length: 11 }, (_, n) => (
            <rect
              key={n}
              x={n * 3.4 - 18.7}
              y="-8"
              width="3.5"
              height="16"
              stroke="#603b25"
              strokeWidth=".65"
              fill={['#c0844b', '#e2a565', '#ecb978'][n % 3]}
            />
          ))}
          <path d="M-19 10h38" stroke="#a26432" strokeWidth="1.6" />
          {[-8, 8].map((v) => (
            <g key={v}>
              <rect x="-20" y={v - 2} width="40" height="3" fill="#975427" stroke="#552e18" />
              <path d={`M-20 ${v - 1.5}h40`} stroke="#ffe0a3" />
              {[-18, 0, 18].map((u) => (
                <g key={u}>
                  <rect
                    x={u - 1.8}
                    y={v - 4}
                    width="3.6"
                    height="5.8"
                    fill="#7c421e"
                    stroke="#4e2c1b"
                  />
                  <circle cx={u} cy={v - 4} r="2.1" fill="#ffd196" stroke="#60331b" />
                </g>
              ))}
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
