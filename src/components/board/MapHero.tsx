import React, { useLayoutEffect, useRef } from 'react';
import { useMediaQuery } from 'react-responsive';
import { playCue } from '../../utils/gameAudio';
import { MOVE_STEP_MS } from '../../game/constants';
import type { AppSettings } from '../../utils/settingsStore';

interface Props {
  links: number[][];
  slot: number;
  top: string;
  left: string;
  color: string;
  knight: boolean;
  current: boolean;
  grouped: boolean;
  animate: boolean;
}

export function useHeroMotion(mode: AppSettings['heroMotion']) {
  const reduced = useMediaQuery({ query: '(prefers-reduced-motion: reduce)' });
  return mode === 'system' ? !reduced : mode === 'on';
}

// Two rows per unit. The first cell is the resting pose, followed by seven strides.
function frame(index: number) {
  return `${((index % 4) * 100) / 3}% ${(Math.floor(index / 4) * 100) / 3}%`;
}

function travel(token: HTMLElement, art: HTMLElement, dx: number, dy: number, knight: boolean) {
  const start = performance.now();
  const rest = knight ? 8 : 0;
  let request: number;
  let pose = 0;
  token.dataset.moving = 'true';
  if (dx) art.style.setProperty('--facing', dx > 0 ? '-1' : '1');

  function stop() {
    cancelAnimationFrame(request);
    token.style.transform = '';
    art.style.backgroundPosition = '';
    delete token.dataset.moving;
  }

  // One clock keeps the feet, shadow and tap target together, including on slow frames.
  function tick() {
    const progress = (performance.now() - start) / MOVE_STEP_MS;
    if (progress >= 1) return stop();
    const remaining = 1 - progress;
    token.style.transform = `translate(${dx * remaining}px, ${dy * remaining}px)`;
    const next = 1 + Math.floor(progress * 7);
    if (pose !== next) {
      pose = next;
      art.style.backgroundPosition = frame(rest + pose);
    }

    request = requestAnimationFrame(tick);
  }

  tick();
  return stop;
}

export function MapHero({
  links,
  slot,
  top,
  left,
  color,
  knight,
  current,
  grouped,
  animate,
}: Props) {
  const body = useRef<HTMLDivElement>(null);
  const sprite = useRef<HTMLSpanElement>(null);
  const alternate = useRef(false);
  const previous = useRef({ slot, top, left });
  const stop = useRef<() => void>(undefined);

  // A fresh links array during a replay must not cancel an ongoing step.
  useLayoutEffect(() => () => stop.current?.(), [slot, knight, animate]);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { slot, top, left };
    if (slot === from.slot) return;
    // Allow reverse travel. Non-road transfers (portals, prison) stay instant.
    if (!links[from.slot]?.includes(slot) && !links[slot]?.includes(from.slot)) return;
    alternate.current = !alternate.current;
    playCue(knight ? (alternate.current ? 'hoovesA' : 'hoovesB') : alternate.current ? 'stepA' : 'stepB');
    if (!animate) return;
    // The anchors are percentages of the unzoomed player layer on either board.
    const layer = body.current!.closest<HTMLElement>('.layer-players')!;
    const dx = ((parseFloat(from.left) - parseFloat(left)) * layer.clientWidth) / 100;
    const dy = ((parseFloat(from.top) - parseFloat(top)) * layer.clientHeight) / 100;
    stop.current = travel(body.current!, sprite.current!, dx, dy, knight);
  }, [slot, top, left, links, knight, animate]);

  return (
    <div
      ref={body}
      className={'player-col map-hero' + (grouped ? ' map-hero-grouped' : '')}
      data-idle={animate && current ? (knight ? 'mounted' : 'foot') : undefined}
    >
      <span
        ref={sprite}
        role="img"
        aria-label={color}
        data-mounted={knight || undefined}
        className={'player-image' + (current ? ' current-player' : '')}
        style={{
          backgroundImage: `url(assets/scenery/hero-${color}.webp)`,
        }}
      />
    </div>
  );
}
