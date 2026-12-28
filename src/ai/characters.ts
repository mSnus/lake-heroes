export type CharacterId = 'explorer' | 'warrior' | 'wizard';

export interface CharacterConfig {
  id: CharacterId;
  label: string;
  claim:
    | { type: 'threshold'; armyFraction: number; goldFraction: number }
    | { type: 'chance'; chance: number }
    | { type: 'afford-no-banzai' };
  upgrade: { goldFraction: number; maxPerTurn: number };
  fightThreshold: { heroHour: number; caravan: number };
  /** When to take optional payback on a tile whose toll has already been
   * paid (see ai/decisions.ts's shouldSeekRevenge). Both conditions must
   * hold: the army must be `powerRatio` times the tile's defence, AND its
   * armyPower must exceed `minPower` -- otherwise the bot walks away. */
  revenge: { powerRatio: number; minPower: number };
  /** Chance to raze a rival's tile when at the tile limit with every owned tile worth more (see razeWillingness). */
  razeChance: number;
  kingsCastleHireFraction: number; // unused by 'wizard' strategy, see pickKingsCastleHireAmount
  buildsSyndicates: boolean;
  /** When (and how hard) the bot tops up its under-garrisoned owned tiles
   * each turn -- see pickGarrisonAction. Garrisoning only starts once the
   * character's trigger is met; `budgetFraction` then caps how much of the
   * turn's starting militia may go into it, and omitting it means "fill to
   * the top", limited only by tile capacity and militia on hand. */
  /** Before rolling, with the army (as militia power) at or below `belowShare` of its capacity,
   * pull up to `takeShare` of all garrisoned units back into it (see planGarrisonWithdrawal). */
  garrisonWithdraw: { belowShare: number; takeShare: number };
  garrison: {
    /** Requires MORE than this many traveling militia, and doubles as a
     * reserve: only militia held above this floor is ever committed. */
    minMilitia?: number;
    budgetFraction?: number;
    /** Gold kept back for tiles, in Wheat Fields, before hiring units to garrison (see planGarrisonRecruits). */
    goldReserveFields: number;
  };
  // Fraction of Militia left behind (capped by the tile's slot capacity) the
  // moment a bot claims a tile — see TileClaimScreen's bot auto-dismiss effect.
  claimGarrisonFraction: number;
  // Skip buying a tile (unless it completes a syndicate) when the dragon-
  // challenge goal is reachable within ~3 laps on current income alone.
  skipBuyingNearDragonGoal: boolean;
}

// Appended to a bot's name once the game starts, so it's visible in-game but
// not editable in the NewGameModal name field.
export const CHARACTER_EMOJI: Record<CharacterId, string> = {
  explorer: '🧑‍🌾',
  warrior: '💂',
  wizard: '🧙',
};

export const CHARACTERS: Record<CharacterId, CharacterConfig> = {
  explorer: {
    id: 'explorer',
    label: '🧭 Explorer',
    claim: { type: 'threshold', armyFraction: 2 / 3, goldFraction: 2 / 3 },
    upgrade: { goldFraction: 1 / 2, maxPerTurn: 1 },
    fightThreshold: { heroHour: 2, caravan: 2 },
    revenge: { powerRatio: 2, minPower: 0 },
    razeChance: 0.25,
    kingsCastleHireFraction: 0.5,
    buildsSyndicates: true,
    skipBuyingNearDragonGoal: false,
    garrison: { minMilitia: 3, goldReserveFields: 5 },
    garrisonWithdraw: { belowShare: 0.1, takeShare: 0.1 },
    claimGarrisonFraction: 0.7,
  },
  warrior: {
    id: 'warrior',
    label: '⚔️ Warrior',
    claim: { type: 'chance', chance: 0.85 },
    upgrade: { goldFraction: 1 / 3, maxPerTurn: 1 },
    fightThreshold: { heroHour: 1.5, caravan: 1.5 },
    revenge: { powerRatio: 1.5, minPower: 20 },
    razeChance: 1,
    kingsCastleHireFraction: 2 / 3,
    buildsSyndicates: false,
    skipBuyingNearDragonGoal: true,
    garrison: { minMilitia: 8, budgetFraction: 2 / 3, goldReserveFields: 2 },
    garrisonWithdraw: { belowShare: 0.1, takeShare: 0.5 },
    claimGarrisonFraction: 0.3,
  },
  wizard: {
    id: 'wizard',
    label: '🧙 Wizard',
    claim: { type: 'afford-no-banzai' },
    upgrade: { goldFraction: 1 / 3, maxPerTurn: 2 },
    fightThreshold: { heroHour: 1.7, caravan: 1.7 },
    revenge: { powerRatio: 2.2, minPower: 20 },
    razeChance: 0.5,
    kingsCastleHireFraction: 1, // unused — pickKingsCastleHireAmount special-cases wizard
    buildsSyndicates: true,
    skipBuyingNearDragonGoal: true,
    garrison: { minMilitia: 4, budgetFraction: 1 / 2, goldReserveFields: 3 },
    garrisonWithdraw: { belowShare: 0.2, takeShare: 0.2 },
    claimGarrisonFraction: 0.5,
  },
};
