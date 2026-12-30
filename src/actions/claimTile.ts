import { GameState } from '../game/GameState';
import { prepareFight } from './fight';

export function claimTile(board: GameState | null, updateGameState: (board: GameState) => void) {
  if (!board || board.turn.kind !== 'ready') return;

  const attacker = board.activePlayer;
  const tile = board.activeTile;

  if (tile.isOwned()) return;
  if (!tile.isAffordable(attacker.gold, attacker.armyPower, attacker.fame, board.round)) return;
  if (attacker.hasClaimedThisTurn) return;

  attacker.hasClaimedThisTurn = true;

  prepareFight(board, updateGameState, { kind: 'tile' }, () => {})();
}
