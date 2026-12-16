import React, { useEffect, useState } from 'react';
import { GameState } from '../../game/GameState';
import { useT } from '../../i18n';
import { useScreen } from '../../utils/screenStore';
import { useModal } from '../../utils/diceStore';
import { useTileCardOpen } from '../../utils/tileCardStore';
import '../../styles/ThoughtBalloon.css';

const THOUGHT_BEFORE_ROLL_MS = 10000;
const THOUGHT_AFTER_ROLL_MS = 10000;
const THOUGHT_COUNT = 13;

/** A 💭-style cloud: a ring of outward arcs around an ellipse, in the balloon's 100×60 viewBox. */
const CLOUD_PATH = (() => {
  const bumps = 12;
  const at = (k: number) => {
    const a = (2 * Math.PI * k) / bumps - Math.PI / 2;
    return [50 + 44 * Math.cos(a), 30 + 24 * Math.sin(a)];
  };

  const [x0, y0] = at(0);
  let d = `M ${x0.toFixed(1)} ${y0.toFixed(1)}`;
  for (let k = 1; k <= bumps; k++) {
    const [px, py] = at(k - 1);
    const [x, y] = at(k % bumps);
    const r = Math.hypot(x - px, y - py) * 0.6;
    d += ` A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  return d + ' Z';
})();

/** A random thought for a human player who idles: 10s without rolling, or 10s after landing.
 * One at a time; it goes with the turn, or for the rest of the turn once dismissed.
 * The roll and the move, a battle or encounter screen, or the tile card clear it and hold the timer. */
export function useIdleThought(board: GameState): { text: string; dismiss: () => void } | null {
  const t = useT();
  const turnKey = `${board.round}-${board.activePlayerIndex}`;
  const { rolling } = useModal();
  const rolled = rolling || board.turnPhase !== 'before-move';
  const moving = rolling || board.turnPhase === 'rolling' || board.turnPhase === 'moving';
  const screen = useScreen();
  const tileCardOpen = useTileCardOpen();
  const screenOpen = screen !== null || tileCardOpen;
  const watching =
    board.gameStarted && !board.harvest && !board.activePlayer?.isComputer && !screenOpen && !moving;
  const [thought, setThought] = useState<{ turnKey: string; n: number } | null>(null);
  const [dismissedTurn, setDismissedTurn] = useState<string | null>(null);

  // Throwing the dice clears the balloon; the after-roll timer may bring a new one.
  useEffect(() => {
    if (rolled) setThought(null);
  }, [rolled]);

  useEffect(() => {
    if (!watching) {
      setThought(null);
      return;
    }

    if (dismissedTurn === turnKey) return;
    const id = setTimeout(
      () =>
        setThought((prev) => {
          let n = Math.floor(Math.random() * THOUGHT_COUNT);
          if (prev?.turnKey === turnKey && n === prev.n) n = (n + 1) % THOUGHT_COUNT;
          return { turnKey, n };
        }),
      rolled ? THOUGHT_AFTER_ROLL_MS : THOUGHT_BEFORE_ROLL_MS
    );
    return () => clearTimeout(id);
  }, [turnKey, rolled, watching, dismissedTurn]);

  if (!thought || thought.turnKey !== turnKey || !watching || dismissedTurn === turnKey) return null;
  return { text: t(`thoughts.t${thought.n + 1}`), dismiss: () => setDismissedTurn(turnKey) };
}

interface Props {
  text: string;
  onDismiss: () => void;
  /** Near the map's top edge: hang below the sprite instead of above. */
  below: boolean;
  /** Near the map's right edge: grow to the left. */
  toLeft: boolean;
}

export function ThoughtBalloon({ text, onDismiss, below, toLeft }: Props) {
  return (
    <div
      className={'thought' + (below ? ' thought--below' : '') + (toLeft ? ' thought--left' : '')}
      onClick={(e) => {
        e.stopPropagation();
        onDismiss();
      }}
    >
      <svg className="thought-cloud" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden>
        <path d={CLOUD_PATH} />
      </svg>
      <svg className="thought-tail" viewBox="0 0 24 24" aria-hidden>
        <circle cx="17" cy="6" r="5" />
        <circle cx="6" cy="18" r="3" />
      </svg>
      <span className="thought-text">{text}</span>
    </div>
  );
}
