export const MOVE_STEP_MS = 480; // Shared by local moves, online replay and board animation.
export const MONEY_START = 500;
export const UNITS_START = 12;
export const MONEY_PASS_START = 200;
export const UNITS_PASS_START = 6;
// Tolls are this share of the tile's price at its current level (see Tile.fee).
export const FEE_MULTIPLIER = 0.5;
export const TREASURE_BOX_MULTIPLIER = 20;
export const TILE_COUNT = 28;
export const MAX_PLAYERS = 6;
// A player can own at most this many tiles (yielded ones included); beyond it, only loot.
export const MAX_OWNED_TILES = 7;
export const REVEAL_GOLD_PER_YEAR = 25; // discovery bonus scales with how many years the game has run
// A year is this many turns per player -- the shared clock every player
// moves along at the same rate, counted in go-rounds (board.round, bumped
// once the last player's turn ends) rather than laps of the board, so a
// turn spent in prison still passes the time. See game/year.ts.
export const TURNS_PER_YEAR = 4;
// The real-world calendar year the game starts in -- used wherever a
// realistic in-world date is shown (e.g. Harvest screen subtitle).
export const GAME_START_YEAR = 1450;
// This year's lucky groups: each rolled independently at DOUBLE_INCOME_CHANCE
// in endYear, capped at DOUBLE_INCOME_MAX_GROUPS. Only gold-producing
// groups -- doubling a Camp/Tower's unit income isn't the same kind of
// windfall and would need its own balance pass.
export const DOUBLE_INCOME_GROUPS = ['Mills', 'Farms', 'Fields', 'Mines', 'Crafts'];
export const DOUBLE_INCOME_CHANCE = 0.25;
export const DOUBLE_INCOME_MAX_GROUPS = 2;
// ── Yearly kingdom events (see game/kingdomEvents.ts) ──
// Yearly chance of a kingdom event, and separately of a new King's contract.
export const HERALD_CHANCE = 1 / 6;
export const CONTRACT_YEARS = 3;
export const FAMINE_FOOD_SHARE = 0.5;
export const SCARCE_PRICE_MULT = 2;
export const TOURNAMENT_PRIZE = 500;
export const MAX_OCCUPIED_TILES = 3;
// Most zombies or rebels one occupied tile can hold.
export const MAX_OCCUPIERS = 12;
export const LIBERATION_GOLD = 500;
// Paid instead of the artifact once every artifact is taken.
export const NO_ARTIFACT_GOLD = 500;
export const WEDDING_FOOD = 50;
export const WEDDING_GOLD = 1000;
export const UPRISING_ENCOUNTER_MULT = 2;
// The game's first this many years count as early game (Joker's Queen's
// Gift gives gold instead of a Camp/Tower then).
export const REAL_ADVENTURE_MIN_TURNS = 3;
// Joker's Hurricane only strikes the richest player, and only when they're
// this many times wealthier than whoever ranks second -- a check on a
// runaway leader, not a routine hazard for everyone (see actions/joker.ts).
export const HURRICANE_WEALTH_RATIO = 1.5;

// ── Karma ──
// A per-player moral-standing counter (see utils/karma.ts), shown in the
// Kingdom Overview. Only negative karma biases anything; these are the
// shared knobs every biasing site reads.
// Chance the Portal drops a cursed player straight into Prison instead of a
// random tile, and the same chance a die roll within Prison's reach is
// quietly overridden to land exactly on it (see portal.ts, rollAndMove.ts).
export const KARMA_PRISON_CHANCE = 0.05;
// A cursed player's Joker draw is this likely to come from the bad half of
// the event table instead of the normal 50/50 (see joker.ts).
export const KARMA_JOKER_BAD_CHANCE = 0.8;
// A cursed player's chance of a roaming-horde (rogue) attack or an ambush is
// multiplied by this -- a +125% increase over the normal odds (see
// rogueAttackEncounter.ts, ambushEncounter.tsx).
export const KARMA_HOSTILE_ENCOUNTER_MULTIPLIER = 2.25;
// A cursed player's chance of a dragon or roaming-horde *encounter* (i.e.
// the event firing at all) is doubled (see dragonEncounter.ts,
// rogueAttackEncounter.ts).
export const KARMA_CURSED_ENCOUNTER_MULTIPLIER = 2;
// +1 fame the first time a player's gold reaches GOLD_FAME_FIRST, then every GOLD_FAME_STEP above it.
export const GOLD_FAME_FIRST = 1000;
export const GOLD_FAME_STEP = 500;

// Karma never leaves this range.
export const KARMA_MIN = -5;
export const KARMA_MAX = 5;
// Karma at or below this is cursed, at or above KARMA_BLESSED is blessed; in between does nothing.
export const KARMA_CURSED = -3;
export const KARMA_BLESSED = 3;
// Blessed: Joker bad-event chance, hostile odds (ambush, rogue, dragon attack), caravan odds.
export const KARMA_BLESSED_JOKER_BAD_CHANCE = 0.15;
export const KARMA_BLESSED_HOSTILE_MULTIPLIER = 0.85;
export const KARMA_BLESSED_CARAVAN_MULTIPLIER = 1.25;
// Blessed: chance to be spared by Plague, Earthquake, Meteor or Hurricane.
export const KARMA_BLESSED_EVENT_DODGE = 0.5;

// ── Looting (see game/income.ts's lootPrize, ai/decisions.ts's shouldLootTile) ──
// A loot also takes this share of the tile's current price in gold.
export const LOOT_PRICE_SHARE = 0.25;
// Warrior/Wizard won't risk looting below this many units in hand (raw
// headcount, not armyPower) -- Explorer has no such floor.
export const LOOT_WARRIOR_MIN_ARMY = 4;
export const LOOT_WIZARD_MIN_ARMY = 6;

// ── Tile economy scale ──
// tiles.json authors prices and income as small coefficients of these bases,
// materialised into real gold in the Tile constructor. Change one number here
// to rescale the whole economy. TILE_BASE_PRICE scales a tile's purchase price
// (level-1 gold), TILE_BASE_UPGRADE its upgrade costs (level-2/3 gold), and
// TILE_BASE_INCOME its per-turn gold income (bonuses on gold-type tiles).
export const TILE_BASE_PRICE = 10;
export const TILE_BASE_UPGRADE = TILE_BASE_PRICE * 2;
// Fixed, so halving tile prices left income untouched.
export const TILE_BASE_INCOME = 40;
// Multiplier on TILE_BASE_UPGRADE's normal rate for the final upgrade (to
// level 3). At 1 the last upgrade costs the same rate as level 2.
export const LEVEL_3_UPGRADE_MULT = 1;
// Levels 2 and 3 cost this much more to reach than their base coefficients say...
export const UPGRADE_PRICE_MULT = 3;
// Tolls still use the old upgrade rate, so they didn't double with upgrade prices.
export const TOLL_UPGRADE_PRICE_MULT = 1.5;
// ...and pay this much more income, so upgrading is a bigger but better investment.
export const UPGRADE_INCOME_MULT = 2;
// Gold-type tile bonuses (Mills/Farms/Fields/Traders income) are cut by 35%
// off their raw TILE_BASE_INCOME-scaled value -- a deliberate income nerf
// independent of TILE_BASE_PRICE, which stays at its full value for
// purchase/upgrade costs.
export const BONUS_GOLD_RATIO = 0.8;
// A tile's own income (gold for Mills/Farms/Fields/Traders, units for Camps/
// Towers) pays out every turn now, not once a lap -- a turn's worth is a
// small slice of what the old per-year figure was. Applied on top of
// BONUS_GOLD_RATIO, with the rounding step shrinking from 100 to 50 to
// match (see Tile.ts's `bonuses` getter).
export const TURN_INCOME_RATIO = 0.1;
// Gold-producing tiles pay this many times their base scale (food/arms tiles don't).
export const GOLD_TILE_INCOME_MULT = 5;
// Flat per-tile bonus each owned tile grants the King's-grace reward (once a
// lap, on top of its own per-turn income -- see kingsGrace.ts's
// computeAnnualReward), in whichever resource its own bonus ISN'T: a
// gold-bonus tile (Mills/Farms/Fields/Traders) always brings
// ANNUAL_DEFAULT_UNITS militia. A units-bonus tile (Camps/Towers) brings
// gold instead -- its own tiles.json entry (annualGoldMult, a multiple of
// TILE_BASE_PRICE so it rescales with a live tile-price override the same
// way prices/bonuses do) sets how much, defaulting to
// ANNUAL_DEFAULT_GOLD_MULT when unset -- see Tile.ts's annualGold getter.
export const ANNUAL_DEFAULT_UNITS = 0;
export const ANNUAL_DEFAULT_GOLD_MULT = 2.5;
//adjustments for the King's grace reward
export const GRACE_TOTAL_UNITS_MULT = 0.5;
// Once every player has at least this much fame, the King's Grace is no longer paid.
export const GRACE_FAME_LIMIT = 15;
export const GRACE_TOTAL_GOLD_MULT = 0.5;
// Calling in on your own tile pays a multiple of its daily bonus -- the
// reward for spending the turn there rather than moving on (see
// actions/visitOwnTile.ts). Units get the bigger multiple since passing
// King's Castle (passStart.ts) already pays every owned tile's full gold
// income at once, but units only ever come from a personal visit or Grace.
export const VISIT_GOLD_MULT = 2;
export const VISIT_UNITS_SHARE = 5;

// A unit costs gold, food and arms (King's Castle prices; the Tavern doubles
// only the gold part -- see TAVERN_PRICE_MULT).
export const UNIT_PRICE = 20; // gold per militia unit
export const MILITIA_FOOD = 3;
// Each player's opening stock, enough to hire a few militia before their
// own tiles produce any.
export const FOOD_START = 30;
export const ARMS_START = 30;
export const MILITIA_ARMS = 1;
// Food/arms trade at the yearly Harvest -- food and arms have different rates.
export const FOOD_BUY_PRICE = 10;
export const FOOD_SELL_PRICE = 5;
export const ARMS_BUY_PRICE = 15;
export const ARMS_SELL_PRICE = 10;
// Harvest exchange, either way: EXCHANGE_FOOD 🥙 ⇄ EXCHANGE_ARMS ⚔️, whole batches only.
export const EXCHANGE_FOOD = 3;
export const EXCHANGE_ARMS = 2;
// The Tavern charges a premium over the King's Castle's own prices, for both
// hiring and squad upgrades -- a night of drinking recruits costs more than
// the crown's standing offer.
export const TAVERN_PRICE_MULT = 2;
// Army power (see Player.armyPower) at which a player is even OFFERED the Dragon challenge.
export const DRAGON_UNITS_THRESHOLD = 110;
/** An army that just reaches the threshold, as told to the player -- keep the two in step. */
export const DRAGON_EXAMPLE_ARMY = { riders: 32, militia: 40 };
export const DRAGON_TIE_LOSS = 12; // units lost when the Dragon fight ends undecided
export const DRAGON_GOLD = 10000; // dragon's hoard, awarded on victory
// The dragon spares the weakest player's holdings once the strongest is
// this many times ahead on power score -- the mirror of the Joker's
// HURRICANE_WEALTH_RATIO, which punishes a runaway leader. Only the
// tile-burning attack is skipped; a weakest player strong enough to fight
// is still offered the challenge (see actions/dragonEncounter.ts).
export const DRAGON_MERCY_SCORE_RATIO = 1.5;
// A bot's second hiring priority, once it can already beat the weakest
// available tile's garrison -- fill each tier toward this share of its own
// Fame cap before banking gold for a tile (see ai/botPlans.ts's planTurnHire).
export const BOT_ARMY_FILL_FRACTION = 2 / 3;
// Bots garrison their tiles up to this share of each tile's capacity (1 = full).
export const BOT_GARRISON_TARGET_FRACTION = 1;
// A freshly claimed tile keeps at least this share of its capacity as garrison.
export const BOT_CLAIM_GARRISON_MIN_FRACTION = 1 / 2;
export const KNIGHT_FAME = 7; // fame at or above this makes a player eligible for knighthood, granted on next King's Castle crossing (Player.isKnight) — which is what actually switches the rider sprite and unlocks Rider recruiting
export const BANZAI_THRESHOLD = 0.9; // risky banzai mode triggers when the attacker's army power is below this fraction of the tile's defence

// Army composition (Riders): a second, pricier unit tier unlocked at KNIGHT_FAME.
export const RIDER_UNIT_PRICE = 40; // gold per rider
export const RIDER_FOOD = 6;
export const RIDER_ARMS = 2;
// How much one unit of each kind is worth on a single strength scale, in
// militia. Everything that rates a force -- AI decisions, the Banzai
// threshold, the tile-card strength readout -- measures with these, so the
// four kinds stay directly comparable (see army.ts's forcePower).
//
// Fitted to the authored equivalences 10 riders = 22 militia,
// 9 riders = 11 zombies = 7 dragons, 22 militia = 9 zombies = 7 dragons.
// Those over-determine the scale and don't quite agree -- they imply three
// different rider:militia rates (2.20 stated directly, 2.44 via dragons,
// 2.99 via zombies) -- so the rider rate, the one stated twice and
// consistently, is taken as the anchor and the other two are the best fit
// between their two readings. That lands 22 militia + 9 riders at 13.9
// dragons, i.e. the intended 14.
export const MILITIA_POWER_WEIGHT = 1;
// Single source of truth for "how much a Rider is worth vs a Militia" --
// used both for army-power strength ratings (computeArmyPower) and as the
// roll multiplier a Rider gets in an actual battle duel.
export const RIDER_DUEL_MULTIPLIER = 2.2;
/** An abandoned tile's wild garrison guards as zombies -- tougher per head. */
export const ZOMBIE_POWER_WEIGHT = 2.1;
export const DRAGON_POWER_WEIGHT = 3;
export const GARRISON_SLOT_CAPACITY = 8;
// Every tile holds this many garrison slots beyond its level, so capacity
// runs 16/24/32 by level rather than 8/16/24 (see Tile.ts's garrisonSlots).
export const GARRISON_BONUS_SLOTS = 1;
// Defence is absorption rather than a counter-roll: the defender rolls for
// what share of an incoming hit it soaks (see engine.ts's rollAbsorption).
// A garrison stationed on a tile adds that tile's level to the roll, and
// these groups -- the ones built to hold soldiers -- add one more on top.
// Each point is worth 10% more of every hit absorbed.
export const FORTIFIED_TILE_GROUPS = ['Camps', 'Towers'];
// Absorbed share for each point of the second-stage roll: a roll of r
// soaks ABSORB_PER_ROLL_POINT * r + ABSORB_BASE of the damage.
export const ABSORB_PER_ROLL_POINT = 0.1;
export const ABSORB_BASE = 0.2;
// Energy: a unit's attack stamina (see GridUnit.energy, engine.ts's
// energyFor) -- militia tire faster than every other kind, and a unit with
// none left still swings, just cut to this fraction of its usual roll.
export const MILITIA_ENERGY = 3;
export const OTHER_KIND_ENERGY = 5;
export const ENERGY_DEPLETED_DAMAGE_MULT = 0.3;
// Army caps by fame, per tier, highest fame first. They cap future growth
// only -- a fame drop never claws back units already raised.
export const MILITIA_CAP_BY_FAME: { minFame: number; cap: number }[] = [
  { minFame: 16, cap: 60 },
  { minFame: 13, cap: 40 },
  { minFame: 10, cap: 32 },
  { minFame: 6, cap: 20 },
  { minFame: 3, cap: 16 },
  { minFame: 0, cap: 12 },
];
// Knights only -- a non-knight's rider cap is always 0 (see Player.armyCapacity),
// so the bottom row is what a fresh Knight gets right away.
export const RIDER_CAP_BY_FAME: { minFame: number; cap: number }[] = [
  { minFame: 20, cap: 40 },
  { minFame: 18, cap: 32 },
  { minFame: 16, cap: 24 },
  { minFame: 13, cap: 16 },
  { minFame: 11, cap: 12 },
  { minFame: 0, cap: 8 },
];

export const SPRITE_SIZE = 96;

// ── Grid battle (BattlefieldGrid) ──
// Every battle is fought on this one corridor-shaped board.
export const BATTLEFIELD_COLS = 9;
export const BATTLEFIELD_ROWS = 11;
// Units each side opens the battle with; the rest wait in reserve and enter
// at that side's own edge column whenever a cell there is free.
export const BATTLE_START_UNITS = 12;
// Landing on an abandoned (zombie-guarded) tile has this chance to trigger a
// zombie ambush — same mechanics as a regular Ambush, but the attackers are
// zombies drawn from the tile's own garrison (see zombieAmbushEncounter.ts).
export const ZOMBIE_AMBUSH_CHANCE = 0.3;
export const ZOMBIE_AMBUSH_FORCE_RATIO = 2 / 3;
export const MILITIA_HP = 6;
export const MILITIA_DMG_MIN = 4;
export const MILITIA_DMG_MAX = 8;
export const RIDER_HP = 12;
export const RIDER_DMG_MIN = 8;
export const RIDER_DMG_MAX = 18;
// A small dragon -- DRAGON_MINIONS of them fight beside the boss.
export const DRAGON_HP = 25;
export const DRAGON_DMG_MIN = 2;
export const DRAGON_DMG_MAX = 20;
export const DRAGON_MINIONS = 16;
// The Dragon: one boss over 7 cells, striking BOSS_TARGETS units a round.
export const DRAGON_BOSS_HP = 600;
export const DRAGON_BOSS_DMG_MIN = 12;
export const DRAGON_BOSS_DMG_MAX = 30;
export const BOSS_TARGETS = 3;
// An owned tile's towers: one per tile level, fixed in place on the defender's side.
export const TOWER_HP = 120;
export const TOWER_DMG_MIN = 6;
export const TOWER_DMG_MAX = 12;
// The archer on top shoots this many cells away; every other unit strikes only in contact.
export const TOWER_RANGE = 2;
// A tower left without a garrison catches fire once this many enemies stand next to it,
// and from then on takes TOWER_FIRE_HIT_MULT times the damage of every hit.
export const TOWER_FIRE_ATTACKERS = 3;
export const TOWER_FIRE_HIT_MULT = 2;
// Garrison militia one tower is worth: simulated 8-10.3 across levels 1-3 and garrisons 4-32.
export const TOWER_POWER = 10;
// Per-side cap on how many real militia/riders get their own grid unit —
// above this, army composition is proportionally downscaled (see
// game/battleGrid/scale.ts).
export const MAX_GRID_ARMY_SIZE = 150;

// Abandoned tiles (razed, never reclaimed) are guarded by Zombies instead of
// regular militia — their own stats, not a multiple of militia's (the damage
// range needed a different factor at each end, so multipliers couldn't express it).
export const ZOMBIE_HP = 10;
export const ZOMBIE_DMG_MIN = 6;
export const ZOMBIE_DMG_MAX = 18;
