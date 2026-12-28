export type BattleSide = 'attacker' | 'defender';
export type UnitKind = 'militia' | 'rider' | 'dragon' | 'zombie' | 'dragonBoss' | 'tower';

export interface GridUnit {
  id: string;
  side: BattleSide;
  kind: UnitKind;
  hp: number;
  maxHp: number;
  /** The unit's cell; a large unit's centre (see footprint.ts). */
  col: number;
  row: number;
  /** Fixed at creation — the single source of truth for every tie-break
   * (turn order, target selection, movement candidates), so a battle replays
   * identically given the same RNG sequence. */
  stableIndex: number;
  /** How many turns in a row this unit has just retreated (0 if its most
   * recent turn was anything else — fighting, moving normally, or standing
   * still). Capped at 2 in a row before it's forced to fight instead. */
  retreatStreak: number;
  /** Total times this unit has broken contact to a safe cell (wounded
   * pullback) — a lifetime cap (not consecutive) that guarantees a wounded
   * unit eventually commits to fighting instead of kiting forever. */
  safetyMoves: number;
  /** Turns this unit still may not swap for. Set when it swaps so it sits
   * the next turn out, then ticks back to 0 — stops a pair from trading
   * places every single turn instead of ever fighting. */
  swapCooldown: number;
  /** Stamina for attacking -- set to its kind's max at battle start (see
   * energyFor in engine.ts), spent -1 per attack this unit makes, floored
   * at 0. At 0, this unit's attack roll is cut to
   * ENERGY_DEPLETED_DAMAGE_MULT of what it would otherwise be. Fully
   * restored at the end of any turn this unit neither moved nor
   * attacked. Nothing else (AI decisions, retreat/swap thresholds, etc.)
   * reacts to energy yet -- only the attack roll itself. */
  energy: number;
  /** Per-unit damage-roll override, set only by the battle simulator (see
   * simulate.ts) to give one side a custom range independent of the live
   * kind-based overrides. Undefined for every real-game unit, which keeps
   * the normal kind+getOverrides() lookup exactly as before. */
  dmgMin?: number;
  dmgMax?: number;
  /** A tower set on fire (see TOWER_FIRE_ATTACKERS): loses TOWER_FIRE_DAMAGE every round until it falls. */
  burning?: boolean;
}

export interface BattleObstacle {
  col: number;
  row: number;
  /** One of OBSTACLE_EMOJIS (placement.ts) -- purely cosmetic; every cell
   * of a grouped obstacle shares one. */
  emoji: string;
}

export interface GridBattleState {
  cols: number;
  rows: number;
  /** Units on the field. */
  units: GridUnit[];
  /** Units still waiting off the field, both sides, in entry order -- see
   * deployReinforcements in engine.ts. A side is beaten only once it has
   * none left here and none on the field. */
  reserves: GridUnit[];
  /** Impassable terrain cells, generated once up front (before either army
   * is placed) and fixed for the rest of the battle -- no unit may ever
   * move onto one. See generateObstacles in placement.ts. */
  obstacles: BattleObstacle[];
  turn: number;
  status: 'ongoing' | 'attacker-win' | 'defender-win' | 'tie';
}

/** 'block' fires alongside 'defend' when that defence roll fully absorbed
 * the incoming attack (net damage 0) -- a purely cosmetic event, used only
 * to flash 🛡️ on the units that actually stopped a hit. */
export type TurnEventType = 'move' | 'attack' | 'defend' | 'block' | 'skip' | 'death' | 'ignite' | 'burn';

export interface TurnEvent {
  type: TurnEventType;
  unitId: string;
  side: BattleSide;
  kind: UnitKind;
  targetId?: string;
  from?: { col: number; row: number };
  to?: { col: number; row: number };
  roll?: number;
  damage?: number;
  /** True on the 'attack' event whose hit landed as a critical -- killed its
   * (wounded) target outright, or dealt a boss double damage. See
   * CRITICAL_HIT_CHANCE in engine.ts. */
  critical?: boolean;
  /** True on an 'attack' event that struck its target from behind (from the
   * side of the target's own starting edge). */
  fromBehind?: boolean;
}

export interface TurnResult {
  state: GridBattleState;
  events: TurnEvent[];
}

export interface StepTurnOptions {
  rng?: () => number;
  /** Applied to every damage roll a side's units make this turn:
   * `roll = round(base * (1 + pctBonus) + flatBonus)`. Attack only --
   * defence is an absorption roll now and takes none of these (see
   * defenderAbsorbBonus). The defender side still gets its flat bonus on
   * its own swings, which is what arms an ambushed player's weapons. */
  attackerPctBonus?: number;
  attackerFlatBonus?: number;
  defenderFlatBonus?: number;
  /** Added to the defending side's second-stage absorption roll -- a
   * garrison's tile level (see Tile.getGarrisonAbsorbBonus). Each point
   * soaks 10% more of every incoming hit. */
  defenderAbsorbBonus?: number;
}
