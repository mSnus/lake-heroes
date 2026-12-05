import { Resource, harvestBuyPrice, harvestSellPrice } from './resources';

// Trading with another player always favours them: they sell dear and buy cheap.

/** Buying from another player: double the Harvest's buy price (food 20, arms 30). */
export const playerTradeBuyPrice = (r: Resource): number => harvestBuyPrice(r) * 2;

/** Selling to another player: half the Harvest's sell price, in whole gold (food 2, arms 5). */
export const playerTradeSellPrice = (r: Resource): number => Math.floor(harvestSellPrice(r) / 2);
