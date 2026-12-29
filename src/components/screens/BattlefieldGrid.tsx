import React, { useRef, useState, useEffect } from 'react';
import { GridBattleState, TurnEvent, BattleSide, GridUnit, UnitKind } from '../../game/battleGrid/types';
import { BrawlPlan, adjacentCells, energyFor } from '../../game/battleGrid/engine';
import { cellKey, cellsAt, isBoss, isLarge, isTower, unitCells } from '../../game/battleGrid/footprint';
import { useT } from '../../i18n';
import { useSettings } from '../../utils/settingsStore';
import { useHeroMotion } from '../board/MapHero';
import { CARAVAN_EMOJI, HORDE_EMOJI } from '../../utils/formatArmy';
import { playerColorKey, playerOptions } from '../../game/PlayerOptions';
import '../../styles/BattlefieldGrid.css';

type AnimPhase = 'idle' | 'attack-defend' | 'impact' | 'outcome';

/** A whole-side emoji override, or one per unit kind. */
export type SideIcon = string | Partial<Record<UnitKind, string>>;

interface BattlefieldGridProps {
  battle: GridBattleState;
  lastEvents: TurnEvent[];
  season?: string;
  /** Only supplied during an animated move, never for a manual placement snap. */
  movingFrom?: readonly GridUnit[];
  resolvedHp?: ReadonlyMap<string, number>;
  /** Playback uses the engine's existing attack, impact and outcome timings. */
  animPhase?: AnimPhase;
  /** Mode-specific icon override for a whole side (🐉 dragon, 🧟‍♀️ zombies,
   * etc) in place of the normal rider/militia emoji — mirrors the old duel
   * screen's per-mode grid icons (BattleScreen decides which mode maps to
   * which side; this component just renders it). Pass a per-kind map
   * instead of a string to skin each tier separately — ambushers and rogue
   * hordes are 👹 on foot and 🦬 mounted, caravan guards 🥷 and 🐫 (see
   * utils/formatArmy's HORDE_EMOJI/CARAVAN_EMOJI, which the announcement
   * screens share). */
  attackerIcon?: SideIcon;
  defenderIcon?: SideIcon;
  /** Player color key (e.g. 'red', matching Player.image/getPlayerImageSrc)
   * for that side's battle sprite --
   * only used where artFor falls through to a plain militia/rider unit,
   * i.e. wherever attackerIcon/defenderIcon didn't already override that
   * side's icon entirely (dragon/caravan/ambush/rogue modes). Omit for an
   * NPC/wild garrison with no real owner to use neutral grey. */
  attackerColor?: string;
  defenderColor?: string;
  /** That side's militia show as footmen if its player is a Knight. */
  attackerKnight?: boolean;
  defenderKnight?: boolean;
  /** When set, this side is being manually controlled: a shadow layer of
   * draggable "twin" units appears over that side's units and the caller is
   * handed the chosen destinations via onManualComplete once every unit is
   * placed. */
  manualSide?: BattleSide;
  /** Whether the human has manual control toggled on for this battle at all
   * (not just this round's active side, see manualSide) -- units only get
   * their per-side colored glow while this is on; auto-played battles stay
   * glow-free. */
  manualControl?: boolean;
  /** Called when the human finishes placing: `plan` is the destination per
   * unit, and `attacks` maps a unit to the specific enemy it was pointed at.
   * Any unit not in `attacks` — including one that simply moved and ended up
   * adjacent to an enemy, or one left untouched — auto-attacks like an AI
   * unit would; there's no way to opt out of attacking. */
  onManualComplete?: (plan: BrawlPlan, attacks: Record<string, string>) => void;
  /** Suppress the unit slide transition for one commit — used to snap the real
   * units straight to where the twins already showed them, instead of
   * re-animating the moves the player just made. */
  instant?: boolean;
  /** Buttons shown first in the controls row (finish-now). */
  leadControls?: React.ReactNode;
  /** Buttons shown between Undo and Finish in the controls row (the escape
   * button). */
  midControls?: React.ReactNode;
  /** Always-visible buttons shown in the controls row after Finish
   * (step-by-step). */
  extraControls?: React.ReactNode;
}

const fighterColors = new Set(playerOptions.map((option) => option.image));
function fighterSheet(color?: string) {
  const key = playerColorKey(color ?? 'grey');
  return `url(assets/sprites/battle-${fighterColors.has(key) ? key : 'grey'}.webp)`;
}

// NPCs share the same combat tiers as the players. Keep the announcement
// symbols as skin selectors so ambushes and garrison raids stay in sync.
const encounterArt = new Map([
  [HORDE_EMOJI.militia, 'brigand'],
  [HORDE_EMOJI.riders, 'bison'],
  [CARAVAN_EMOJI.militia, 'guard'],
  [CARAVAN_EMOJI.riders, 'camel'],
  ['🧟‍♀️', 'zombie'],
  ['🐉', 'dragon'],
]);

/** Placement chosen this manual turn: the destination cell, plus (for a drop
 * onto an adjacent enemy) the enemy that unit means to attack. */
interface Placement {
  col: number;
  row: number;
  attackTargetId: string | null;
}

const colShiftFor = (row: number) => (row % 2 === 0 ? 0.5 : 0);

const xOf = (unit: GridUnit) => unit.col + colShiftFor(unit.row);

// Use the board's painted atlases. Persisted obstacle symbols still identify
// the terrain, and never enter the movement or damage calculations here.
const scenery: Record<string, string> = {
  '⛰️': 'stone', '🌲': 'pine', '🌳': 'oak', '🌵': 'brush', '🕳️': 'pool',
};

function treeline(edge: 'near' | 'far', cols: number) {
  const pattern = edge === 'far'
    ? ['pine', 'oak', 'brush', 'stone', 'tuft', 'brush', 'oak', 'pine']
    : ['brush', 'stone', 'tuft', 'brush', 'tuft', 'stone', 'brush', 'oak'];
  return (
    <div className={`bfg-edge bfg-edge-${edge}`} aria-hidden>
      {Array.from({ length: cols + 3 }, (_, i) => (
        <span key={i} className={`bfg-art bfg-${pattern[i % pattern.length]}`} />
      ))}
    </div>
  );
}

// Pointy-top hex geometry, kept in sync with BattlefieldGrid.css's
// --bfg-cell-h / --bfg-row: the hex box is taller than the horizontal pitch,
// and rows step down by 3/4 of that height so hexes tessellate.
const HEX_H_FACTOR = 1.1547; // hex box height / --bfg-cell (2/√3)
const HEX_ROW_FACTOR = 0.866; // row vertical pitch / --bfg-cell (√3/2)
// .bfg-grid's own `gap` (BattlefieldGrid.css) -- a real CSS grid, so every
// column/row step is one of these wider than --bfg-cell/--bfg-row alone.
const GRID_GAP_PX = 2;

// The rooftop archer's height above the centre of the tower's top cell, in cells.
const ARCHER_RISE = 0.24;

// Below this much pointer travel, a release counts as a click (select for
// swap) rather than a drag (resolve as a drop) -- see the twin's onPointerUp.
const CLICK_MOVE_THRESHOLD_PX = 8;

/** Real units and drag previews use the same anchored HP and energy bars. */
const UnitBars: React.FC<{ unit: GridUnit }> = ({ unit }) => {
  const hpPct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
  const energyPct = Math.max(0, Math.round((unit.energy / energyFor(unit.kind)) * 100));
  return (
    <span className="bfg-unit-bars">
      <span className="bfg-unit-hp">
        <span className="bfg-unit-hp-fill" style={{ width: `${hpPct}%` }} />
      </span>
      {!isTower(unit.kind) && (
        <span className="bfg-unit-energy">
          <span className="bfg-unit-energy-fill" style={{ width: `${energyPct}%` }} />
        </span>
      )}
    </span>
  );
};

export const BattlefieldGrid: React.FC<BattlefieldGridProps> = ({
  battle,
  lastEvents,
  animPhase = 'idle',
  season = 'summer',
  resolvedHp,
  movingFrom,
  attackerIcon,
  defenderIcon,
  attackerColor,
  defenderColor,
  attackerKnight,
  defenderKnight,
  manualSide,
  manualControl = false,
  onManualComplete,
  instant = false,
  leadControls,
  midControls,
  extraControls,
}) => {
  const t = useT();
  const animate = useHeroMotion(useSettings().heroMotion);
  const { cols, rows, units } = battle;
  const arenaRef = useRef<HTMLDivElement>(null);
  // ── Manual (drag) state ──
  const [placements, setPlacements] = useState<Record<string, Placement>>({});
  // Synchronously-updated mirror of `placements` — occupancy checks read this
  // so a unit dropped right after another one still sees that other unit's
  // just-committed cell (the render-closure `placements` can lag a drop).
  const placementsRef = useRef<Record<string, Placement>>({});
  const commitPlacements = (next: Record<string, Placement>) => {
    placementsRef.current = next;
    setPlacements(next);
  };

  const [drag, setDrag] = useState<{ unitId: string; x: number; y: number } | null>(null);
  // Where a drag started, to tell a real drag from a plain click on release
  // (see the swap gesture below) -- pointermove already updates `drag`
  // itself to the live position, so the start point needs its own ref.
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  // Click-to-swap: click one of your own units, then click an adjacent
  // friendly one to trade their places -- replaces the old "click = hold in
  // place" gesture (holding in place is still reachable by dragging a unit
  // out and releasing it back on itself). Cleared on a new manual turn, on
  // clicking the same unit again, or once either half of a pair is placed
  // some other way.
  const [selectedForSwap, setSelectedForSwap] = useState<string | null>(null);

  // Brawl: clicking a unit (typically an enemy — a friendly unit's real cell
  // sits under its drag twin during your own placement turn, so only enemies
  // are actually reachable then) shows its remaining HP as a number under it
  // for 1s, or until a different unit is clicked, whichever comes first.
  const [hpRevealId, setHpRevealId] = useState<string | null>(null);
  const hpRevealTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const revealHp = (unitId: string) => {
    clearTimeout(hpRevealTimerRef.current);
    setHpRevealId(unitId);
    hpRevealTimerRef.current = setTimeout(() => setHpRevealId(null), 1000);
  };

  useEffect(() => () => clearTimeout(hpRevealTimerRef.current), []);
  // One batch per user action, so Undo can step back through one action at a
  // time — a plain placement is a 1-entry batch, a swap is 2 (both halves
  // revert together, or a swap could undo into an inconsistent state with
  // both units pointing at the same cell).
  const [undoStack, setUndoStack] = useState<{ unitId: string; prev: Placement | undefined }[][]>([]);
  const completedRef = useRef(false);

  // A fresh manual turn (new side, or a new round) clears any prior placements.
  useEffect(() => {
    commitPlacements({});
    setDrag(null);
    setUndoStack([]);
    setSelectedForSwap(null);
    completedRef.current = false;
  }, [manualSide, battle.turn]);

  const sideUnits = manualSide ? units.filter((u) => u.side === manualSide && u.hp > 0 && !isTower(u.kind)) : [];
  const enemies = manualSide ? units.filter((u) => u.side !== manualSide && u.hp > 0) : [];

  // Once every one of this side's units has a placement, hand the plan back.
  useEffect(() => {
    if (!manualSide || completedRef.current) return;
    if (sideUnits.length === 0) return;
    if (!sideUnits.every((u) => placements[u.id])) return;
    completedRef.current = true;
    const plan: BrawlPlan = {};
    const attacks: Record<string, string> = {};
    for (const u of sideUnits) {
      const pl = placements[u.id];
      plan[u.id] = { col: pl.col, row: pl.row };
      if (pl.attackTargetId) attacks[u.id] = pl.attackTargetId;
    }

    onManualComplete?.(plan, attacks);
  }, [placements, manualSide]);

  const cellAndRect = () => {
    const el = arenaRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    // Backs --bfg-cell out of the measured width (which includes cols-1
    // gaps), then adds one gap back per step for colStep/rowStep -- see
    // cellStyle()'s matching formula.
    const cell = (rect.width - (cols - 1) * GRID_GAP_PX) / cols;
    const colStep = cell + GRID_GAP_PX;
    const rowStep = cell * HEX_ROW_FACTOR + GRID_GAP_PX;
    return { rect, cell, colStep, rowStep, cellH: cell * HEX_H_FACTOR };
  };

  // The unit's final cell this turn — its placement if set, else where it
  // stands. Enemies don't move during this side's turn.
  const finalCellOf = (u: GridUnit): { col: number; row: number } => {
    if (manualSide && u.side === manualSide) {
      const pl = placementsRef.current[u.id];
      if (pl) return { col: pl.col, row: pl.row };
    }

    return { col: u.col, row: u.row };
  };

  // Would this final cell already be occupied by some other living unit, or
  // is it impassable terrain? The auto-played engine (engine.ts's own
  // obstacleKeySet) already keeps units off obstacles everywhere -- this is
  // the equivalent guard for manual placement (drag AND click-to-move both
  // route through resolveDrop below, which calls this), which had none.
  const cellTaken = (col: number, row: number, exceptId: string): boolean =>
    battle.obstacles.some((o) => o.col === col && o.row === row) ||
    units.some((u) => {
      if (u.hp <= 0 || u.id === exceptId) return false;
      return unitCells({ kind: u.kind, ...finalCellOf(u) }).some((c) => c.col === col && c.row === row);
    });

  /** Either a normal one-unit placement, or a swap with another unplaced
   * friendly unit whose cell was dropped onto. */
  type DropResult = { kind: 'placement'; pl: Placement } | { kind: 'swap'; otherId: string };

  // On drop (real drags only — a near-zero-movement release never reaches
  // here, see the click-to-swap branch below), snap to whichever hex
  // neighbour is nearest the pointer and classify it: an adjacent enemy =
  // attack; an adjacent cell held by an unplaced friendly unit = swap with
  // that unit; an adjacent empty cell = move; anything else (occupied some
  // other way) = invalid. The unit's own cell isn't a candidate — dropping
  // on yourself is a no-op now (see the click threshold), and leaving it in
  // the running would win any drop released near the middle, since it's
  // always closer to home than to a neighbour.
  // `maxDist` (px) bounds how far the pointer may sit from the chosen
  // neighbour's centre. A drag leaves it unset -- a release anywhere is a
  // deliberate drop, so the nearest neighbour always wins. A click passes
  // one, since clicking blank space across the board must not teleport the
  // selected unit to whichever neighbour happened to be least far away.
  const resolveDrop = (
    clientX: number,
    clientY: number,
    unit: GridUnit,
    maxDist?: number
  ): DropResult | null => {
    const cr = cellAndRect();
    if (!cr) return null;
    const { rect, cell, colStep, rowStep, cellH } = cr;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const origin = { col: unit.col, row: unit.row };

    const cells = adjacentCells(origin.col, origin.row, cols, rows);
    let target = origin;
    let bestD = Infinity;
    for (const c of cells) {
      const cx = (c.col + colShiftFor(c.row)) * colStep + cell / 2;
      const cy = c.row * rowStep + cellH / 2;
      const d = (cx - px) ** 2 + (cy - py) ** 2;
      if (d < bestD) {
        bestD = d;
        target = c;
      }
    }

    if (maxDist !== undefined && bestD > maxDist * maxDist) return null;

    const enemyAt = enemies.find((e) => unitCells(e).some((c) => c.col === target.col && c.row === target.row));
    if (enemyAt) return { kind: 'placement', pl: { col: origin.col, row: origin.row, attackTargetId: enemyAt.id } }; // attack
    const friendAt = sideUnits.find(
      (f) => f.id !== unit.id && !placementsRef.current[f.id] && f.col === target.col && f.row === target.row
    );
    if (friendAt) return { kind: 'swap', otherId: friendAt.id }; // dropped onto a friendly unit — swap
    if (cellTaken(target.col, target.row, unit.id)) return null; // occupied some other way — don't place
    return { kind: 'placement', pl: { col: target.col, row: target.row, attackTargetId: null } }; // move
  };

  const place = (unit: GridUnit, pl: Placement) => {
    // Hard guard: a *move* may never land on a cell another unit will occupy
    // (an attack/stay keeps the unit on its own cell, so it's always fine).
    const isMove = !pl.attackTargetId && !(pl.col === unit.col && pl.row === unit.row);
    if (isMove && cellTaken(pl.col, pl.row, unit.id)) return;
    // Capture the previous placement *before* committing — commitPlacements
    // mutates placementsRef synchronously, so reading it inside the (deferred)
    // setUndoStack updater would see the new value instead of the old one.
    const prev = placementsRef.current[unit.id];
    setUndoStack((s) => [...s, [{ unitId: unit.id, prev }]]);
    commitPlacements({ ...placementsRef.current, [unit.id]: pl });
    completedRef.current = false;
    // A unit placed some other way (dragged instead of swapped) can't still
    // be the pending half of a click-to-swap pair.
    setSelectedForSwap((s) => (s === unit.id ? null : s));
  };

  const isHexAdjacent = (a: { col: number; row: number }, b: { col: number; row: number }): boolean =>
    adjacentCells(a.col, a.row, cols, rows).some((c) => c.col === b.col && c.row === b.row);

  // Click-to-swap: commits both units' placements in one update (rather than
  // two calls to `place`) so neither is ever transiently "in the way" of the
  // other under the normal friendly-occupied guard -- a swap is valid by
  // construction, each vacating exactly the cell the other enters. Recorded
  // as a single 2-entry undo batch, so Undo reverts both halves together.
  const performSwap = (a: GridUnit, b: GridUnit) => {
    if (placementsRef.current[a.id] || placementsRef.current[b.id]) return;
    const plA: Placement = { col: b.col, row: b.row, attackTargetId: null };
    const plB: Placement = { col: a.col, row: a.row, attackTargetId: null };
    // Read the previous placements HERE, not inside the setUndoStack updater:
    // that updater runs on a later render, by which point commitPlacements
    // below has already mutated placementsRef synchronously, so it would
    // record the brand-new placements as the "previous" ones. Undo then
    // restored the swap it was meant to revert, leaving both units placed and
    // therefore locked out of any further interaction. Same reason place()
    // captures `prev` up front.
    const prevA = placementsRef.current[a.id];
    const prevB = placementsRef.current[b.id];
    setUndoStack((s) => [...s, [{ unitId: a.id, prev: prevA }, { unitId: b.id, prev: prevB }]]);
    commitPlacements({ ...placementsRef.current, [a.id]: plA, [b.id]: plB });
    completedRef.current = false;
  };

  /**
   * Click-to-move, the drag-free alternative: with a unit selected (the
   * same single click that arms a swap), clicking one of its empty
   * neighbours walks it there.
   *
   * Only empty cells are handled here. A click that lands on a unit or on a
   * twin belongs to that element's own handler -- the twin's click-to-swap,
   * or a real unit's HP reveal -- so this bails out rather than racing them
   * for the same gesture.
   */
  const handleArenaClick = (e: React.MouseEvent) => {
    if (!manualSide || !selectedForSwap) return;
    if ((e.target as Element).closest?.('.bfg-twin, .bfg-unit')) return;

    const unit = sideUnits.find((u) => u.id === selectedForSwap);
    if (!unit || placementsRef.current[unit.id]) return;

    const cr = cellAndRect();
    if (!cr) return;
    // Within a cell's own footprint of the neighbour's centre -- a little
    // past its edge, so a slightly-off tap still lands.
    const result = resolveDrop(e.clientX, e.clientY, unit, cr.cell * 0.6);
    if (result?.kind !== 'placement' || result.pl.attackTargetId) return;

    place(unit, result.pl);
  };

  // Undo only the most recent action — restore every unit in that batch to
  // whatever it was before (its earlier placement, or un-placed).
  const undo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    const next = { ...placementsRef.current };
    for (const entry of last) {
      if (entry.prev) next[entry.unitId] = entry.prev;
      else delete next[entry.unitId];
    }

    commitPlacements(next);
    setUndoStack((s) => s.slice(0, -1));
    setSelectedForSwap(null);
    completedRef.current = false;
  };

  // Finish the turn now: placed units keep their placement, un-placed ones stay
  // put.
  const finishTurn = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    const plan: BrawlPlan = {};
    const attacks: Record<string, string> = {};
    for (const u of sideUnits) {
      const pl = placementsRef.current[u.id];
      plan[u.id] = pl ? { col: pl.col, row: pl.row } : { col: u.col, row: u.row };
      if (pl?.attackTargetId) attacks[u.id] = pl.attackTargetId;
    }

    onManualComplete?.(plan, attacks);
  };

  // The target position determines the lunge, including attacks from behind.
  // Never move the interactive hex or its health bars.
  const attacks = new Map<string, GridUnit>();
  // The boss can strike multiple units in one beat. Save every destination
  // for the fire volley, while using a single facing for the body.
  const flames: { from: GridUnit; to: GridUnit }[] = [];
  const impacts = new Map<string, 'impact' | 'critical'>();
  const outcomes = new Map<string, 'wound' | 'block' | 'fire' | 'death'>();
  const origins = new Map(movingFrom?.map((u) => [u.id, u]));
  const incoming = new Map<string, GridUnit>();
  if (animPhase !== 'idle') {
    const byId = new Map(units.map((u) => [u.id, u]));
    for (const e of lastEvents) {
      if (e.type !== 'attack' || !e.targetId) continue;
      const target = byId.get(e.targetId);
      if (target) attacks.set(e.unitId, target);
      const source = byId.get(e.unitId);
      if (animate && animPhase === 'attack-defend' && source && isBoss(source.kind) && target) {
        flames.push({ from: source, to: target });
      }

      if (source && !incoming.has(e.targetId)) incoming.set(e.targetId, source);
      if (e.critical || !impacts.has(e.targetId)) {
        impacts.set(e.targetId, e.critical ? 'critical' : 'impact');
      }

      outcomes.set(e.targetId, 'wound');
    }

    for (const e of lastEvents) if (e.type === 'block') outcomes.set(e.unitId, 'block');
    for (const e of lastEvents) {
      if (e.type === 'ignite') outcomes.set(e.unitId, 'fire');
    }

    for (const e of lastEvents) if (e.type === 'death') outcomes.set(e.unitId, 'death');
  }

  // Show reachable empty hexes when selecting or dragging, using the same
  // occupancy check as the drop handler.
  const selected = sideUnits.find((u) => u.id === (drag?.unitId ?? selectedForSwap));
  const reachable = new Set(
    selected
      ? adjacentCells(selected.col, selected.row, cols, rows)
          .filter((c) => !cellTaken(c.col, c.row, selected.id))
          .map(cellKey)
      : []
  );
  const blocked = new Set(battle.obstacles.map(cellKey));

  const sheets = { attacker: fighterSheet(attackerColor), defender: fighterSheet(defenderColor) };
  const artFor = (u: GridUnit): React.ReactNode => {
    const icon = u.side === 'attacker' ? attackerIcon : defenderIcon;
    const override = typeof icon === 'string' ? (isTower(u.kind) ? undefined : icon) : icon?.[u.kind];
    const sideColor = u.side === 'attacker' ? attackerColor : defenderColor;
    const sideKnight = u.side === 'attacker' ? attackerKnight : defenderKnight;
    if (isTower(u.kind)) {
      const owner = playerOptions.find((o) => o.image === playerColorKey(sideColor ?? ''));
      return (
        <span className="bfg-tower-art">
          <span className="bfg-fighter bfg-archer" role="img" aria-label="tower" />
          <span className="bfg-tower-shield" style={{ backgroundColor: owner?.color ?? '#999' }} />
          {u.burning && <span className="bfg-tower-fire">🔥</span>}
        </span>
      );
    }

    // The icon wins over the kind: rebels are zombies in the engine. The simulator supplies no icons.
    const creature = isBoss(u.kind) ? 'boss'
      : (override && encounterArt.get(override)) ??
        (u.kind === 'dragon' || u.kind === 'zombie' ? u.kind : undefined);
    if (creature) {
      const wings = creature === 'dragon' || creature === 'boss';
      return (
        <span
          className={`bfg-fighter bfg-${creature}`}
          style={wings ? { '--wing-delay': `-${(u.stableIndex * 317) % 2100}ms` } as React.CSSProperties : undefined}
          role="img"
          aria-label={creature === 'boss' ? 'dragon boss' : creature}
        />
      );
    }

    if (override) return override;
    if (u.kind === 'militia' || u.kind === 'rider') {
      const kind = u.kind === 'rider' ? 'rider' : sideKnight ? 'footman' : 'militia';
      return (
        <span
          className={`bfg-fighter bfg-${kind}`}
          style={{ backgroundImage: sheets[u.side] }}
          role="img"
          aria-label={kind}
        />
      );
    }

    return null;
  };

  // Original-unit opacity while its own side is being manually controlled: a
  // unit that's moved is gone from its old cell (0); one that's staying to
  // attack lingers dimmed. While dragging, keep a ghost at the starting cell.
  const originalOpacity = (u: GridUnit): number | undefined => {
    if (!manualSide || u.side !== manualSide || isTower(u.kind)) return undefined;
    const pl = placements[u.id];
    if (!pl) return drag?.unitId === u.id ? 0.45 : 0;
    return pl.attackTargetId ? 0.7 : 0;
  };

  // .bfg-grid's own cells land one GRID_GAP_PX apart beyond --bfg-cell/
  // --bfg-row (its CSS `gap`), so obstacles/units have to step by that much
  // too to land on the same hex the grid itself rendered there.
  const cellStyle = (col: number, row: number): React.CSSProperties => ({
    left: `calc((${col} + ${colShiftFor(row)}) * (var(--bfg-cell) + ${GRID_GAP_PX}px))`,
    top: `calc(${row} * (var(--bfg-row) + ${GRID_GAP_PX}px))`,
  });

  // A large unit's box: the three rows and columns around its centre cell.
  const largeStyle = (col: number, row: number): React.CSSProperties => ({
    left: `calc(${col - 1 + (row % 2 === 0 ? 0.5 : 0)} * (var(--bfg-cell) + ${GRID_GAP_PX}px))`,
    top: `calc(${row - 1} * (var(--bfg-row) + ${GRID_GAP_PX}px))`,
  });
  // A tower's box: its top cell's row and the two-cell base below it.
  const towerStyle = (col: number, row: number): React.CSSProperties => {
    const base = cellsAt('tower', { col, row })[1];
    return { left: cellStyle(base.col, base.row).left, top: cellStyle(col, row).top };
  };

  const styleFor = (u: GridUnit) => (isLarge(u.kind) ? largeStyle : isTower(u.kind) ? towerStyle : cellStyle)(u.col, u.row);
  const bossCells = new Set(units.filter((u) => isLarge(u.kind)).flatMap(unitCells).map(cellKey));
  // Drawn first, so the one-cell units around a large one stay on top of it.
  const multiCell = (u: GridUnit) => Number(isLarge(u.kind) || isTower(u.kind));
  const drawnUnits = [...units].sort((a, b) => multiCell(b) - multiCell(a));

  const archers = animPhase === 'attack-defend' ? units.filter((u) => isTower(u.kind) && attacks.has(u.id)) : [];
  const shotStyle = (from: GridUnit, to: GridUnit): React.CSSProperties => {
    const dx = xOf(to) - xOf(from);
    const rowsDown = to.row - from.row;
    const boss = isBoss(from.kind);
    const aim = attacks.get(from.id) ?? to;
    const direction = Math.sign(xOf(aim) - xOf(from)) || (from.side === 'attacker' ? 1 : -1);
    // Offset to the mouth or the bow. End at the centre of the target hex.
    const startX = direction * (boss ? 0.94 : 0.32);
    const rise = boss ? 0.67 : ARCHER_RISE;
    return {
      ...cellStyle(from.col, from.row),
      '--start-x': `calc(${startX} * var(--bfg-cell))`,
      '--rise': `calc(${-rise} * var(--bfg-cell))`,
      '--fly-x': `calc(${dx} * (var(--bfg-cell) + ${GRID_GAP_PX}px))`,
      '--fly-y': `calc(${rowsDown} * (var(--bfg-row) + ${GRID_GAP_PX}px))`,
      '--aim': `${Math.atan2(rowsDown * HEX_ROW_FACTOR + rise, dx - startX)}rad`,
    } as React.CSSProperties;
  };

  const enemiesById = new Map(enemies.map((e) => [e.id, e]));
  // The enemy's cell facing the attacker, so marks on a large one spread around it.
  const attackMarkCell = (u: GridUnit, enemy: GridUnit) =>
    unitCells(enemy).find((c) => isHexAdjacent(u, c)) ?? enemy;

  return (
    <>
    <div data-season={season} data-animate={animate || undefined} className={'bfg-battlefield' + (instant ? ' bfg-instant' : '') + (manualControl ? ' bfg-manual-mode' : '')}>
      <div className="bfg-corridor">
      {treeline('far', cols)}
      <div className="bfg-arena" ref={arenaRef} onClick={handleArenaClick}>
        <div
          className="bfg-grid"
          style={{ gridTemplateColumns: `repeat(${cols}, var(--bfg-cell))`, gridTemplateRows: `repeat(${rows}, var(--bfg-row))` }}
        >
          {Array.from({ length: cols * rows }, (_, i) => {
            const row = Math.floor(i / cols);
            const key = `${i % cols},${row}`;
            return (
              <svg
                key={i}
                className={
                  'bfg-cell' +
                  (row % 2 === 0 ? ' bfg-cell-shifted' : '') +
                  (blocked.has(key) ? ' bfg-cell-blocked' : '') +
                  (reachable.has(key) ? ' bfg-cell-open' : '') +
                  (bossCells.has(key) ? ' bfg-cell-boss' : '')
                }
                viewBox="0 0 100 115.47"
                preserveAspectRatio="none"
              >
                <polygon
                  className="bfg-cell-hex"
                  points="50,0 100,28.87 100,86.6 50,115.47 0,86.6 0,28.87"
                />
              </svg>
            );
          })}
        </div>
        <div className="bfg-obstacles">
          {battle.obstacles.map((o) => (
            <div
              key={`obs-${o.col}-${o.row}`}
              className="bfg-obstacle"
              style={cellStyle(o.col, o.row)}
            >
              <span className={`bfg-art bfg-${scenery[o.emoji] ?? 'stone'}`} />
            </div>
          ))}
        </div>
        <div className="bfg-units">
          {drawnUnits.map((u) => {
            const op = originalOpacity(u);
            const boss = isBoss(u.kind);
            const target = attacks.get(u.id);
            const from = origins.get(u.id);
            const walking = !instant && from && (from.col !== u.col || from.row !== u.row);
            const opponent = target ?? incoming.get(u.id);
            const facing = opponent ? xOf(opponent) - xOf(u) : walking ? xOf(u) - xOf(from) : 0;
            const effect = animPhase === 'attack-defend' && target ? 'strike'
              : animPhase === 'impact' ? impacts.get(u.id)
              : animPhase === 'outcome' ? outcomes.get(u.id) : undefined;
            const dx = target ? xOf(target) - xOf(u) : 0;
            const dy = target ? (target.row - u.row) * HEX_ROW_FACTOR : 0;
            const distance = Math.hypot(dx, dy) || 1;
            const lunge = effect === 'strike' && !isTower(u.kind) ? {
              '--strike-x': `${(dx / distance) * 0.28}`,
              '--strike-y': `${(dy / distance) * 0.28}`,
            } as React.CSSProperties : undefined;
            const loss = u.hp - (resolvedHp?.get(u.id) ?? u.hp);
            return (
              <div
                key={u.id}
                className={
                  'bfg-unit bfg-unit-' + u.side +
                  (isLarge(u.kind) ? ' bfg-unit-large' : '') + (isTower(u.kind) ? ' bfg-unit-tower' : '')
                }
                style={{
                  ...styleFor(u),
                  ...(op !== undefined ? { opacity: op } : {}),
                  // A unit moved out this turn is invisible but stays
                  // mounted here (its twin now stands at the destination) --
                  // without this it would silently eat clicks aimed at the
                  // now-empty cell it left (the arena's click-to-move never
                  // sees them land, see handleArenaClick's .bfg-unit guard).
                  ...(op === 0 ? { pointerEvents: 'none' } : {}),
                }}
                title={`${u.kind} ${u.hp}/${u.maxHp} hp, ${u.energy}/${energyFor(u.kind)} energy`}
                onClick={() => revealHp(u.id)}
              >
                <span
                  className="bfg-unit-emoji"
                  data-effect={effect}
                  data-walking={walking || undefined}
                  data-facing={facing ? (facing < 0 ? 'left' : 'right') : undefined}
                  style={lunge}
                >
                  {artFor(u)}
                </span>
                {effect === 'wound' && loss > 0 && <span className="bfg-loss">−{loss}</span>}
                {effect === 'block' && <span className="bfg-result">🛡️</span>}
                {effect === 'fire' && <span className="bfg-result">🔥</span>}
                {effect === 'death' && <span className="bfg-result">☠️</span>}
                <UnitBars unit={u} />
                {(boss || hpRevealId === u.id) && (
                  <span className="bfg-unit-hp-label">{Math.max(0, u.hp)}/{u.maxHp}</span>
                )}
              </div>
            );
          })}
        </div>

        {archers.map((u) => (
          <div key={`arrow-${u.id}`} className="bfg-arrow" style={shotStyle(u, attacks.get(u.id)!)} aria-hidden>
            <svg viewBox="0 0 60 16">
              <path className="bfg-arrow-shaft" d="M6 8H50" />
              <path className="bfg-arrow-feathers" d="M1 2L10 2L15 8L10 14L1 14L6 8Z" />
              <path className="bfg-arrow-head" d="M45 2L59 8L45 14L48 8Z" />
            </svg>
          </div>
        ))}

        {flames.map(({ from, to }) => (
          <div key={`fire-${from.id}-${to.id}`} className="bfg-arrow bfg-breath" style={shotStyle(from, to)} aria-hidden>
            <svg viewBox="0 0 64 28">
              <path fill="#ed4309" d="M0 5Q15 6 22 11L16 1Q36 9 44 3C67 -2 70 28 44 26L15 25L27 19Q9 15 0 5Z" />
              <path fill="#ffb416" d="M12 9L34 14L29 6Q61 2 60 15Q57 26 26 22L37 19Z" />
              <path fill="#fff9b4" d="M30 13Q56 5 56 15Q54 21 41 18Z" />
            </svg>
          </div>
        ))}

        {/* ── Manual control: ⚔️ marks on attacked enemies + draggable twins ── */}
        {manualSide && (
          <div className="bfg-shadow">
            {sideUnits.map((u) => {
              const pl = placements[u.id];
              if (!pl?.attackTargetId) return null;
              const enemy = enemiesById.get(pl.attackTargetId);
              if (!enemy) return null;
              const markAt = attackMarkCell(u, enemy);
              return (
                <div key={`atk-${u.id}`} className="bfg-attack-mark" style={cellStyle(markAt.col, markAt.row)}>
                  ⚔️
                </div>
              );
            })}
            {sideUnits.map((u) => {
              const pl = placements[u.id];
              const isDragging = drag?.unitId === u.id;
              const isSelected = !pl && selectedForSwap === u.id;

              // Where the twin sits and how it looks: dragging follows the
              // pointer; selected (awaiting a swap partner) glows blue in
              // place; placed-by-move sits at its destination (0.7, no glow);
              // placed-by-attack is invisible (the ⚔️ mark stands in);
              // un-placed sits on the original with a yellow glow.
              let style: React.CSSProperties;
              let cls = 'bfg-twin bfg-unit-' + u.side;
              if (isDragging) {
                const cr = cellAndRect();
                const left = drag!.x - (cr?.rect.left ?? 0) - (cr?.cell ?? 0) / 2;
                const top = drag!.y - (cr?.rect.top ?? 0) - (cr?.cellH ?? 0) / 2;
                style = { left: `${left}px`, top: `${top}px` };
                cls += ' bfg-twin-dragging';
              } else if (pl?.attackTargetId) {
                style = { ...cellStyle(pl.col, pl.row), opacity: 0 };
              } else if (pl) {
                style = { ...cellStyle(pl.col, pl.row), opacity: 0.7 };
                cls += ' bfg-twin-placed';
              } else {
                style = cellStyle(u.col, u.row);
                cls += ' bfg-twin-active';
                if (isSelected) cls += ' bfg-twin-selected';
              }

              return (
                <div
                  key={`twin-${u.id}`}
                  className={cls}
                  style={style}
                  onPointerDown={(e) => {
                    // Once a unit has been placed this turn it's locked in — no
                    // re-dragging until the next turn (use Undo to free it).
                    if (pl) return;
                    e.preventDefault();
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                    dragStartRef.current = { x: e.clientX, y: e.clientY };
                    setDrag({ unitId: u.id, x: e.clientX, y: e.clientY });
                  }}
                  onPointerCancel={() => {
                    dragStartRef.current = null;
                    setDrag(null);
                  }}
                  onPointerMove={(e) => {
                    if (drag?.unitId === u.id) setDrag({ unitId: u.id, x: e.clientX, y: e.clientY });
                  }}
                  onPointerUp={(e) => {
                    if (drag?.unitId !== u.id) return;
                    const start = dragStartRef.current;
                    dragStartRef.current = null;
                    setDrag(null);

                    // A near-zero-movement release is a click, not a drag:
                    // click-to-swap instead of resolving it as a drop.
                    const moved = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : Infinity;
                    if (moved < CLICK_MOVE_THRESHOLD_PX) {
                      if (selectedForSwap === u.id) {
                        // Hex rows overlap vertically by design (see
                        // BattlefieldGrid.css's row-step comment), so a tap
                        // aimed at a diagonal neighbour can still land inside
                        // this unit's own (already-selected) twin instead of
                        // reaching the arena's click-to-move handler. Try
                        // resolving it as a move to wherever it actually
                        // landed first; only deselect if that really is this
                        // unit's own cell.
                        const cr = cellAndRect();
                        const result = cr ? resolveDrop(e.clientX, e.clientY, u, cr.cell * 0.6) : null;
                        if (
                          result?.kind === 'placement' &&
                          !result.pl.attackTargetId &&
                          (result.pl.col !== u.col || result.pl.row !== u.row)
                        ) {
                          place(u, result.pl);
                          return;
                        }

                        setSelectedForSwap(null); // clicked the same unit again — deselect
                        return;
                      }

                      if (selectedForSwap) {
                        const other = sideUnits.find((s) => s.id === selectedForSwap);
                        if (other && !placementsRef.current[other.id] && isHexAdjacent(u, other)) {
                          performSwap(u, other);
                          setSelectedForSwap(null);
                          return;
                        }
                      }

                      setSelectedForSwap(u.id); // select this one, awaiting an adjacent partner click
                      return;
                    }

                    const result = resolveDrop(e.clientX, e.clientY, u);
                    if (!result) return;
                    if (result.kind === 'swap') {
                      const other = sideUnits.find((s) => s.id === result.otherId);
                      if (other) performSwap(u, other);
                    } else {
                      place(u, result.pl);
                    }
                  }}
                >
                  <span className="bfg-unit-emoji">{artFor(u)}</span>
                  <UnitBars unit={u} />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {treeline('near', cols)}
      </div>
    </div>

    {/* Undo/Finish stay in the DOM through the whole battle (not just the
        manual turn) so the battlefield doesn't shift when they appear --
        hidden and disabled while it isn't the human's turn to place. */}
    <div className="bfg-manual-controls">
      {leadControls}
      <div
        className={
          'shield-button-container' +
          (!manualSide || undoStack.length === 0 ? ' shield-button-container--disabled' : '') +
          (manualSide ? '' : ' bfg-manual-btn--hidden')
        }
        title={t('battleScreen.brawlUndo')}
      >
        <button className="shield-button" onClick={undo} disabled={!manualSide || undoStack.length === 0}>
          ⬅️
        </button>
      </div>
      {midControls}
      <div
        className={'shield-button-container' + (manualSide ? '' : ' bfg-manual-btn--hidden')}
        title={t('battleScreen.brawlGo')}
      >
        <button className="shield-button" onClick={finishTurn} disabled={!manualSide}>
          🚩
        </button>
      </div>
      {extraControls}
    </div>
    </>
  );
};
