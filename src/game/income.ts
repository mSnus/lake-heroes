import { GameState } from './GameState';
import { Player } from './Player';
import { Tile } from './Tile';
import { ownerIncomeMultiplier } from './groupEffects';
import { hasYearEffect, eventInForce, DOUBLE_INCOME_EFFECT, NO_INCOME_EFFECT } from './yearCore';
import { FAMINE_FOOD_SHARE, LOOT_PRICE_SHARE } from './constants';
import { roundGold } from './resources';

export interface TileIncome {
  gold: number;
  food: number;
  arms: number;
  units: number;
}

/** What a Great Famine leaves of a tile's production. */
export const famineShare = (board: GameState, tile: Tile): number =>
  tile.bonusType === 'food' && eventInForce(board, 'famine') ? FAMINE_FOOD_SHARE : 1;

/**
 * A single owned tile's yearly income: its own bonus at its current level
 * -- gold, food, arms or units, by its bonusType. A yielded tile earns
 * nothing. `mult` is the syndicate multiplier already resolved by the
 * caller (board/player-aware for a real owner; 1 for an unowned tile's
 * preview). Shared by the
 * actual yearly payout (collectTileTurnIncome) and TileCard's preview, so
 * they can't drift apart. `level` defaults to the tile's current level, but
 * can be overridden to preview a not-yet-reached upgrade level (see
 * TileClaimScreen's level-2/3 preview rows).
 *
 * `board`, when given, folds in the shared calendar (see game/year.ts):
 * this year's lucky groups double the tile's own bonus, and a live Joker
 * Unjust Taxes zeroes every kind of income outright, overriding everything
 * else including the double. Omitted entirely by the one caller with no
 * live game to check (HelpScreen's static demo tile card), which then
 * behaves exactly as if no year effect were ever in force.
 *
 * Plague is unrelated to this function -- it's an immediate, one-time hit
 * to owned tiles' garrisons (see actions/joker.ts), not an income effect.
 */
export function tileTurnIncome(
  tile: Tile,
  mult: number = 1,
  level: number = tile.level,
  board?: GameState,
  ignoreTaxes = false
): TileIncome {
  const result: TileIncome = { gold: 0, food: 0, arms: 0, units: 0 };
  if (tile.isYielded) return result;
  const groupBoost = board && hasYearEffect(board, DOUBLE_INCOME_EFFECT, tile.group) ? 2 : 1;
  const type = tile.bonusType ?? 'gold';
  const amount = (tile.bonuses[level] ?? 0) * mult * groupBoost * (board ? famineShare(board, tile) : 1);
  // A group effect's ×1.5 can leave a fraction; food, arms and units come whole.
  result[type] = type === 'gold' ? amount : Math.floor(amount);

  if (board && !ignoreTaxes && hasYearEffect(board, NO_INCOME_EFFECT)) {
    result.gold = 0;
    result.food = 0;
    result.arms = 0;
    result.units = 0;
  }

  return result;
}

/**
 * A player's total yearly income across every tile they own -- read-only,
 * used both by collectTileTurnIncome (the actual payout) and by the stats
 * panel's preview (CurrentPlayer.tsx, TurnAnnouncement.tsx), so they can't
 * drift apart. Derives ownership from tile.owner (authoritative) rather than
 * player.ownedTiles, which can be stale after a reload.
 *
 * `units` is capped to the player's remaining militia cap (income always
 * lands on militia -- see Player's `units` setter) so a full-or-nearly-full
 * army's preview matches what will actually be granted, rather
 * than promising units the militia cap will silently swallow.
 */
export function playerTurnIncome(board: GameState, player: Player): TileIncome {
  const raw = playerRawTurnIncome(board, player);
  return { ...raw, units: Math.min(raw.units, player.armyRoom('militia')) };
}

/**
 * What the player's tiles actually produce per year, BEFORE the army-
 * capacity clamp playerTurnIncome applies. Use this to judge how productive
 * an estate is (see ai/decisions.ts's garrison rules) -- the clamped figure
 * reads 0 for a full army, which would say "produces nothing" exactly when
 * the estate is at its most productive.
 */
export function playerRawTurnIncome(board: GameState, player: Player): TileIncome {
  const total: TileIncome = { gold: 0, food: 0, arms: 0, units: 0 };
  for (const tile of board.tiles) {
    if (!tile || tile.owner !== player.id || tile.smouldering) continue;
    const income = tileTurnIncome(tile, ownerIncomeMultiplier(board, player, tile), undefined, board);
    total.gold += income.gold;
    total.food += income.food;
    total.arms += income.arms;
    total.units += income.units;
  }

  // Rounded down to a clean 5 -- both the real yearly grant and every
  // preview reading this (CurrentPlayer.tsx, TurnAnnouncement.tsx, etc.)
  // share this function, so they stay in sync automatically.
  return { ...total, gold: Math.floor(total.gold / 5) * 5 };
}

/**
 * Grant a player their yearly income from every tile they own, applied
 * directly to their gold/units. Called once a year for every player, as the
 * Harvest round begins (see game/year.ts's endYear).
 */
export function collectTileTurnIncome(board: GameState, player: Player): TileIncome {
  const income = playerTurnIncome(board, player);
  player.gold += income.gold;
  player.food += income.food;
  player.arms += income.arms;
  player.units += income.units;
  addYearIncome(player, income);
  return income;
}

/** Adds to what this player has earned this calendar year (see Player.yearIncome). */
export function addYearIncome(player: Player, income: Partial<TileIncome>): void {
  const y = player.yearIncome ?? (player.yearIncome = { gold: 0, food: 0, arms: 0, units: 0 });
  y.gold += income.gold ?? 0;
  y.food += income.food ?? 0;
  y.arms += income.arms ?? 0;
  y.units += income.units ?? 0;
}

/** What looting `tile` pays at a die multiplier of `mult`: its turn income plus LOOT_PRICE_SHARE of its price in gold. */
export function lootPrize(tile: Tile, board: GameState, mult = 1): TileIncome {
  const base = tileTurnIncome(tile, 1, undefined, board);
  return {
    gold: roundGold((base.gold + tile.currentPrice.gold * LOOT_PRICE_SHARE) * mult),
    food: Math.round(base.food * mult),
    arms: Math.round(base.arms * mult),
    units: Math.round(base.units * mult),
  };
}
