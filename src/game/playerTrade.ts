import { GameState } from './GameState';
import { Resource, harvestBuyPrice, harvestSellPrice } from './resources';

/** Buying from another player: half the Harvest's buy price, in whole gold (food 5, arms 8). */
export const playerTradeBuyPrice = (r: Resource): number => Math.ceil(harvestBuyPrice(r) / 2);

/** Selling to another player: double the Harvest's sell price. */
export const playerTradeSellPrice = (r: Resource): number => harvestSellPrice(r) * 2;

// Which way each resource has gone with each player this turn: buying cheap and selling straight
// back dear to the same player would be an endless gold pump, so a turn allows one direction only.
const directions = new Map<string, 'buy' | 'sell'>();
const keyFor = (board: GameState, otherId: number, r: Resource) =>
  `${board.round}-${board.activePlayerIndex}:${otherId}:${r}`;

export function tradedDirection(
  board: GameState,
  otherId: number,
  r: Resource
): 'buy' | 'sell' | undefined {
  return directions.get(keyFor(board, otherId, r));
}

export function recordTradeDirection(
  board: GameState,
  otherId: number,
  r: Resource,
  dir: 'buy' | 'sell'
): void {
  directions.set(keyFor(board, otherId, r), dir);
}
