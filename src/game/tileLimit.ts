import { GameState } from './GameState';
import { Player } from './Player';
import { MAX_OWNED_TILES } from './constants';

/** Every tile the player owns, yielded ones included -- what MAX_OWNED_TILES caps. */
export const ownedTileCount = (board: GameState, player: Player): number =>
  board.tiles.filter((t) => t?.owner === player.id).length;

export const atTileLimit = (board: GameState, player: Player): boolean =>
  ownedTileCount(board, player) >= MAX_OWNED_TILES;
