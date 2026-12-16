import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { say } from '../utils/say';
import { showDragonChallengeScreen, clearScreen } from '../utils/screenStore';
import { showBattleScreen } from '../game/battleGrid/battleResolution';
import { t } from '../i18n';
import { playerSpanHtml } from '../utils/html';

// Army power (see Player.armyPower) at which a player is even OFFERED the
// challenge. The Dragon's true strength on the same scale is far higher
// than any army can reach. Set so a big Knight's army (see
// MILITIA_CAP_BY_FAME/RIDER_CAP_BY_FAME) can get the offer.
export const DRAGON_UNITS_THRESHOLD = 120;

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
  onDecline: () => void,
  declineLabel?: string
) {
  const p = board.activePlayer;
  showDragonChallengeScreen(
    t('fightDragon.willDareChallenge', {
      playerSpan: playerSpanHtml(p.name, p.color),
    }),
    () => fightDragon(board, updateGameState),
    onDecline,
    declineLabel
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
      t('fightDragon.needsAtLeast', { playerName: player.name, threshold: DRAGON_UNITS_THRESHOLD }),
      'warning'
    );
    return;
  }

  offerDragonChallenge(board, updateGameState, () => clearScreen(), t('fightDragon.notNow'));
}
