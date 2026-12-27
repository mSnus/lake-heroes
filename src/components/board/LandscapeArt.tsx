import React from 'react';
import { cellRandom, landscape } from './landscape';
import { MAP_MARGIN_COLS } from './mapGeometry';

type Terrain = ReturnType<typeof landscape>;
type Props = { terrain: Terrain; width: number; height: number; season: string };

// Paint once per season, independently of camera transforms, dice and player animation.
export function Ground({ terrain, width, height, season }: Props) {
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
  }, [terrain, width, height, season]);
  const winter = season === 'winter';
  const d = React.useMemo(
    () =>
      terrain.course
        .map(
          ({ x, y }, i) =>
            (i ? 'L' : 'M') + ((x + MAP_MARGIN_COLS) * 100).toFixed(2) + ' ' + y * 100
        )
        .join(' '),
    [terrain]
  );
  return (
    <>
      <div className="map-pasture" />
      <div className="map-snowfield" />
      <canvas ref={ref} width={144 * width} height={144 * height} />
      <svg viewBox={`0 0 ${100 * width} ${100 * height}`} fill="none" strokeLinejoin="round">
        {[
          [36, '#44301626'],
          [31, winter ? '#929cba' : '#7b723d'],
          [28, winter ? '#fafcff' : '#d7c587'],
          [23, '#316172'],
          [21, winter ? '#b4d7e5' : '#59c7be'],
          [15, winter ? '#90bdcf' : '#2f99a4'],
          [9, winter ? '#80afc6' : '#227a91'],
        ].map(([w, c]) => (
          <path key={w} d={d} stroke={String(c)} strokeWidth={w} />
        ))}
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
              cx={(x + MAP_MARGIN_COLS) * 100 + (i % 2 ? -1 : 1) * (11 + 4 * r)}
              cy={y * 100}
              rx={2.2 * r}
              ry={3.3 * r}
              fill={winter ? '#eeeaf4' : r > 0.83 ? '#9b966b' : '#676952'}
              stroke="#392c2444"
              strokeWidth=".7"
            />
          );
        })}
      </svg>
      {terrain.scenery.map(({ x, y, size, kind, mirror }, i) => (
        <span
          key={i}
          className={'map-grove grove-' + kind}
          style={{
            left: ((x + MAP_MARGIN_COLS - size / 2) * 100) / width + '%',
            top: ((y - size / 2) * 100) / height + '%',
            width: (size * 100) / width + '%',
            height: (size * 100) / height + '%',
            backgroundPosition: (kind % 2) * 100 + '% ' + (kind >> 1) * 100 + '%',
            transform: mirror ? 'scaleX(-1)' : undefined,
          }}
        />
      ))}
    </>
  );
}

export function Bridges({ terrain, width, height }: Props) {
  return (
    <svg viewBox={`0 0 ${100 * width} ${100 * height}`}>
      {terrain.bridges.map(({ x, y, angle }, i) => (
        <g
          key={i}
          transform={`translate(${(x + MAP_MARGIN_COLS) * 100} ${y * 100}) rotate(${angle}) scale(${angle ? 1.32 : 1} 1)`}
        >
          <rect x="-19" y="-9" width="38" height="21" rx="3" fill="#36222180" />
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
          {[-8, 8].map((v) => (
            <g key={v}>
              <rect x="-20" y={v - 2} width="40" height="3" fill="#975427" stroke="#552e18" />
              <path d={`M-20 ${v - 1.5}h40`} stroke="#ffe0a3" />
              {[-18, 0, 18].map((u) => (
                <circle key={u} cx={u} cy={v - 1} r="2" fill="#ffd196" stroke="#60331b" />
              ))}
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
