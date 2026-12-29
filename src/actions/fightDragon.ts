import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { say } from '../utils/say';
import { showDragonChallengeScreen, clearScreen } from '../utils/screenStore';
import { showBattleScreen } from '../game/battleGrid/battleResolution';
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

  const player = board.activePlayer;

  showBattleScreen(
    { mode: 'dragon', attacker: player, gameState: board, updateGameState },
    { screenType: 'dragon-battle' }
  );
}

export function offerDragonChallenge(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onDecline: () => void
) {
  const p = board.activePlayer;
  showDragonChallengeScreen(
    t('fightDragon.willDareChallenge', {
      playerSpan: playerSpanHtml(p.name, p.color),
    }),
    () => fightDragon(board, updateGameState),
    onDecline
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

  offerDragonChallenge(board, updateGameState, () => clearScreen());
}
