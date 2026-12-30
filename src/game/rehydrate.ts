import type { Battle, PendingAction } from './turn';
import type { MovePlan } from '../actions/movePlan';
import { migrateTurn, LegacyScreen } from './legacyTurn';
import { GameState } from './GameState';
import { Player } from './Player';
import { rehydrateSavedTiles, SavedGameState } from './TileSet';

/**
 * Keys that must never be blitted onto a rehydrated instance, because the
 * class exposes them as accessors rather than plain fields:
 *
 *  - `units` is a getter/setter pair on Player. Assigning it runs the SETTER,
 *    which grants militia -- so a payload carrying `units` would silently
 *    inflate the army on every load.
 *  - the rest are getter-ONLY. Assigning to one throws in strict mode (which
 *    ES modules always are), so a payload carrying them would break the load
 *    outright.
 *
 * Derived fields from older readers are explicitly migrated below. Only
 * the versioned turn is authoritative when both are present.
 */
const NON_ASSIGNABLE = new Set([
  'units',
  'turn',
  'turnVersion',
  'harvest',
  'turnPhase',
  'turnStarted',
  'skippingTurn',
  'gameOver',
  'activePlayer',
  'activeTile',
  'armyPower',
  'armyCapacity',
  // Pre-capacity getters an old save may still carry.
  'armySlots',
  'slotsUsed',
]);

/** Drop the keys above, plus any `_`-prefixed envelope metadata that rode
 * along with a remote payload (see online/envelope.ts). */
function assignable<T extends object>(raw: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('_') || NON_ASSIGNABLE.has(key)) continue;
    out[key] = value;
  }

  return out as Partial<T>;
}

/**
 * Rebuild a live GameState from its serialized form — the inverse of the plain
 * `JSON.stringify(gameState)` used for both the localStorage save and the
 * multiplayer payload, so the two can never drift.
 *
 * Two things here are load-bearing and easy to "tidy" into bugs:
 *
 *  1. `rehydrateSavedTiles` is not optional. `Tile.toJSON` emits `prices` and
 *     `bonuses` from getters as real gold, while the Tile constructor reads
 *     them as coefficients -- the round trip only closes because
 *     rehydrateSavedTiles re-reads those from tiles.json.
 *  2. The Player `Object.assign` order matters. `new Player(p)` sets
 *     `militia = p.units`, which is `undefined` in serialized form; the assign
 *     that follows is what puts `militia`/`riders` back. Collapsing the two
 *     loses the army.
 */
export function rehydrateGameState(
  savedRaw: SavedGameState,
  legacy?: LegacyScreen | null
): GameState {
  const tiles = rehydrateSavedTiles(savedRaw);

  // new Player() resets ownedTiles/turnsToSkip/circles/etc; copy the saved
  // fields back so per-player state survives. The 1-based id is derived from
  // array order, which is stable across save/load -- and which tile.owner,
  // turnStats.playerId reference, so the
  // player array's order must never be reshuffled in transit.
  const players = (savedRaw.players || []).map((p, i) =>
    Object.assign(new Player(p), assignable(p), { id: i + 1 })
  );

  const restored = Object.assign(new GameState(tiles, players), assignable(savedRaw), {
    tiles,
    players,
  });

  if (savedRaw.turnVersion !== undefined && savedRaw.turnVersion !== 1)
    throw new Error('Unsupported turn version');
  if (savedRaw.turnVersion === undefined) restored.turn = migrateTurn(restored, savedRaw, legacy);
  else if (savedRaw.turn) restored.turn = savedRaw.turn;
  else throw new Error('Missing turn checkpoint');
  if (!validCheckpoint(restored)) throw new Error('Invalid turn checkpoint');
  // Contracts from before they were open to everyone.
  restored.kingsContracts = restored.kingsContracts.filter((c) => c.untilYear !== undefined);
  restored.gameMessage = '';
  restored.stickyMessageOwner = null;

  return restored;
}

// Save slots and multiplayer envelopes both enter here. Invalid checkpoints
// must fail before a driver can spend gold, resume a path or start a battle.
function validCheckpoint(board: GameState): boolean {
  const turn = board.turn;
  const slot = (i: number) => Number.isInteger(i) && !!board.tiles[i];
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const validPlan = (plan: MovePlan) =>
    Array.isArray(plan?.path) &&
    plan.path.length > 0 &&
    plan.path.length === plan.roll &&
    plan.path.every(slot) &&
    (plan.portalExit === undefined ||
      (slot(plan.portalExit) && plan.portalExit !== plan.path[plan.path.length - 1]));

  function validBattle(battle: Battle): boolean {
    switch (battle?.kind) {
      case 'dragon':
      case 'tile':
        return true;
      case 'raid':
        return slot(battle.tile) && count(battle.units);
      case 'duel':
        return (
          count(battle.units) &&
          board.players.some((p) => p.id === battle.opponent && p !== board.activePlayer)
        );
      case 'ambush':
        return (
          ['brigands', 'occupiers', 'ruins'].includes(battle.enemy) &&
          count(battle.units) &&
          count(battle.riders)
        );
      case 'caravan':
        return (
          count(battle.guards) &&
          count(battle.riders) &&
          count(battle.prize?.gold) &&
          count(battle.prize.slaves) &&
          count(battle.prize.horses)
        );
      default:
        return false;
    }
  }

  function validAction(action: PendingAction): boolean {
    switch (action?.kind) {
      case 'meetHeroes':
        return true;
      case 'garrison':
        return board.activeTile.owner === board.activePlayer.id;
      case 'toll':
        return board.activeTile.isOwned() && board.activeTile.owner !== board.activePlayer.id;
      case 'challenge':
        return typeof action.surprise === 'boolean';
      case 'intercept':
        return action.caravan?.kind === 'caravan' && validBattle(action.caravan);
      case 'fight':
        return validBattle(action.battle);
      case 'trade':
        return action.demand === 'food' || action.demand === 'arms';
      case 'rollReward':
        return (
          ['sphynx', 'treasure', 'tavern', 'loot'].includes(action.source) &&
          (action.roll === undefined ||
            (count(action.roll) && action.roll >= 1 && action.roll <= 6))
        );
      case 'recruit':
        return ['workers', 'castle', 'stables'].includes(action.market);
      default:
        return false;
    }
  }

  if (!board.activePlayer || !board.activeTile) return false;
  switch (turn?.kind) {
    case 'finished':
    case 'skip':
      return true;
    case 'handoff':
      return typeof turn.fromHarvest === 'boolean';
    case 'harvest':
      return ['announce', 'trade', 'done'].includes(turn.stage);
    case 'rolling':
      return validPlan(turn.plan);
    case 'pending':
      if (!validAction(turn.action)) return false;
  }

  const next = turn.kind === 'pending' ? turn.then : turn;
  switch (next?.kind) {
    case 'roll':
    case 'ready':
    case 'resolve':
      return true;
    case 'landing':
      return validPlan(next.plan);
    case 'moving':
      return validPlan(next.plan) && count(next.next) && next.next <= next.plan.roll;
    default:
      return false;
  }
}
