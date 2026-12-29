import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { Tile } from '../game/Tile';
import { CHARACTERS, CharacterConfig, CharacterId } from './characters';
import { getOverrides } from '../utils/overridesStore';
import { canFightDragon, DRAGON_UNITS_THRESHOLD } from '../actions/fightDragon';
import { computeAnnualReward, kingsGraceEnded } from '../game/kingsGrace';
import { playerRawTurnIncome, lootPrize, TileIncome, tileTurnIncome } from '../game/income';
import { atTileLimit } from '../game/tileLimit';
import { UnitTier, remainingCapacity, garrisonSlotCapacity, garrisonCapacityForLevel, computeArmyPower } from '../game/army';
import type { Route } from '../game/boardPath';
import { syndicateMultiplier } from '../game/syndicate';
import {
  LOOT_WARRIOR_MIN_ARMY,
  LOOT_WIZARD_MIN_ARMY,
  BOT_GARRISON_TARGET_FRACTION,
  TURNS_PER_YEAR,
} from '../game/constants';
import { karmaWillingness } from '../utils/karma';
import { Resource, harvestBuyPrice, harvestSellPrice, resourcesGoldValue, tradeResource, unitGoldValue } from '../game/resources';
import { FOOD_SELL_PRICE, ARMS_SELL_PRICE, TOWER_POWER, KARMA_CURSED } from '../game/constants';
import { tileTowers } from '../game/battleGrid/battleSetup';
import { yieldRefund } from '../actions/yieldTile';

export function getCharacterConfig(player: Player): CharacterConfig | null {
  return player.character ? CHARACTERS[player.character] : null;
}

const SPECIAL_TILE_SCORE: Record<string, number> = {
  'king-castle': 20,
  'treasure-chest': 15,
  tavern: 10,
  stables: 5,
  sphynx: -5,
  prison: -100,
};

function destinationScore(player: Player, tile: Tile | undefined): number {
  if (!tile) return 0;
  if (!tile.isOwnable) return SPECIAL_TILE_SCORE[tile.id] ?? 0;
  if (tile.owner === player.id) return 10;
  if (tile.isOwned()) return -tile.fee / 10;
  const canTake =
    player.fame >= tile.requiredFame &&
    player.armyPower >= tile.getDefence(1);
  return canTake ? (tile.occupiedBy ? 45 : 30) : 5;
}

/** A bot's pick among the roads ahead, made before rolling: the best average landing. */
export function pickRoute(board: GameState, player: Player, routes: Route[]): Route {
  const scored = routes.map((r) => {
    const landings = r.path.reduce((sum, slot) => sum + destinationScore(player, board.tiles[slot]), 0) / r.path.length;
    return { r, score: landings + (r.path.includes(0) ? 15 : 0) + Math.random() * 5 };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].r;
}

function wouldFormSyndicate(board: GameState, tile: Tile): boolean {
  const groupTiles = board.tiles.filter((t) => t?.isOwnable && t.group === tile.group);
  const unowned = groupTiles.filter((t) => !t.isOwned());
  return unowned.length === 1 && unowned[0] === tile;
}

// "current income" = units gained per lap of the board (the King's grace
// reward), since that's the only recurring unit income most players have.
function closeToDragonGoalWithoutBuying(board: GameState, player: Player): boolean {
  const perLapUnits = kingsGraceEnded(board) ? 0 : computeAnnualReward(board, player).totalUnits;
  return player.armyPower + perLapUnits * 3 >= DRAGON_UNITS_THRESHOLD;
}

/** A tile's level-3 income in gold: food and arms at the Harvest's sell price, units at a militia's recipe. */
export function tileIncomeValue(tile: Tile): number {
  const i = tileTurnIncome(tile, 1, 3);
  return i.gold + i.food * FOOD_SELL_PRICE + i.arms * ARMS_SELL_PRICE + i.units * unitGoldValue('militia');
}

/** How a capped bot may weigh one tile against the rest (higher matters more):
 * - level-3 income on a 1..9 scale between the worst and best in `pool` (the bot's tiles plus the one it's eyeing);
 * - +5 if the bot owns another tile of its group, +7 if two or more;
 * - +10 if it's the bot's only producer of food or arms (or would be the first);
 * - +1 per level already upgraded on a tile the bot owns. */
export function tileImportance(board: GameState, player: Player, tile: Tile, pool: Tile[]): number {
  const value = tileIncomeValue(tile);
  const values = pool.map(tileIncomeValue);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const incomeScore = hi > lo ? 1 + (8 * (value - lo)) / (hi - lo) : 5;
  const upgrades = tile.owner === player.id ? tile.level - 1 : 0;

  const others = board.tiles.filter((t): t is Tile => !!t && t !== tile && t.owner === player.id && !t.isYielded);
  const sameGroup = others.filter((t) => t.group === tile.group).length;
  const syndicateScore = sameGroup >= 2 ? 7 : sameGroup === 1 ? 5 : 0;

  const unique =
    (tile.bonusType === 'food' || tile.bonusType === 'arms') && !others.some((t) => t.bonusType === tile.bonusType);
  return incomeScore + syndicateScore + (unique ? 10 : 0) + upgrades;
}

/** How much more a new tile must matter than the bot's least important one to be worth the swap. */
export const TILE_SWAP_MARGIN = 3;

/**
 * At the tile limit: the owned tile to give up for `candidate`, if the candidate matters more
 * than the least important one by TILE_SWAP_MARGIN -- else null (keep what it has).
 */
export function pickTileToDiscard(board: GameState, player: Player, candidate: Tile): Tile | null {
  const owned = board.tiles.filter((t): t is Tile => !!t && t.owner === player.id);
  if (owned.length === 0) return null;
  const pool = [...owned, candidate];
  const scored = owned
    .map((t) => ({ t, score: tileImportance(board, player, t, pool) }))
    .sort((a, b) => a.score - b.score);
  return tileImportance(board, player, candidate, pool) > scored[0].score + TILE_SWAP_MARGIN ? scored[0].t : null;
}

/** Should this bot claim the unowned tile it's standing on? */
export function shouldClaimTile(player: Player, tile: Tile, board: GameState): boolean {
  const cfg = getCharacterConfig(player);
  if (!cfg) return false;
  // At the tile limit, only a tile that matters more than its least important one is worth it.
  if (atTileLimit(board, player) && !pickTileToDiscard(board, player, tile)) return false;

  // Warrior/Wizard: if the dragon-challenge goal is only ~3 laps away on
  // current income alone, skip buying tiles that don't complete a syndicate
  // — no point diluting gold/units into real estate this close to the goal.
  if (
    cfg.skipBuyingNearDragonGoal &&
    !wouldFormSyndicate(board, tile) &&
    closeToDragonGoalWithoutBuying(board, player)
  ) {
    return false;
  }

  if (!tile.isAffordable(player.gold, player.armyPower, player.fame, board.round)) return false;

  if (cfg.claim.type === 'chance') {
    return Math.random() < cfg.claim.chance;
  }

  if (cfg.claim.type === 'afford-no-banzai') {
    // Plain affordability, but reject the banzai exception isAffordable()
    // would otherwise allow (i.e. require the real, non-banzai defence).
    return player.armyPower >= tile.getDefence(1);
  }

  // threshold type (explorer): never banzai — require the plain (non-banzai)
  // defence to be met, then apply the tighter army/gold fractions on top.
  const lvl1Defence = tile.getDefence(1);
  if (player.armyPower < lvl1Defence) return false;
  const armyOk = lvl1Defence <= cfg.claim.armyFraction * player.armyPower;
  const goldOk = true;
  return armyOk && goldOk;
}

/** Gold value of an income, with food and arms at the Harvest's sell price and units at a militia's recipe. */
const incomeValue = (x: Partial<TileIncome>): number =>
  (x.gold ?? 0) + resourcesGoldValue({ food: x.food ?? 0, arms: x.arms ?? 0 }) + (x.units ?? 0) * unitGoldValue('militia');

/**
 * Should this bot loot the unowned tile it's standing on? Only when the
 * expected haul (lootPrize at the die's 1x) is worth more than a year of its
 * own income and no less than what it already holds, both counted as gold
 * plus the lootable resource. Negative karma then makes it less likely.
 */
export function shouldLootTile(player: Player, tile: Tile, board: GameState): boolean {
  const cfg = getCharacterConfig(player);
  // A smouldering (just razed) tile has nothing left to take.
  if (!cfg || tile.isOnFire(board.round)) return false;
  if (cfg.id === 'warrior' && player.units <= LOOT_WARRIOR_MIN_ARMY) return false;
  if (cfg.id === 'wizard' && player.units <= LOOT_WIZARD_MIN_ARMY) return false;

  const prize = lootPrize(tile, board);
  const resource = (['food', 'arms', 'units'] as const).find((r) => prize[r] > 0);
  const pick = (x: TileIncome): Partial<TileIncome> => ({ gold: x.gold, ...(resource ? { [resource]: x[resource] } : {}) });

  const income = playerRawTurnIncome(board, player);
  const yearly = pick({
    gold: income.gold * TURNS_PER_YEAR,
    food: income.food * TURNS_PER_YEAR,
    arms: income.arms * TURNS_PER_YEAR,
    units: income.units * TURNS_PER_YEAR,
  });
  const held = pick({ gold: player.gold, food: player.food, arms: player.arms, units: player.militia });
  const worth = incomeValue(prize);
  if (worth <= incomeValue(yearly) || worth < incomeValue(held)) return false;

  return Math.random() < karmaWillingness(player);
}

/**
 * Scan all owned tiles and pick the single best eligible upgrade candidate,
 * or null. "Best" = highest absolute bonus increase, tie-broken by cheapest
 * gold cost.
 */
export function pickUpgradeCandidate(board: GameState, player: Player): Tile | null {
  const cfg = getCharacterConfig(player);
  if (!cfg) return null;

  let best: Tile | null = null;
  let bestBonusGain = -1;

  for (const idx of player.ownedTiles) {
    const tile = board.tiles[idx];
    // A yielded tile earns nothing while it's with the King, so pouring an
    // upgrade into it is pure waste -- and the human path refuses it too
    // (TileClaimScreen's canUpgradeToLevel).
    if (!tile || tile.owner !== player.id || tile.isYielded || tile.level >= 3) continue;

    const nextLevel = tile.level + 1;
    const price = tile.prices[nextLevel];
    if (!price) continue;

    if (price > cfg.upgrade.goldFraction * player.gold) continue;

    const bonusGain = tile.getBonus(nextLevel) - tile.getBonus(tile.level);
    const better =
      bonusGain > bestBonusGain ||
      (bonusGain === bestBonusGain &&
        best !== null &&
        price < best.prices[best.level + 1]);

    if (better || best === null) {
      best = tile;
      bestBonusGain = bonusGain;
    }
  }

  return best;
}

/**
 * Hero's Hour: check opponents weakest-first (fewest units first) and fight
 * the first one that clears the character's army-ratio threshold, or null
 * to greet if none do.
 */
export function pickHeroHourTarget(player: Player, opponents: Player[]): Player | null {
  const cfg = getCharacterConfig(player);
  if (!cfg) return null;

  const byWeakest = [...opponents].sort((a, b) => a.armyPower - b.armyPower);
  return (
    byWeakest.find((o) => player.armyPower >= cfg.fightThreshold.heroHour * o.armyPower) ?? null
  );
}

/** Caravan: attack iff the player's army is big enough relative to the caravan's guards. */
export function shouldAttackCaravan(player: Player, defendingUnits: number): boolean {
  const cfg = getCharacterConfig(player);
  if (!cfg) return false;
  return player.armyPower >= cfg.fightThreshold.caravan * defendingUnits;
}

/** Owned tiles ordered "cheapest to give up first" when forced to sell to
 * cover a toll shortfall -- tiles that aren't part of a completed syndicate
 * (so selling them doesn't break an active 2x bonus) come first, sorted by
 * ascending current bonus value within each group. Syndicate tiles are sold
 * only as a last resort. */
export function sortTilesBySacrifice(board: GameState, player: Player): Tile[] {
  const owned = player.ownedTiles
    .map((idx) => board.tiles[idx])
    .filter((t): t is Tile => !!t && t.owner === player.id);

  const isSyndicateTile = (t: Tile) => syndicateMultiplier(board, player, t.group) > 1;

  return [...owned].sort((a, b) => {
    const aSyn = isSyndicateTile(a) ? 1 : 0;
    const bSyn = isSyndicateTile(b) ? 1 : 0;
    if (aSyn !== bSyn) return aSyn - bSyn;
    return a.getBonus(a.level) - b.getBonus(b.level);
  });
}

/**
 * Sells just enough food and arms at the Harvest's rates to raise `owed` gold toward a toll:
 * first the resource the bot's tiles keep producing, then the other. Returns the gold raised.
 */
export function sellResourcesForToll(board: GameState, player: Player, owed: number): number {
  const income = playerRawTurnIncome(board, player);
  const order: Resource[] = income.arms > 0 && income.food <= 0 ? ['arms', 'food'] : ['food', 'arms'];
  const goldBefore = player.gold;
  for (const r of order) {
    const left = owed - (player.gold - goldBefore);
    if (left <= 0) break;
    const amount = Math.min(player[r], Math.ceil(left / harvestSellPrice(board, r)));
    if (amount > 0) tradeResource(player, r, -amount, harvestBuyPrice(board, r), harvestSellPrice(board, r));
  }

  return player.gold - goldBefore;
}

/** Tiles a bot yields to the King to cover `owed`, cheapest to give up first --
 * none when yielding all of them still wouldn't cover it (it sells instead). */
export function pickTilesToYield(board: GameState, player: Player, owed: number): Tile[] {
  const candidates = sortTilesBySacrifice(board, player).filter((t) => !t.isYielded);
  if (candidates.reduce((sum, t) => sum + yieldRefund(t), 0) < owed) return [];

  const picks: Tile[] = [];
  let raised = 0;
  for (const t of candidates) {
    if (raised >= owed) break;
    picks.push(t);
    raised += yieldRefund(t);
  }

  return picks;
}

/**
 * Whether a bot seeks revenge (a banzai attack) on a tile whose toll it has
 * already paid in full -- fighting is purely optional payback, not an
 * alternative to paying (see afterMoveLogic.ts), so this only asks "is it
 * worth the risk", never "can I afford not to pay". Both of the character's
 * revenge conditions must hold (see characters.ts): a big enough power edge
 * over the garrison, and a minimum absolute army size so a tiny force never
 * throws itself at a tiny garrison just because the ratio happens to work.
 */
export function shouldSeekRevenge(board: GameState, player: Player, tile: Tile): boolean {
  const cfg = getCharacterConfig(player);
  if (!cfg) return false;

  const { powerRatio, minPower } = cfg.revenge;
  if (player.armyPower <= minPower) return false;

  if (player.armyPower < powerRatio * tileAttackDefence(tile)) return false;

  // A won attack takes (or razes) the tile, which costs karma.
  return Math.random() < (razesInstead(board, player, tile) ? razeWillingness(board, player, tile) : karmaWillingness(player));
}

/**
 * A won attack on a rival's tile razes it instead of taking it: a human at the tile limit,
 * or a bot at the limit whose every tile is worth more than this one.
 */
export function razesInstead(board: GameState, player: Player, tile: Tile): boolean {
  if (!tile.isOwned() || tile.owner === player.id || !atTileLimit(board, player)) return false;
  return !player.isComputer || !pickTileToDiscard(board, player, tile);
}

/** How likely a bot is to raze: its character's razeChance, or always when the owner's karma is cursed. */
export function razeWillingness(board: GameState, player: Player, tile: Tile): number {
  const owner = board.players.find((p) => p.id === tile.owner);
  if (owner && owner.karma <= KARMA_CURSED) return 1;
  return getCharacterConfig(player)?.razeChance ?? 0;
}

/** A tile's garrison plus its towers, as a bot weighs an attack on it; an empty garrison is taken without a fight. */
export const tileAttackDefence = (tile: Tile): number =>
  tile.garrison > 0 ? tile.defence + tileTowers(tile) * TOWER_POWER : tile.defence;

/** Dragon: same threshold for both the proactive challenge and a random ambush. */
export function shouldChallengeDragon(player: Player): boolean {
  return !!getCharacterConfig(player) && canFightDragon(player);
}

/**
 * Top up the weakest-defended owned tile (lowest garrison first) with
 * traveling militia, so bot-owned tiles aren't free razes for a rival.
 * Whether the bot garrisons at all -- and how much of its army it will
 * commit -- is the character's own `garrison` rule (see characters.ts).
 * Called in a loop until it returns null, so the triggers below are
 * re-checked after every top-up and a bot naturally stops the moment it
 * drops back under its own threshold.
 */

/**
 * Garrisoned militia a bot pulls back into its army before rolling, once the army (as militia
 * power) is down to its character's share of capacity: up to `takeShare` of everything
 * garrisoned, that share of each tile, cheapest tile first.
 */
export function planGarrisonWithdrawal(board: GameState, player: Player): { tile: Tile; amount: number }[] {
  const rule = getCharacterConfig(player)?.garrisonWithdraw;
  if (!rule) return [];
  const cap = player.armyCapacity;
  const capPower = computeArmyPower(cap.militia, cap.riders);
  if (capPower <= 0 || player.armyPower > capPower * rule.belowShare) return [];

  const tiles = board.tiles
    .filter((t): t is Tile => !!t && t.owner === player.id && !t.isYielded && t.garrisonMilitia > 0)
    .sort((a, b) => a.currentPrice.gold - b.currentPrice.gold);
  const garrisoned = tiles.reduce((sum, t) => sum + t.garrisonMilitia, 0);
  let left = Math.min(Math.ceil(garrisoned * rule.takeShare), player.armyRoom('militia'));
  const plan: { tile: Tile; amount: number }[] = [];
  for (const tile of tiles) {
    if (left <= 0) break;
    const amount = Math.min(left, Math.ceil(tile.garrisonMilitia * rule.takeShare));
    plan.push({ tile, amount });
    left -= amount;
  }

  return plan;
}

/** Units a bot still wants on this tile to reach BOT_GARRISON_TARGET_FRACTION of its capacity. */
export function garrisonShortfall(tile: Tile): number {
  const target = Math.floor(BOT_GARRISON_TARGET_FRACTION * garrisonCapacityForLevel(tile.level));
  return Math.max(0, target - tile.garrisonMilitia - tile.garrisonRiders);
}

const garrisonFill = (tile: Tile) =>
  (tile.garrisonMilitia + tile.garrisonRiders) / garrisonCapacityForLevel(tile.level);

export function pickGarrisonAction(
  board: GameState,
  player: Player
): { tile: Tile; amount: number } | null {
  const cfg = getCharacterConfig(player);
  if (!cfg) return null;

  const rule = cfg.garrison;
  // Units just pulled out of garrisons this turn travel with the army, not straight back in.
  if (player.tookFromGarrisonsThisTurn) return null;
  if (rule.minMilitia !== undefined && player.militia <= rule.minMilitia) return null;

  const candidates = player.ownedTiles
    .map((idx) => board.tiles[idx])
    .filter((t): t is Tile => !!t && t.owner === player.id && !t.isYielded && garrisonShortfall(t) > 0);
  if (candidates.length === 0) return null;

  const target = candidates.sort((a, b) => garrisonFill(a) - garrisonFill(b))[0];
  const desired = garrisonShortfall(target);

  // minMilitia is a reserve the bot keeps travelling with, not just an entry
  // trigger -- it garrisons only what it holds ABOVE that floor, so topping
  // up a tile can never strip its own army bare.
  const spendable = Math.max(0, player.militia - (rule.minMilitia ?? 0));

  // A fixed budget for the whole turn (budgetFraction of the militia the
  // player had BEFORE any of this turn's garrisoning), reconstructed from
  // what's already been spent -- garrisonSpentThisTurn -- rather than
  // re-deriving the fraction from the live, ever-shrinking militia count on
  // every call. That used to make bots dribble reinforcements onto a tile
  // (or across several tiles) 1-2 at a time, since floor-rounding a fraction
  // of a slowly-shrinking pool can plateau at the same tiny value call after
  // call instead of committing the full amount a tile needs in one go.
  // No fraction means "fill to the top", bounded only by the reserve above
  // and the tile's own capacity.
  const spent = player.garrisonSpentThisTurn ?? 0;
  const budget =
    rule.budgetFraction === undefined
      ? spendable
      : Math.min(spendable, Math.max(0, Math.floor(rule.budgetFraction * (player.militia + spent)) - spent));

  const cap = remainingCapacity(
    target.garrisonMilitia,
    target.garrisonRiders,
    target.garrisonSlots,
    'militia',
    garrisonSlotCapacity()
  );
  const amount = Math.min(desired, budget, cap);

  return amount > 0 ? { tile: target, amount } : null;
}

/** King's Castle: which tier a bot should recruit this visit. Riders are
 * pricier but stronger per body — warrior/wizard lean into them once
 * unlocked, explorer stays cheap and mobile on militia. */
export function pickKingsCastleHireTier(player: Player): UnitTier {
  const cfg = getCharacterConfig(player);
  if (!cfg || !player.isKnight || cfg.id === 'explorer') return 'militia';
  return 'riders';
}

/** King's Castle: how many units to hire out of the actually-allowed maxAmount. */
export function pickKingsCastleHireAmount(
  player: Player,
  maxAmount: number,
  unitPrice: number = getOverrides().militiaPrice
): number {
  const cfg = getCharacterConfig(player);
  if (!cfg) return 0;

  if (cfg.id === 'wizard') {
    // Shrink the hire amount by 2/3 each round until its cost stays under
    // 2/3 of his gold (keeping a comfortable reserve), down to 1 unit.
    let amount = maxAmount;
    while (amount >= 1) {
      if (amount * unitPrice < (2 / 3) * player.gold) return amount;
      if (amount === 1) return 0;
      amount = Math.max(1, Math.floor(amount * (2 / 3)));
    }

    return 0;
  }

  return Math.floor(cfg.kingsCastleHireFraction * maxAmount);
}
