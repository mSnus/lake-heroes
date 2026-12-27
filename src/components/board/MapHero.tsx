import React, { useLayoutEffect, useRef } from 'react';
import { MOVE_STEP_MS } from '../../game/constants';
import type { BoardMap } from '../../game/mapgen/generateMap';
import { layerSizeCqi } from './mapGeometry';

interface Props {
  map: BoardMap;
  links: number[][];
  slot: number;
  top: string;
  left: string;
  color: string;
  knight: boolean;
  current: boolean;
  grouped: boolean;
}

// Two rows per unit. Column zero of the first row is the resting pose.
function frame(index: number) {
  return `${((index % 4) * 100) / 3}% ${(Math.floor(index / 4) * 100) / 3}%`;
}

function stride(mounted: boolean): Keyframe[] {
  const poses = [1, 2, 3, 4, 5, 6, 7];
  return poses.map((pose, i) => ({
    offset: i / poses.length,
    backgroundPosition: frame((mounted ? 8 : 0) + pose),
    easing: 'steps(1, end)',
  }));
}

const walk = stride(false);
const gallop = stride(true);

/** The game already publishes each visited slot. Interpolate only the visual
 * token, so local movement and replay never need a second game-state clock. */
export function MapHero({ map, links, slot, top, left, color, knight, current, grouped }: Props) {
  const body = useRef<HTMLDivElement>(null);
  const sprite = useRef<HTMLSpanElement>(null);
  const previous = useRef({ slot, top, left });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { slot, top, left };
    if (slot === from.slot) return;

    const token = body.current!;
    const art = sprite.current!;
    const { w, h } = layerSizeCqi(map);
    const dx = ((parseFloat(from.left) - parseFloat(left)) * w) / 100;
    const dy = ((parseFloat(from.top) - parseFloat(top)) * h) / 100;
    // Allow reverse travel. Non-road transfers (portals, prison) stay instant.
    if (!links[from.slot]?.includes(slot) && !links[slot]?.includes(from.slot)) return;
    if (dx) art.style.scale = dx > 0 ? '-1 1' : '1 1';
    if (!token.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const travel = token.animate(
      [{ transform: `translate(${dx}cqi, ${dy}cqi)` }, { transform: 'translate(0, 0)' }],
      MOVE_STEP_MS
    );
    const gait = art.animate(knight ? gallop : walk, MOVE_STEP_MS);
    return () => {
      travel.cancel();
      gait.cancel();
    };
  }, [slot, top, left, map, links, knight]);

  return (
    <div ref={body} className={'player-col map-hero' + (grouped ? ' map-hero-grouped' : '')}>
      <span
        ref={sprite}
        role="img"
        aria-label={color}
        className={'player-image' + (current ? ' current-player' : '')}
        style={{
          backgroundImage: `url(assets/scenery/hero-${color}.webp)`,
          backgroundPosition: frame(knight ? 8 : 0),
        }}
      />
    </div>
  );
}
