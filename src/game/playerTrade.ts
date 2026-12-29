import { GameState } from './GameState';
import { Resource, harvestBuyPrice, harvestSellPrice } from './resources';

// Trading with another player always favours them: they sell dear and buy cheap.

/** Buying from another player: double the Harvest's buy price (food 20, arms 30). */
export const playerTradeBuyPrice = (board: GameState, r: Resource): number => harvestBuyPrice(board, r) * 2;

/** Selling to another player: half the Harvest's sell price, in whole gold (food 2, arms 5). */
export const playerTradeSellPrice = (board: GameState, r: Resource): number =>
  Math.floor(harvestSellPrice(board, r) / 2);
