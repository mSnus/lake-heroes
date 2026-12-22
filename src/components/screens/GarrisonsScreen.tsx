import React, { useState } from 'react';
import { Player } from '../../game/Player';
import { GameState } from '../../game/GameState';
import { Tile } from '../../game/Tile';
import { ScreenBackground } from './ScreenBackground';
import { SpriteCircleIcon } from '../snippets/SpriteCircleIcon';
import { DecoratedButton } from '../ui/DecoratedButton';
import { DecoratedSlider } from '../ui/DecoratedSlider';
import { Army } from '../snippets/Army';
import { Tower } from '../snippets/Tower';
import { Militia } from '../snippets/Militia';
import { clearScreen } from '../../utils/screenStore';
import { canWithdrawFromGarrison, setTileGarrison } from '../../actions/garrisonTile';
import { remainingCapacity, garrisonSlotCapacity } from '../../game/army';
import { useT } from '../../i18n';
import '../../styles/TileCard.css';
import '../../styles/TileClaim.css';
import '../../styles/GameMenu.css';
import '../../styles/GarrisonsScreen.css';
import { Fade } from './Fade';

interface GarrisonsScreenProps {
  gameState: GameState;
  player: Player;
  updateGameState: (board: GameState) => void;
}

/** A tile's absolute militia ceiling -- independent of the shared army pool
 * (see GarrisonsScreen's own doc comment), same math as TileClaimScreen's
 * maxGarrison minus its extra pool-sized Math.min. */
function maxMilitiaFor(tile: Tile): number {
  return (
    tile.garrisonMilitia +
    remainingCapacity(tile.garrisonMilitia, tile.garrisonRiders, tile.garrisonSlots, 'militia', garrisonSlotCapacity())
  );
}


export const GarrisonsScreen: React.FC<GarrisonsScreenProps> = ({ gameState, player, updateGameState }) => {
  const t = useT();

  // Tile has no board-index field of its own -- `idx` (into gameState.tiles,
  // same as player.ownedTiles) is what identifies a row/state entry.
  const rows = player.ownedTiles
    .map((idx) => ({ idx, tile: gameState.tiles[idx] }))
    .filter((r): r is { idx: number; tile: Tile } => !!r.tile && !r.tile.isYielded);

  const [targets, setTargets] = useState<Record<number, number>>(() => {
    const initial: Record<number, number> = {};
    for (const { idx, tile } of rows) initial[idx] = tile.garrisonMilitia;
    return initial;
  });

  const totalPool = player.militia + rows.reduce((sum, { tile }) => sum + tile.garrisonMilitia, 0);
  const allocated = rows.reduce((sum, { idx, tile }) => sum + (targets[idx] ?? tile.garrisonMilitia), 0);
  const unassigned = totalPool - allocated;
  const armyCap = player.armyCapacity.militia;

  // After the roll only the tile underfoot can give units back -- say so rather than leave a slider stuck.
  const someLocked = rows.some(({ tile }) => tile.garrisonMilitia > 0 && !canWithdrawFromGarrison(gameState, tile));

  const setRowValue = (idx: number, value: number) =>
    setTargets((prev) => ({ ...prev, [idx]: value }));

  // Every militia, army and garrisons alike, shared out as evenly as the tiles allow: no tile
  // above its capacity, a locked one never below what it holds; odd units go to the smallest.
  const distribute = () => {
    const bounds = rows.map(({ idx, tile }) => ({
      idx,
      min: canWithdrawFromGarrison(gameState, tile) ? 0 : tile.garrisonMilitia,
      max: maxMilitiaFor(tile),
    }));
    const next: Record<number, number> = {};
    for (const b of bounds) next[b.idx] = b.min;
    let left = totalPool - bounds.reduce((sum, b) => sum + b.min, 0);
    while (left > 0) {
      const open = bounds.filter((b) => next[b.idx] < b.max);
      if (!open.length) break;
      const smallest = open.reduce((a, b) => (next[b.idx] < next[a.idx] ? b : a));
      next[smallest.idx]++;
      left--;
    }

    setTargets(next);
  };

  const handleApply = () => {
    // Decreases first, so the units they free are there for the increases to draw from;
    // repeated because a full army only takes units back once increases have made room.
    const change = (r: { idx: number; tile: Tile }) => (targets[r.idx] ?? r.tile.garrisonMilitia) - r.tile.garrisonMilitia;
    const ordered = [...rows].sort((a, b) => change(a) - change(b));
    for (let moved = true; moved; ) {
      moved = false;
      for (const { idx, tile } of ordered) {
        const target = targets[idx] ?? tile.garrisonMilitia;
        if (target === tile.garrisonMilitia) continue;
        const before = tile.garrisonMilitia;
        setTileGarrison(gameState, player, tile, target);
        if (tile.garrisonMilitia !== before) moved = true;
      }
    }

    updateGameState(gameState);
    clearScreen();
  };

  return (
    <ScreenBackground
      image="assets/screens/guards.jpg"
      style={{ paddingTop: '1rem', justifyContent: 'space-evenly' }}
    >
      <div className="text-title" style={{ marginBottom: '0' }}>
        {t('garrisonsScreen.title')}
      </div>

      {rows.length > 0 && (
        <button className="tile-card-button tile-card-small-button garrisons-distribute" onClick={distribute}>
          🔢 {t('garrisonsScreen.distribute')}
        </button>
      )}

      <div className="garrisons-army">
        <div className="garrisons-army-side">
          <Army /> {t('garrisonsScreen.inArmy')} <Militia amount={unassigned} color={player.image} knight={player.isKnight} />
        </div>
      </div>
      {someLocked && <div className="garrisons-locked-hint">{t('garrisonsScreen.lockedHint')}</div>}

      {rows.length === 0 ? (
        <div className="text-message">{t('garrisonsScreen.noTiles')}</div>
      ) : (
        <div className="garrisons-list">
          {rows.map(({ idx, tile }) => {
            const canWithdraw = canWithdrawFromGarrison(gameState, tile);
            const min = canWithdraw ? 0 : tile.garrisonMilitia;
            const max = Math.max(min, maxMilitiaFor(tile));
            const value = targets[idx] ?? tile.garrisonMilitia;
            const atMax = !canWithdraw && tile.garrisonMilitia >= max;
            // How far the thumb can actually be dragged -- the pool left
            // once every OTHER row's current pick is subtracted, else rows
            // could each max out independently and push "in the army"
            // negative. Excludes this row's own value so dragging it
            // doesn't shrink its own headroom.
            const liveMax = Math.max(min, Math.min(max, totalPool - (allocated - value)));
            // Units taken out must still fit in the army.
            const liveMin = Math.min(value, Math.max(min, value - Math.max(0, armyCap - unassigned)));

            return (
              <React.Fragment key={idx}>
                <div className="garrisons-row-name-icon">
                  {tile.spriteImage && (
                    <SpriteCircleIcon
                      src={tile.spriteImage}
                      size="3rem"
                      style={{ marginBottom: 0 }}
                    />
                  )}

                  <div className="garrisons-row-name">{tile.shortName}</div>
                </div>

                <div className="big-icon-hint towers-max">
                  <div className="garrison-towers">
                    <Tower amount={tile.level} />
                  </div>
                  <div style={{ color: 'wheat' }}>{t('garrisonsScreen.maxLabel', { max })}</div>
                </div>

                <div className="garrisons-row-info">
                  {atMax ? (
                    <div className="garrisons-row-atmax">
                      {t('garrisonsScreen.atMax', {
                        slots: tile.garrisonSlots,
                        units: tile.garrisonMilitia,
                      })}
                    </div>
                  ) : (
                    <DecoratedSlider
                      min={min}
                      max={max}
                      maxPosition={liveMax}
                      value={value}
                      onPreview={(v) => setRowValue(idx, Math.max(liveMin, v))}
                      onCommit={(v) => setRowValue(idx, Math.max(liveMin, v))}
                    />
                  )}
                </div>

                <div className="garrisons-row-value">
                  <div>
                    <Militia amount={value} color={player.image} knight={player.isKnight} />
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <div className="game-menu pay-or-fight-grid">
        <DecoratedButton onClick={() => clearScreen()}>
          {t('garrisonsScreen.neverMind')}
        </DecoratedButton>
        <DecoratedButton onClick={handleApply}>{t('garrisonsScreen.setGuards')}</DecoratedButton>
      </div>

      <Fade />
    </ScreenBackground>
  );
};

export default GarrisonsScreen;
