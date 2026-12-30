import type { CaravanPrize } from './caravanPrize';
import type { GameState } from './GameState';
import type { Battle, Continuation, PendingAction, TurnState } from './turn';
import type { SavedGameState } from './TileSet';
export interface LegacyScreen {
  type: string;

  caravanDefence?: number;
  caravanDefenceRiders?: number;
  caravanPrize?: CaravanPrize;
  // Battle-resume identifiers only — enough to reconstruct who's fighting
  // whom and over what, not the fight's in-progress state. A restored
  // battle always restarts fresh from turn 0.
  tileIndex?: number;
  defenderId?: number;
  battlefieldUnits?: number;
  ambushAttackerUnits?: number;
  ambushAttackerRiders?: number;
  hordeUnits?: number;
}

// One-way migration only. Old builds did not record pre-move paths for
// encounters. Where the roll is unknown we cannot invent a destination.
export function migrateTurn(
  board: GameState,
  raw: SavedGameState,
  screen?: LegacyScreen | null
): TurnState {
  const player = board.activePlayer;
  if (raw.gameOver) return { kind: 'finished' };
  if (
    raw.turnStarted === false &&
    !screen &&
    (raw.turns ?? 0) > 0 &&
    raw.turnPhase === 'before-move'
  )
    return { kind: 'handoff', fromHarvest: !!raw.harvest };
  if (raw.harvest) return { kind: 'harvest', stage: player.isComputer ? 'done' : 'announce' };
  if (raw.skippingTurn) return { kind: 'skip' };
  const ready: Continuation = { kind: 'ready' };
  const proceed: Continuation =
    raw.turnPhase === 'after-move' ? { kind: 'resolve' } : { kind: 'roll' };
  const pending = (action: PendingAction, then: Continuation = ready): TurnState => ({
    kind: 'pending',
    action,
    then,
  });
  const fight = (battle: Battle, then: Continuation = ready) =>
    pending({ kind: 'fight', battle }, then);
  if (screen) {
    switch (screen.type) {
      case 'sphynx':
      case 'treasure':
      case 'tavern':
        return pending({ kind: 'rollReward', source: screen.type });
      case 'kings-castle':
        return pending(
          { kind: 'recruit', market: 'castle' },
          proceed.kind === 'roll' ? proceed : ready
        );
      case 'stables-result':
        return pending(
          { kind: 'recruit', market: 'stables' },
          proceed.kind === 'roll' ? proceed : ready
        );
      case 'dragon':
        return pending(
          { kind: 'challenge', surprise: false },
          proceed.kind === 'roll' ? proceed : ready
        );
      case 'dragon-battle':
        return fight({ kind: 'dragon' });
      case 'tile-battle':
        return fight({ kind: 'tile' });
      case 'player-battle':
        if (screen.defenderId && board.players.some((p) => p.id === screen.defenderId))
          return fight({
            kind: 'duel',
            opponent: screen.defenderId,
            units: screen.battlefieldUnits ?? 0,
          });
        return ready;
      case 'rogue-attack':
        if (screen.tileIndex !== undefined && board.tiles[screen.tileIndex])
          return fight(
            { kind: 'raid', tile: screen.tileIndex, units: screen.hordeUnits ?? 1 },
            proceed
          );
        return proceed;
      case 'caravan':
      case 'caravan-battle': {
        if (!screen.caravanPrize) return proceed;
        const caravan = {
          kind: 'caravan' as const,
          guards: screen.caravanDefence ?? 1,
          riders: screen.caravanDefenceRiders ?? 0,
          prize: screen.caravanPrize,
        };
        return screen.type === 'caravan'
          ? pending({ kind: 'intercept', caravan }, proceed)
          : fight(caravan, proceed);
      }

      case 'ambush-battle':
      case 'ruins-battle':
      case 'zombie-ambush-battle': {
        const enemy =
          screen.type === 'ruins-battle'
            ? 'ruins'
            : screen.type === 'ambush-battle'
              ? 'brigands'
              : 'occupiers';
        return fight(
          {
            kind: 'ambush',
            enemy,
            units: screen.ambushAttackerUnits ?? 1,
            riders: screen.ambushAttackerRiders ?? 0,
          },
          enemy === 'brigands' ? proceed : ready
        );
      }

      case 'prison':
      case 'sphynx-result':
      case 'treasure-result':
      case 'tavern-result':
        return ready;
      case 'joker':
        return raw.turnPhase === 'after-move' ? ready : proceed;
      case 'promotion':
      case 'portal':
        return {
          kind: 'landing',
          plan: { roll: 1, path: [player.position], beforeMove: null, onLanding: null },
        };
    }
  }

  if (raw.turnPhase === 'moving') {
    const path = [...player.lastPath.slice(1), player.lastPathEnd];
    const index = path.indexOf(player.position);
    if (index >= 0 && path.every((i) => !!board.tiles[i]))
      return {
        kind: 'moving',
        next: index + 1,
        plan: { path, roll: path.length, beforeMove: null, onLanding: null },
      };
    return { kind: 'resolve' };
  }

  return proceed;
}
