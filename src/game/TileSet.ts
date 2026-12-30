import { Tile, TileJSON } from './Tile';
import { PlayerParams } from './Player';
import type { TurnState } from './turn';
import { TurnPhase } from './GameState';
import { generateMap, BoardMap, MAP_COLS, TWO_PLAYER_MAP_COLS } from './mapgen/generateMap';
import { placeTiles } from './mapgen/placeTiles';
import tilesData from '../settings/tiles.json';
import enLocale from '../i18n/locales/en.json';

/** Shape of a GameState serialized to localStorage */
export interface SavedGameState {
  tiles?: TileJSON[];
  players?: PlayerParams[];
  playerOrder?: number[];
  activePlayerIndex?: number;
  lastDice?: number;
  turns?: number;
  circles?: number;
  gameStarted?: boolean;
  turnPhase?: TurnPhase;
  turn?: TurnState;
  turnVersion?: number;
  turnStarted?: boolean;
  skippingTurn?: boolean;
  harvest?: boolean;
  gameMessage?: string;
  gameOver?: boolean;
}

export interface BuiltBoard {
  tiles: Tile[];
  map: BoardMap;
  links: number[][];
}

export const TWO_PLAYER_REMOVED_TILES = ['lumber-factory', 'pottery-workshop', 'charcoal-burners', 'knives', 'copper-mine', 'arquebus-tower'];

/** A freshly generated road map with the tile templates placed on its slots. */
export function buildBoardFromTemplates(allTemplates: TileJSON[], playerCount?: number): BuiltBoard {
  const small = playerCount === 2;
  const templates = small ? allTemplates.filter((t) => !TWO_PLAYER_REMOVED_TILES.includes(t.id)) : allTemplates;
  for (let attempt = 0; attempt < 100; attempt++) {
    const { map, links } = generateMap(small ? TWO_PLAYER_MAP_COLS : MAP_COLS);
    const placed = placeTiles(templates, links);
    if (placed) return { tiles: placed.map((t) => new Tile(t as Tile)), map, links };
  }

  throw new Error('Could not place tiles on a generated map');
}

const tileTemplatesById = new Map<string, TileJSON>(
  (tilesData as TileJSON[]).map((t) => [t.id, t])
);
// Saves from before the stable `id` field existed stored the English display
// name directly (tiles.json no longer carries a name at all — it's translated
// from the locale files now). This reverse lookup exists ONLY to backfill
// `id` on those old saves; nothing else should ever key off a tile's name.
const legacyIdByName = new Map<string, string>(
  Object.entries(enLocale.tiles as Record<string, { name: string }>).map(([id, v]) => [v.name, id])
);

// Rehydrate saved tiles (plain objects) into Tile instances so methods / prototype are restored.
// Saves from before the garrison system existed have no `garrison` key at all — backfill it
// from the current tiles.json template so those tiles don't come back with 0 defence. Saves
// from before the stable `id` field existed have no `id` at all — backfill that too (matching
// by the English name they were saved under).
export function rehydrateSavedTiles(savedRaw: SavedGameState): Tile[] {
  const rawTiles = savedRaw.tiles || [];
  return rawTiles.map((t) => {
    if (!t.id && t.name) {
      const legacyId = legacyIdByName.get(t.name);
      if (legacyId) t = { ...t, id: legacyId };
    }

    const fresh = tileTemplatesById.get(t.id);
    if (t.garrison === undefined && fresh?.garrison !== undefined) {
      t = { ...t, garrison: fresh.garrison, baseGarrison: fresh.garrison };
    }

    // Balance data (group/bonus type/prices/bonuses/annual reward) is authored in
    // tiles.json, not player progress — always pull the current values
    // instead of trusting whatever was baked into the save when the tile
    // was first serialized, or a rebalance never reaches a game that's
    // already in progress. `group` belongs here because it is not just a
    // label: it decides garrison capacity (Towers carry an extra slot, see
    // Tile.garrisonSlots), so a save that lost it silently demoted a
    // level-1 Tower's ceiling from 16 back to 8.
    if (fresh) {
      t = {
        ...t,
        group: fresh.group,
        bonusType: fresh.bonusType,
        prices: fresh.prices,
        bonuses: fresh.bonuses,
        annualGoldMult: fresh.annualGoldMult,
        spriteImage: fresh.spriteImage,
      };
    }

    return new Tile(t) as Tile;
  });
}
