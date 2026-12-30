import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { say } from '../utils/say';
import { shouldChallengeDragon } from '../ai/decisions';
import { announce } from '../utils/announce';
import { isHeadlessRun } from '../utils/headlessStore';
import { completeAction, waitFor } from '../game/turn';
import { showDragonChallengeScreen } from '../utils/screenStore';
import { prepareFight } from './fight';
import { DRAGON_UNITS_THRESHOLD, DRAGON_EXAMPLE_ARMY } from '../game/constants';
import { t } from '../i18n';
import { playerSpanHtml } from '../utils/html';

export { DRAGON_UNITS_THRESHOLD };

/** Whether this player's army is big enough to challenge the Dragon. */
export function canFightDragon(player: Player): boolean {
  return player.armyPower >= DRAGON_UNITS_THRESHOLD;
}

export function fightDragon(board: GameState | null, updateGameState: (board: GameState) => void) {
  if (!board) return;

  prepareFight(board, updateGameState, { kind: 'dragon' }, () => {})();
}

export function offerDragonChallenge(
  board: GameState,
  updateGameState: (board: GameState) => void,
  surprise = false,
  onContinue?: () => void
) {
  const p = board.activePlayer;
  const then = board.turn.kind === 'pending' ? board.turn.then : board.turn;
  if (then.kind !== 'roll' && then.kind !== 'ready' && then.kind !== 'moving') return;
  waitFor(board, updateGameState, { kind: 'challenge', surprise }, then);
  const decline = () => {
    if (board.turn.kind !== 'pending' || board.turn.action.kind !== 'challenge') return;
    completeAction(board, updateGameState);
    if (then.kind === 'moving') onContinue?.();
  };

  if (p.isComputer || isHeadlessRun()) {
    if (shouldChallengeDragon(p)) {
      announce(p, 'botController.fightTheDragon');
      fightDragon(board, updateGameState);
    } else decline();
    return;
  }

  showDragonChallengeScreen(
    t(surprise ? 'dragonEncounter.descends' : 'fightDragon.willDareChallenge', {
      playerSpan: playerSpanHtml(p.name, p.color),
    }),
    () => fightDragon(board, updateGameState),
    decline,
    surprise ? t('dragonEncounter.flee') : undefined
  );
}

// Triggered by clicking the dragon icon in the center of the board, once the
// player has already been offered (and possibly declined) the auto-prompt.
export function challengeDragonFromBoard(
  board: GameState | null,
  updateGameState: (board: GameState) => void
) {
  if (!board) return;
  const player = board.activePlayer;
  if (!canFightDragon(player)) {
    say(
      t('fightDragon.needsAtLeast', { playerName: player.name, ...DRAGON_EXAMPLE_ARMY }),
      'warning'
    );
    return;
  }

  if (board.turn.kind === 'roll' || board.turn.kind === 'ready')
    offerDragonChallenge(board, updateGameState);
}
