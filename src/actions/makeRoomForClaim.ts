import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { Tile } from '../game/Tile';
import { atTileLimit } from '../game/tileLimit';
import { pickTileToDiscard, tileImportance } from '../ai/decisions';
import { announce } from '../utils/announce';
import { sellTile } from './sellTile';

/** A bot at the tile limit sells its least important tile just before it takes `tile`. */
export function makeRoomForClaim(board: GameState, player: Player, tile: Tile): void {
  if (!player.isComputer || !atTileLimit(board, player)) return;

  const owned = board.tiles.filter((t): t is Tile => !!t && t.owner === player.id);
  const pool = [...owned, tile];
  const discard =
    pickTileToDiscard(board, player, tile) ??
    owned.sort((a, b) => tileImportance(board, player, a, pool) - tileImportance(board, player, b, pool))[0];
  if (!discard) return;

  announce(player, 'botController.discardTile', { saleName: discard.name, tileName: tile.name });
  sellTile(board, player, discard);
  const g = globalThis as { __tileSwaps?: number };
  g.__tileSwaps = (g.__tileSwaps ?? 0) + 1;
}
