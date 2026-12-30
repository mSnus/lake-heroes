import type { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { Battle, Continuation, UpdateBoard, waitFor } from '../game/turn';
import { showBattleScreen } from '../game/battleGrid/battleResolution';
import { t } from '../i18n';

// Pre-move encounters resume the committed route (or the roll, in a migrated save).
// Road encounters continue with any player on the same square.
export function afterEncounter(board: GameState): Continuation {
  const turn = board.turn.kind === 'pending' ? board.turn.then : board.turn;
  return turn.kind === 'moving' || turn.kind === 'roll' ? turn : { kind: 'resolve' };
}

export function prepareFight(
  board: GameState,
  update: UpdateBoard,
  battle: Battle,
  onClose: () => void
) {
  const resume =
    battle.kind === 'raid' ||
    battle.kind === 'caravan' ||
    (battle.kind === 'ambush' && battle.enemy === 'brigands');
  waitFor(
    board,
    update,
    { kind: 'fight', battle },
    resume ? afterEncounter(board) : { kind: 'ready' }
  );
  return () => presentFight(board, update, battle, onClose);
}

// One factory for new and resumed battles. No reroll of the enemy, the
// caravan's cargo, or an opponent selection when restoring a decision.
export function presentFight(
  board: GameState,
  update: UpdateBoard,
  battle: Battle,
  onClose: () => void
) {
  const base = { gameState: board, updateGameState: update, attacker: board.activePlayer };
  switch (battle.kind) {
    case 'dragon':
      return showBattleScreen({ ...base, mode: 'dragon' }, 'dragon-battle');
    case 'tile': {
      const tile = board.activeTile;
      return showBattleScreen(
        { ...base, tile, defender: board.players.find((p) => p.id === tile.owner) },
        'tile-battle'
      );
    }

    case 'duel': {
      const defender = board.players.find((p) => p.id === battle.opponent);
      if (!defender) throw new Error('Duel opponent missing');
      return showBattleScreen(
        { ...base, mode: 'player', defender, battlefieldUnits: battle.units, onClose },
        'player-battle'
      );
    }

    case 'raid': {
      const tile = board.tiles[battle.tile];
      const attacker = new Player({
        name: t('rogueAttack.horde'),
        color: '#8b5a2b',
        gold: 0,
        units: battle.units,
        position: -1,
        image: 'black',
        isComputer: true,
      });
      return showBattleScreen(
        { ...base, mode: 'rogue', attacker, defender: board.activePlayer, tile, onClose },
        'rogue-attack'
      );
    }

    case 'caravan':
      return showBattleScreen(
        {
          ...base,
          mode: 'caravan',
          caravanDefence: battle.guards,
          caravanDefenceRiders: battle.riders,
          caravanPrize: battle.prize,
          onClose,
        },
        'caravan-battle'
      );
    case 'ambush': {
      const ruins = battle.enemy === 'ruins',
        occupied = battle.enemy === 'occupiers';
      return showBattleScreen(
        {
          ...base,
          mode: 'ambush',
          ambushAttackerUnits: battle.units,
          ambushAttackerRiders: battle.riders,
          isZombieAmbush: ruins || occupied,
          isRuins: ruins,
          onClose,
        },
        ruins ? 'ruins-battle' : occupied ? 'zombie-ambush-battle' : 'ambush-battle'
      );
    }
  }
}
