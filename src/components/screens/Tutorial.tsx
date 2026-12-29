import { useCallback, useEffect, useRef, useState } from 'react';
import { GameState } from '../../game/GameState';
import { currentYearTurn } from '../../game/yearCore';
import { KNIGHT_FAME } from '../../game/constants';
import { createTutorial, Lesson, practiceMap, skirmish } from '../../game/tutorial';
import { getPlayerImageSrc } from '../../game/PlayerOptions';
import { useT } from '../../i18n';
import { playCue } from '../../utils/gameAudio';
import { useSettings } from '../../utils/settingsStore';
import { MapHero, useHeroMotion } from '../board/MapHero';
import { OwnershipFlag } from '../board/OwnershipFlag';
import { RoadMap } from '../board/RoadMap';
import { layerSizeCqi, project } from '../board/mapGeometry';
import { paintedTile } from '../board/paintedTiles';
import { DecoratedButton } from '../ui/DecoratedButton';
import { BattlefieldGrid } from './BattlefieldGrid';
import GameModal from './GameModal';
import '../../styles/Tutorial.css';

function anchor(slot: number) {
  const { x, y } = practiceMap.slots[slot];
  const center = project(practiceMap, x + 0.5, y + 0.5);
  return { left: center.x + '%', top: center.y + '%' };
}

function PracticeBoard({ board, lesson }: { board: GameState; lesson: Lesson }) {
  const animate = useHeroMotion(useSettings().heroMotion);
  const { w, h } = layerSizeCqi(practiceMap);
  const yearTurn = currentYearTurn(board);
  const [season, setSeason] = useState(yearTurn);
  return (
    <div className="practice-world" style={{ width: w + 'cqi', height: h + 'cqi' }}>
      <RoadMap
        map={practiceMap}
        yearTurn={yearTurn}
        onArtTurn={setSeason}
        dragonAwake={lesson.chapter === 5}
      />
      {board.tiles.map(
        (tile, i) =>
          tile.id !== 'road' && (
            <div
              key={i}
              style={anchor(i)}
              className="practice-place"
              data-castle={i === 0 || undefined}
              data-target={lesson.target === i || undefined}
            >
              <div className="practice-art" style={paintedTile(tile.spriteImage!, season)} />
              {tile.owner && <OwnershipFlag color={board.players[0].color} />}
              {tile.garrisonMilitia > 0 && <span className="practice-guard">🛡️</span>}
            </div>
          )
      )}
      {Array.from({ length: lesson.remaining ?? 0 }, (_, i) => (
        <span
          className="practice-step"
          key={i}
          style={anchor((board.activePlayer.position + i + 1) % board.tiles.length)}
        >
          {(lesson.dice ?? 0) - (lesson.remaining ?? 0) + i + 1}
        </span>
      ))}
      <div className="layer-players">
        {board.players.map((p) => {
          const pos = anchor(p.position);
          return (
            <div key={p.id} className="player-wrapper map-hero-anchor" style={pos}>
              <MapHero
                {...pos}
                slot={p.position}
                links={board.links}
                knight={p.isKnight}
                color={p.image}
                current={board.activePlayer === p && !board.gameOver}
                grouped={false}
                animate={animate}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Tutorial({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [{ board, script, fight, cost, harvest }] = useState(() =>
    createTutorial(t('tutorial.you'), t('newGameModal.characterSuffixFarmer'))
  );
  const [index, setIndex] = useState(0);
  const cursor = useRef(0);
  const lesson = script[index];
  const hero = board.players[0];
  const params = {
    dice: lesson.dice ?? 0,
    fame: KNIGHT_FAME,
    ...cost,
    crop: board.harvest ? harvest() : 0,
  };

  // Each command can run only once, even on a double tap. Never leave a bot
  // turn or a pending battle animation running when the player exits.
  const advance = useCallback(() => {
    if (cursor.current !== index) return;
    if (index === script.length - 1) return onClose();
    const next = script[++cursor.current];
    next.enter?.();
    if (next.cue) playCue(next.cue);
    setIndex(cursor.current);
  }, [index, onClose, script]);
  useEffect(() => {
    if (!lesson.delay) return;
    const timer = window.setTimeout(advance, lesson.delay);
    return () => window.clearTimeout(timer);
  }, [advance, lesson.delay]);

  return (
    <GameModal className="practice" backgroundImage="assets/screens/dragon.jpg" noBorder>
      <header className="practice-head">
        <strong>{t('tutorial.title')}</strong>
        <span className="practice-progress" aria-label={lesson.chapter + ' / 5'}>
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              data-lit={n <= lesson.chapter || undefined}
              aria-current={n === lesson.chapter ? 'step' : undefined}
            >
              {n}
            </span>
          ))}
        </span>
        <button type="button" aria-label={t('tutorial.exit')} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="practice-players">
        {board.players.map((p) => (
          <div
            key={p.id}
            data-active={
              (board.gameOver ? board.winner === p.id : board.activePlayer === p) || undefined
            }
          >
            <img alt="" src={getPlayerImageSrc(p.image, p.isKnight)} />
            <span>{p.name}</span>
            {lesson.dice && p === board.activePlayer && (
              <b key={lesson.dice} className="practice-die" aria-hidden>
                {'⚀⚁⚂⚃⚄⚅'[lesson.dice - 1]}
              </b>
            )}
          </div>
        ))}
      </div>
      <div className="practice-view">
        <PracticeBoard board={board} lesson={lesson} />
        {board.gameOver && (
          <div className="practice-prize" aria-hidden>
            🌟 🌟 🌟
          </div>
        )}
        {lesson.phase && (
          <div className="practice-fight">
            <BattlefieldGrid
              battle={skirmish}
              attackerColor={hero.image}
              season="autumn"
              lastEvents={lesson.phase === 'idle' ? [] : fight.events}
              animPhase={lesson.phase}
            />
          </div>
        )}
      </div>
      <div className="practice-stats">
        <span>🧍{hero.militia}</span>
        {hero.riders > 0 && <span>🐎{hero.riders}</span>}
        <span>🏆{hero.fame}</span>
        <span>🟡{hero.gold}</span>
        <span>🌾{hero.food}</span>
        <span>⚔️{hero.arms}</span>
        <span>🌟{hero.stars}</span>
      </div>
      <section className="practice-hint" aria-live="polite">
        <h2>{t(board.gameOver ? 'tutorial.victory' : 'tutorial.part' + lesson.chapter)}</h2>
        <p>{t('tutorial.' + lesson.text, params)}</p>
      </section>
      <div className="practice-action">
        {lesson.action ? (
          <DecoratedButton key={lesson.action} onClick={advance}>
            {t('tutorial.' + lesson.action, params)}
          </DecoratedButton>
        ) : (
          <div
            className="practice-wait"
            data-rolling={board.turnPhase === 'rolling' || undefined}
            aria-hidden
          >
            {lesson.dice ? '⚀⚁⚂⚃⚄⚅'[lesson.dice - 1] : '⚔'}
          </div>
        )}
      </div>
    </GameModal>
  );
}
