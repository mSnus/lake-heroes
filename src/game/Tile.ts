import { BONUS_GOLD_RATIO, TURN_INCOME_RATIO, GOLD_TILE_INCOME_MULT, FEE_MULTIPLIER, LEVEL_3_UPGRADE_MULT, ANNUAL_DEFAULT_GOLD_MULT, FORTIFIED_TILE_GROUPS, UPGRADE_PRICE_MULT, TOLL_UPGRADE_PRICE_MULT, UPGRADE_INCOME_MULT } from './constants';
import { getOverrides } from '../utils/overridesStore';
import groups from '../settings/groups.json';
import { computeArmyPower, remainingCapacity, garrisonSlotCapacity, garrisonSlotsForLevel, UNIT_POWER, isBanzaiAttack } from './army';
import { t, tOptional } from '../i18n';
import { roundGold } from './resources';

/** What a tile's own bonus pays out every turn. */
export type TileBonusType = 'gold' | 'food' | 'arms' | 'units';

export interface TileJSON {
  /** Stable, never-translated slug (e.g. "king-castle") — every game-logic
   * check against "which tile is this" uses this, never the (translatable)
   * display name. */
  id: string;
  group: string;
  /** Not present in tiles.json (translated, computed from `id` — see the
   * Tile class getter); optional here only so the raw JSON template shape
   * type-checks. */
  name?: string;
  isOwnable: boolean;
  bonusType?: TileBonusType;
  /** Purchase (level 1) and upgrade (2, 3) cost, as a coefficient of the
   * TILE_BASE_* values -- see the `prices` getter. */
  prices?: { [level: number]: number };
  bonuses?: { [level: number]: number };
  /** King's Castle pass reward, units-type tiles only (Camps/Towers) --
   * multiple of TILE_BASE_PRICE, so it rescales with a live tile-price
   * override the same way prices/bonuses do. Falls back to
   * ANNUAL_DEFAULT_GOLD's own multiple when a units-type tile doesn't set
   * this (there's currently no such tile, but new ones may not bother). */
  annualGoldMult?: number;
  /** King's Castle pass reward's OTHER resource, units-type tiles only --
   * flat per level, not a TILE_BASE_PRICE multiple (unlike annualGoldMult),
   * since these are small hand-tuned numbers rather than a price-derived
   * curve. Absent (or 0) means no per-level bonus, the default for every
   * tile except the ones that opt in. */
  owner?: number | null;
  level?: number;
  description?: string;
  sprite?: { x: number; y: number };
  spriteImage?: string;
  requiredFame?: number;
  fog?: boolean;
  /** Current units stationed here (owner-assigned once owned, wild-guard
   * count while unowned). Owned tiles: derived from garrisonMilitia/Riders
   * below. Unowned: the wild-guard headcount (no tier). */
  garrison?: number;
  /** Owned-tile garrison composition (see game/army.ts for tiers). Absent
   * on a legacy/pre-tier save — migrated from `garrison` on load. */
  garrisonMilitia?: number;
  garrisonRiders?: number;
  /** Immutable authored baseline the wild garrison regrows toward. Falls
   * back to `garrison` on first load (fresh/never-claimed tile). */
  baseGarrison?: number;
  /** Turn (GameState.turns) since this tile went unowned, or undefined if it
   * was never razed — drives the wild-garrison regrowth timer. */
  unclaimedSinceTurn?: number;
  /** Where a razed tile's wild garrison regrows from, when not its baseGarrison (see wildGarrison.ts). */
  wildBase?: number;
  /** GameState.round the tile was last razed in — gates re-claiming until
   * the round advances ("on fire"). */
  razedInRound?: number;
  /** True from the moment a tile is razed until someone successfully claims
   * it — unlike `razedInRound` (which only gates the current round), this
   * persists across rounds and drives the tile's Zombie-guarded wild garrison
   * (see game/battleGrid/engine.ts's zombie kind). */
  abandoned?: boolean;
  /** Held by a yearly uprising until liberated or the year ends (see kingdomEvents.ts); rebels fight as zombies do. */
  occupiedBy?: 'zombies' | 'rebels';
  /** Just taken from a rival: no toll, income or attack until the new owner's next turn. */
  smouldering?: boolean;
  /** Owner has yielded the tile to the King: still owned, but produces no
   * yearly/visit bonus, can't be attacked by a Rogue Attack, and its
   * garrison can't be adjusted, until taken back. */
  isYielded?: boolean;
}

export class Tile implements TileJSON {
  id: string;
  group: string;
  isOwnable: boolean;
  bonusType: TileBonusType;
  /** Authored price/income coefficients (from tiles.json). The real gold
   * numbers are computed on read by the `prices` / `bonuses` getters using the
   * live TILE_BASE_* overrides, so an economy tweak (⚖️ screen) reprices every
   * tile immediately. */
  private _priceCoeffs: { [level: number]: number };
  private _bonusCoeffs: { [level: number]: number };
  private _annualGoldMult?: number;
  /** Extra King's-grace units on top of annualGold, units-type tiles only --
   * see the TileJSON field for why this isn't a TILE_BASE_PRICE multiple. */
  owner?: number | null;
  _level?: number;
  sprite?: { x: number; y: number };
  spriteImage?: string;
  requiredFame: number;
  fog: boolean;
  /** Wild-guard headcount while unowned (no tier — see the `garrison`
   * accessor below for the owned-tile path). */
  private _garrison: number;
  /** Owned-tile garrison composition. */
  garrisonMilitia: number;
  garrisonRiders: number;
  /** Immutable authored baseline this tile's wild garrison regrows toward. */
  baseGarrison: number;
  unclaimedSinceTurn?: number;
  /** Where a razed tile's wild garrison regrows from, when not its baseGarrison (see wildGarrison.ts). */
  wildBase?: number;
  razedInRound?: number;
  abandoned: boolean;
  occupiedBy?: 'zombies' | 'rebels';
  smouldering: boolean;
  isYielded: boolean;

  constructor(data: Partial<TileJSON> = {}) {
    this.id = data.id || '';
    this.group = data.group || '';
    this.isOwnable = !!data.isOwnable;
    this.bonusType = data.bonusType || 'gold';
    // Prices and income are authored in tiles.json as coefficients of the
    // TILE_BASE_* values. Store the raw coefficients (deep-copied so we never
    // mutate the shared template objects) and materialise real gold lazily in
    // the `prices` / `bonuses` getters, so a live TILE_BASE_* override reprices
    // every tile without rebuilding it.
    this._priceCoeffs = {};
    for (const key of Object.keys(data.prices || {})) {
      const lvl = Number(key);
      this._priceCoeffs[lvl] = data.prices![lvl] || 0;
    }

    this._bonusCoeffs = {};
    for (const key of Object.keys(data.bonuses || {})) {
      const lvl = Number(key);
      this._bonusCoeffs[lvl] = data.bonuses![lvl] || 0;
    }

    this._annualGoldMult = data.annualGoldMult;
    this.owner = data.owner ?? null;
    this._level = typeof data.level === 'number' ? data.level : 1;
    this.sprite = data.sprite;
    this.spriteImage = data.spriteImage;
    this.requiredFame = data.requiredFame ?? 0;

    this.fog = data.fog !== false && this.isOwnable;

    this._garrison = data.garrison ?? 0;
    this.baseGarrison = data.baseGarrison ?? data.garrison ?? 0;
    if (this.owner && data.garrisonMilitia === undefined && data.garrisonRiders === undefined) {
      // Legacy (pre-tier) save: migrate the flat garrison to militia.
      this.garrisonMilitia = data.garrison ?? 0;
      this.garrisonRiders = 0;
    } else {
      this.garrisonMilitia = data.garrisonMilitia ?? 0;
      this.garrisonRiders = data.garrisonRiders ?? 0;
    }

    this.unclaimedSinceTurn = data.unclaimedSinceTurn;
    this.wildBase = data.wildBase;
    this.razedInRound = data.razedInRound;
    this.abandoned = data.abandoned ?? false;
    this.occupiedBy = data.occupiedBy;
    this.smouldering = data.smouldering ?? false;
    this.isYielded = data.isYielded ?? false;
  }

  /** Translated display name, looked up live by `id` — never store this,
   * so it always reflects whatever language is currently active. */
  get name(): string {
    return t(`tiles.${this.id}.name`);
  }

  /** Compact plural label (e.g. "Pigs farm" -> "Pigs", "Cannon tower" ->
   * "Cannons") -- the significant part of the full name, for places too
   * small for it (e.g. the owned-tiles summary dots). Falls back to the
   * full name for tiles that don't have one (the non-ownable "special"
   * tiles, whose names are already short). */
  get shortName(): string {
    return tOptional(`tiles.${this.id}.shortName`) ?? this.name;
  }

  /** Purchase/upgrade prices in real gold, computed from the authored
   * coefficients and the live TILE_BASE_PRICE / upgrade-multiplier overrides.
   * Level 1 is the purchase price; 2 and 3 are upgrade costs, both at the
   * upgrade rate (LEVEL_3_UPGRADE_MULT is 1, so level 3 costs no premium). */
  get prices(): { [level: number]: number } {
    return this.pricesAt(UPGRADE_PRICE_MULT);
  }

  private pricesAt(upgradeMult: number): { [level: number]: number } {
    const ov = getOverrides();
    const upgradeBase = ov.tileBasePrice * ov.tileUpgradeMult;
    const out: { [level: number]: number } = {};
    for (const key of Object.keys(this._priceCoeffs)) {
      const lvl = Number(key);
      const goldBase = lvl <= 1 ? ov.tileBasePrice : lvl >= 3 ? upgradeBase * LEVEL_3_UPGRADE_MULT : upgradeBase;
      out[lvl] = lvl >= 2 ? roundGold(this._priceCoeffs[lvl] * goldBase * upgradeMult) : this._priceCoeffs[lvl] * goldBase;
    }

    return out;
  }

  /** Per-level income, paid out every turn (see game/income.ts's
   * collectTileTurnIncome), computed from coefficients and the live income
   * multiplier. Gold, food and arms tiles pay on one scale (× base × mult,
   * then cut by BONUS_GOLD_RATIO and TURN_INCOME_RATIO, rounded to the
   * nearest 5) -- the only thing the income multiplier scales; Towers pay a
   * raw unit headcount, unscaled by it. */
  get bonuses(): { [level: number]: number } {
    const ov = getOverrides();
    const isGold = this.bonusType !== 'units';
    const incomeBase = isGold ? ov.tileBasePrice * ov.tileIncomeMult : 1;
    const out: { [level: number]: number } = {};
    for (const key of Object.keys(this._bonusCoeffs)) {
      const lvl = Number(key);
      const raw = this._bonusCoeffs[lvl] * incomeBase;
      const goldMult = this.bonusType === 'gold' ? GOLD_TILE_INCOME_MULT : 1;
      const levelMult = lvl >= 2 ? UPGRADE_INCOME_MULT : 1;
      out[lvl] = (isGold ? Math.round((raw * BONUS_GOLD_RATIO * TURN_INCOME_RATIO) / 5) * 5 * goldMult : raw) * levelMult;
    }

    return out;
  }

  /** King's-grace gold for a units-type tile (Camps/Towers) -- see
   * kingsGrace.ts's computeAnnualReward, the only consumer. Rescales with a
   * live tileBasePrice override, same as prices/bonuses. */
  get annualGold(): number {
    // Half the income base (20🟡), so the King's-grace gold didn't halve with tile prices.
    const ov = getOverrides();
    return (this._annualGoldMult ?? ANNUAL_DEFAULT_GOLD_MULT) * ((ov.tileBasePrice * ov.tileIncomeMult) / 2);
  }

  /** Only some tiles (the non-ownable "special" ones) have flavor text —
   * undefined (not a fallback string) when this tile genuinely has none. */
  get description(): string | undefined {
    return tOptional(`tiles.${this.id}.description`);
  }

  /** Garrison slots this tile can hold — scales with level, plus
   * GARRISON_BONUS_SLOTS so capacity runs 16/24/32 by level. Uniform across
   * groups: a Tower's edge is its fortification bonus, not more room (see
   * getGarrisonAbsorbBonus). */
  get garrisonSlots(): number {
    return garrisonSlotsForLevel(this.level);
  }

  get garrisonPower(): number {
    return computeArmyPower(this.garrisonMilitia, this.garrisonRiders);
  }

  /** Compatibility surface for every existing `tile.garrison +=/-=/= N` call
   * site — mirrors Player.units: owned tiles read/write the tiered
   * militia/riders pair (gains -> militia, losses drain militia first),
   * unowned tiles read/write the untiered wild-guard headcount directly. */
  get garrison(): number {
    return this.owner ? this.garrisonMilitia + this.garrisonRiders : this._garrison;
  }

  set garrison(value: number) {
    if (!this.owner) {
      this._garrison = Math.max(0, Math.floor(value));
      return;
    }

    const delta = value - this.garrison;
    if (delta >= 0) {
      const cap = remainingCapacity(
        this.garrisonMilitia,
        this.garrisonRiders,
        this.garrisonSlots,
        'militia',
        garrisonSlotCapacity()
      );
      this.garrisonMilitia += Math.min(delta, cap);
    } else {
      let loss = -delta;
      const militiaLoss = Math.min(this.garrisonMilitia, loss);
      this.garrisonMilitia -= militiaLoss;
      loss -= militiaLoss;
      this.garrisonRiders = Math.max(0, this.garrisonRiders - loss);
    }
  }

  get groupColor(): string {
    const meta = (groups as { name: string; icon: string; color: string }[]).find(
      (g) => g.name === this.group
    );
    return meta?.color ?? '#eee';
  }

  get groupTextColor(): string {
    const meta = (groups as { name: string; icon: string; color: string; textColor: string }[]).find(
      (g) => g.name === this.group
    );
    return meta?.textColor ?? '#444';
  }

  get level(): number {
    return this._level ?? 1;
  }

  get defence(): number {
    const level = this._level ?? 1;
    return this.getDefence(level);
  }

  /** Toll a visitor owes: the current level's own price (at the toll upgrade
   * rate) or the tile's base price, whichever is larger -- not the two summed. */
  get fee(): number {
    const prices = this.pricesAt(TOLL_UPGRADE_PRICE_MULT);
    return roundGold(Math.max(prices[this.level] || 0, prices[1] || 0) * FEE_MULTIPLIER);
  }

  isOwned(): boolean {
    return !!this.owner;
  }

  fogged(): boolean {
    return this.fog;
  }

  /** True while a razed tile is still "on fire" — unbuyable for the rest of
   * the round it was razed in (GameState.round hasn't advanced past it). */
  isOnFire(currentRound: number): boolean {
    return (!!this.smouldering && this.isOwned()) || (this.razedInRound !== undefined && currentRound <= this.razedInRound);
  }

  isAffordable(
    playerGold: number,
    playerUnits: number,
    playerFame: number,
    currentRound: number = Infinity
  ): boolean {
    if (this.isOnFire(currentRound)) return false;

    // Rated strength, not headcount -- an abandoned tile's zombies are worth
    // more than their number, and the attacker's own power is weighted the
    // same way, so the two sides are compared on one scale.
    const lvl1Defence = this.getDefence(1) * (this.abandoned ? UNIT_POWER.zombies : 1);
    return (
      (playerUnits >= lvl1Defence || isBanzaiAttack(lvl1Defence, playerUnits)) &&
      playerFame >= this.requiredFame
    );
  }

  get currentPrice(): { gold: number; units: number } {
    let priceGold = 0;
    let priceUnits = 0;

    for (let lvl = 1; lvl <= this.level; lvl++) {
      priceGold += this.prices[lvl] || 0;
    }

    // The units half of the price is the base level's defence (matching
    // isAffordable's own units check) -- upgrades cost gold only.
    priceUnits = this.getDefence(1);

    return { gold: priceGold, units: priceUnits };
  }

  getBonus(level: number = 1): number {
    return this.bonuses ? this.bonuses[level] || 0 : 0;
  }

  /** What a garrison stationed here adds to its second-stage absorption
   * roll (see engine.ts's rollAbsorption): this tile's level, plus one more
   * for the groups built to hold soldiers. So 1/2/3 by level for ordinary
   * land and 2/3/4 for Camps and Towers — each point soaking 10% more of
   * every incoming hit. It never inflates the static defence/power number
   * below, so a fortified tile fights tougher without pretending to have
   * more defenders than it really does. */
  getGarrisonAbsorbBonus(level: number): number {
    const lvl = Math.max(1, Math.min(3, level));
    return lvl + (FORTIFIED_TILE_GROUPS.includes(this.group) ? 1 : 0);
  }

  /**
   * The tile's defence as a strength rating rather than a headcount — an
   * abandoned tile's wild garrison guards as zombies, which are worth more
   * than their number (see UNIT_POWER). This is what decisions and displays
   * compare an army against; getDefence() stays a headcount because that's
   * what sizes the actual battle grid, where the zombies get their real
   * hp/damage and would otherwise be counted twice.
   */
  get defencePower(): number {
    return this.getDefence(this.level) * (this.abandoned ? UNIT_POWER.zombies : 1);
  }

  getDefence(_level: number = 1): number {
    // Defence = the garrison's weighted power (Riders count for more than
    // Militia — see game/army.ts). Wild/unowned guards have no tier, so
    // their power is just their headcount. The level's fortification bonus
    // is a roll-time bonus now (getGarrisonAbsorbBonus), not baked in here, so
    // this no longer varies by level.
    return this.owner ? this.garrisonPower : this._garrison;
  }

  toJSON(): TileJSON {
    return {
      id: this.id,
      group: this.group,
      name: this.name,
      isOwnable: this.isOwnable,
      bonusType: this.bonusType,
      prices: this.prices,
      bonuses: this.bonuses,
      annualGoldMult: this.annualGold,
      owner: this.owner,
      level: this.level,
      description: this.description,
      sprite: this.sprite,
      spriteImage: this.spriteImage,
      requiredFame: this.requiredFame,
      fog: this.fog,
      garrison: this._garrison,
      garrisonMilitia: this.garrisonMilitia,
      garrisonRiders: this.garrisonRiders,
      baseGarrison: this.baseGarrison,
      unclaimedSinceTurn: this.unclaimedSinceTurn,
      wildBase: this.wildBase,
      razedInRound: this.razedInRound,
      abandoned: this.abandoned,
      occupiedBy: this.occupiedBy,
      smouldering: this.smouldering,
      isYielded: this.isYielded,
    };
  }
}
