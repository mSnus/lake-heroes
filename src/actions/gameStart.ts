import { GameState } from '../game/GameState';
import { say } from '../utils/say';
import { Player } from '../game/Player';
import { MONEY_START, UNITS_START } from '../components/board/common';
import { FOOD_START, ARMS_START } from '../game/constants';
import { gameEvent } from '../utils/events';
import { setGameMessage } from '../utils/gameMessage';
import { t } from '../i18n';
import { startTurnSummary } from '../game/turnSummary';

export function gameStart(
  gameState: GameState | null,
  updateGameState: (board: GameState) => void
): void {
  if (!gameState || gameState.gameStarted) return;

  console.log('Action: game start');

  gameState.players.forEach((player: Player) => {
    player.gold = MONEY_START;
    player.food = FOOD_START;
    player.arms = ARMS_START;
    player.units = UNITS_START;
  });

  gameState.turns = 0;
  gameState.gameStarted = true;
  setGameMessage(gameState, t('gameStart.message'));

  startTurnSummary(gameState);
  updateGameState(gameState);

  gameEvent('displayTile', {});
}
