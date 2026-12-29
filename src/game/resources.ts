import { GameState } from './GameState';
import { Player } from './Player';
import { eventInForce } from './yearCore';
import { UnitTier } from './army';
import {
  FOOD_BUY_PRICE,
  FOOD_SELL_PRICE,
  ARMS_BUY_PRICE,
  ARMS_SELL_PRICE,
  EXCHANGE_FOOD,
  EXCHANGE_ARMS,
  SCARCE_PRICE_MULT,
} from './constants';
import { getOverrides } from '../utils/overridesStore';

export type Resource = 'food' | 'arms';

/** A Great Famine makes food dear, a Border War arms. */
const scarcity = (board: GameState, r: Resource): number =>
  eventInForce(board, r === 'food' ? 'famine' : 'war') ? SCARCE_PRICE_MULT : 1;

/** Gold price per unit of a resource at the Harvest. */
export const harvestBuyPrice = (board: GameState, r: Resource): number =>
  (r === 'food' ? FOOD_BUY_PRICE : ARMS_BUY_PRICE) * scarcity(board, r);

export const harvestSellPrice = (board: GameState, r: Resource): number =>
  (r === 'food' ? FOOD_SELL_PRICE : ARMS_SELL_PRICE) * scarcity(board, r);

/** Traveling Traders (see actions/workersEncounter.tsx): bargains on one
 * resource at a time -- half its usual buy price, double its usual sell
 * price. The other resource trades at the ordinary Harvest rates. */
export function tradersBuyPrice(board: GameState, demand: Resource, r: Resource): number {
  return harvestBuyPrice(board, r) / (r === demand ? 2 : 1);
}

export function tradersSellPrice(board: GameState, demand: Resource, r: Resource): number {
  return harvestSellPrice(board, r) * (r === demand ? 2 : 1);
}

/** Traveling Traders' own exchange rate -- flat 1:1 both ways, instead of
 * the Harvest's 3:2, regardless of which resource is in demand. */
export const tradersExchangeBatch = (board: GameState, from: Resource): ExchangeBatch => batchAt(board, from, 1, 1);

/** What one unit (or one upgrade) costs. */
export interface Cost {
  gold: number;
  food: number;
  arms: number;
}

/** One unit of `tier` at the King's Castle -- `goldOverride` replaces only
 * the gold part (the Tavern's premium, see tavern.ts). `goldOnly` zeroes the
 * food/arms parts (the Workers encounter, which only ever asks for gold). */
export function unitCost(tier: UnitTier, goldOverride?: number, goldOnly?: boolean): Cost {
  const ov = getOverrides();
  const cost =
    tier === 'riders'
      ? { gold: goldOverride ?? ov.riderPrice, food: ov.riderFood, arms: ov.riderArms }
      : { gold: goldOverride ?? ov.militiaPrice, food: ov.militiaFood, arms: ov.militiaArms };
  return goldOnly ? { ...cost, food: 0, arms: 0 } : cost;
}

/** Turning one militia into a rider: the difference between the two
 * recipes, with an optional gold-part override (the Tavern's premium). */
export function upgradeCost(goldOverride?: number): Cost {
  const militia = unitCost('militia');
  const rider = unitCost('riders');
  return {
    gold: Math.max(0, goldOverride ?? rider.gold - militia.gold),
    food: Math.max(0, rider.food - militia.food),
    arms: Math.max(0, rider.arms - militia.arms),
  };
}

export function scaleCost(cost: Cost, n: number): Cost {
  return { gold: cost.gold * n, food: cost.food * n, arms: cost.arms * n };
}

// Stand-in for "unlimited" when every part of a cost is 0 (only via overrides).
const FREE_COST_MAX = 9999;

/** How many of `cost` the player can pay for with what they hold. */
export function maxAffordable(player: Pick<Player, 'gold' | 'food' | 'arms'>, cost: Cost): number {
  const by = (have: number, need: number) => (need > 0 ? Math.floor(have / need) : Infinity);
  const n = Math.min(by(player.gold, cost.gold), by(player.food, cost.food), by(player.arms, cost.arms));
  return Number.isFinite(n) ? Math.max(0, n) : FREE_COST_MAX;
}

export function canPay(player: Pick<Player, 'gold' | 'food' | 'arms'>, cost: Cost): boolean {
  return player.gold >= cost.gold && player.food >= cost.food && player.arms >= cost.arms;
}

export function pay(player: Player, cost: Cost): void {
  player.gold -= cost.gold;
  player.food -= cost.food;
  player.arms -= cost.arms;
}

export function refund(player: Player, cost: Cost): void {
  player.gold += cost.gold;
  player.food += cost.food;
  player.arms += cost.arms;
}

/** Food and arms valued in gold, at what the Harvest pays for them. */
export function resourcesGoldValue(player: Pick<Player, 'food' | 'arms'>): number {
  return (player.food ?? 0) * FOOD_SELL_PRICE + (player.arms ?? 0) * ARMS_SELL_PRICE;
}

/** A unit's full recipe valued in gold (food and arms at the Harvest's sell price). */
export function unitGoldValue(tier: UnitTier): number {
  const c = unitCost(tier);
  return c.gold + c.food * FOOD_SELL_PRICE + c.arms * ARMS_SELL_PRICE;
}

/** "20🟡 10🥙 10⚔️", leaving out the zero parts ("0🟡" when all are zero). */
export function formatCost(cost: Cost): string {
  const parts: string[] = [];
  if (cost.gold) parts.push(`${cost.gold}🟡`);
  if (cost.food) parts.push(`${cost.food}🥙`);
  if (cost.arms) parts.push(`${cost.arms}⚔️`);
  return parts.length ? parts.join(' ') : '0🟡';
}

/** Most units of `tier` the player can hire now: resources and army room. */
export function hireMax(
  player: Player,
  tier: UnitTier,
  goldOverride?: number,
  goldOnly?: boolean,
  /** Affordability only -- `player.armyRoom` still drives the fame cap.
   * Lets a sibling row's already-dialled-in amount be reserved out of the
   * wallet before this tier's own max is computed. */
  wallet: Pick<Player, 'gold' | 'food' | 'arms'> = player
): number {
  return Math.min(maxAffordable(wallet, unitCost(tier, goldOverride, goldOnly)), player.armyRoom(tier));
}

/** Buy (positive `amount`) or sell (negative) food or arms for gold at the
 * given prices -- clamped to what the player can pay or holds. */
export function tradeResource(
  player: Pick<Player, 'gold' | 'food' | 'arms'>,
  resource: Resource,
  amount: number,
  buyPrice: number,
  sellPrice: number
): number {
  if (amount > 0) {
    const bought = Math.min(amount, Math.floor(player.gold / buyPrice));
    player.gold -= bought * buyPrice;
    player[resource] += bought;
    return bought;
  }

  const sold = Math.min(-amount, player[resource]);
  player[resource] -= sold;
  player.gold += sold * sellPrice;
  return -sold;
}

/** How much of the exchanged resource one batch takes, and how much of the other it gives. */
export interface ExchangeBatch {
  give: number;
  get: number;
}

/** `food` food for `arms` arms, shifted by scarcity and reduced to the smallest whole batch. */
function batchAt(board: GameState, from: Resource, food: number, arms: number): ExchangeBatch {
  const f = food * scarcity(board, 'arms');
  const a = arms * scarcity(board, 'food');
  const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
  const d = gcd(f, a);
  return from === 'food' ? { give: f / d, get: a / d } : { give: a / d, get: f / d };
}

export const exchangeBatch = (board: GameState, from: Resource): ExchangeBatch =>
  batchAt(board, from, EXCHANGE_FOOD, EXCHANGE_ARMS);

export function maxExchangeBatches(
  player: Pick<Player, 'food' | 'arms'>,
  from: Resource,
  batch: ExchangeBatch
): number {
  return Math.floor(player[from] / batch.give);
}

/** Swap whole batches of `from` for the other resource at the Harvest's
 * ratio -- clamped to what the player holds. Returns batches done. */
export function exchangeResource(
  player: Pick<Player, 'food' | 'arms'>,
  from: Resource,
  batches: number,
  batch: ExchangeBatch
): number {
  const done = Math.max(0, Math.min(batches, maxExchangeBatches(player, from, batch)));
  player[from] -= done * batch.give;
  player[from === 'food' ? 'arms' : 'food'] += done * batch.get;
  return done;
}

/** Gold amounts the game pays or charges are always multiples of 5. */
export const roundGold = (gold: number): number => Math.round(gold / 5) * 5;
