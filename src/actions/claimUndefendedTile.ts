import { GameState } from '../game/GameState';
import { captureTile } from '../game/tileOwnership';
import { makeRoomForClaim } from './makeRoomForClaim';
import { changeFame } from '../utils/fame';
import { say, sayInTopic } from '../utils/say';
import { markReady } from '../game/turn';
import { showTileClaimScreen } from './showTileClaimScreen';
import { setGameMessage } from '../utils/gameMessage';
import { t } from '../i18n';
import { razeRivalTile } from './battles/resolveTileBattle';
import { clearScreen } from '../utils/screenStore';

/**
 * A rival's tile with an empty garrison (defence 0) needs no fight — the
 * active player just walks in and takes it. Skips the battle screen
 * entirely: ownership transfers straight to the attacker (free, no gold
 * cost — this is a takeover, not a purchase), upgrades kept, smouldering
 * until the new owner's next turn, and the "tile was claimed" screen follows.
 */
export function claimUndefendedTile(
  board: GameState | null,
  updateGameState: (board: GameState) => void
) {
  if (!board) return;

  const attacker = board.activePlayer;
  const tile = board.activeTile;
  if (!tile.isOwned() || tile.garrison > 0) return;

  const defender = board.players.find((p) => p.id === tile.owner);

  makeRoomForClaim(board, attacker, tile);
  captureTile(board, tile, attacker);

  changeFame(attacker, 1);
  if (defender) changeFame(defender, -1);

  setGameMessage(board, t('claimUndefendedTile.findsDefenceless', { attackerName: attacker.name, tileName: tile.name }));
  sayInTopic(
    t('topics.claimedFree'),
    t('claimUndefendedTile.claimsWithoutFight', { attackerName: attacker.name, tileName: tile.name }),
    'success',
    { actor: attacker.name, subject: tile.name }
  );

  markReady(board, updateGameState);
  updateGameState(board);

  showTileClaimScreen({ tile, player: attacker, gameState: board, updateGameState });
}

/** A human at the tile limit burns a defenceless rival tile down instead of taking it. */
export function razeUndefendedTile(board: GameState | null, updateGameState: (board: GameState) => void) {
  if (!board) return;

  const attacker = board.activePlayer;
  const tile = board.activeTile;
  if (!tile.isOwned() || tile.garrison > 0) return;

  const defender = board.players.find((p) => p.id === tile.owner);
  const message = razeRivalTile(board, attacker, defender, tile);
  attacker.hasResolvedTileEncounterThisTurn = true;
  say(message, 'success');
  clearScreen();
  markReady(board, updateGameState);
  updateGameState(board);
}
