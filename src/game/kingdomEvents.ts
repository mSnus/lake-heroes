import { GameState } from './GameState';
import { Player } from './Player';
import { Tile } from './Tile';
import { pickRandomUnownedArtifact, grantArtifact, getArtifact } from './artifacts';
import { currentYear, KingdomEvent, KingdomEventId, eventInForce } from './yearCore';
import { roundGold } from './resources';
import { playerSpanHtml } from '../utils/html';
import { say } from '../utils/say';
import { t } from '../i18n';
import {
  HERALD_CHANCE,
  LIBERATION_GOLD,
  MAX_OCCUPIED_TILES,
  MAX_OCCUPIERS,
  NO_ARTIFACT_GOLD,
  TOURNAMENT_PRIZE,
  WEDDING_FOOD,
  WEDDING_GOLD,
  ZOMBIE_POWER_WEIGHT,
} from './constants';

/** Each event's emoji and the first year it can come in: the Dragon and bandits are absent before that. */
const EVENTS: Record<KingdomEventId, { emoji: string; fromYear: number }> = {
  famine: { emoji: '🌾', fromYear: 1 },
  war: { emoji: '⚔️', fromYear: 1 },
  tournament: { emoji: '🏰', fromYear: 1 },
  dead: { emoji: '🧟', fromYear: 1 },
  dragon: { emoji: '🐉', fromYear: 5 },
  wedding: { emoji: '👑', fromYear: 1 },
  bandits: { emoji: '🏴', fromYear: 3 },
  rebellion: { emoji: '🚩', fromYear: 1 },
};

export const occupierEmoji = (tile: Tile): string => (tile.occupiedBy === 'rebels' ? '🥷' : '🧟‍♀️');

export const eventOfYear = (board: GameState, year: number): KingdomEvent | undefined =>
  board.kingdomEvents.find((e) => e.year === year);

export const eventTitle = (e: KingdomEvent): string => `${EVENTS[e.id].emoji} ${t(`kingdomEvents.${e.id}.name`)}`;

/** What the event does, in plain rules. */
export const eventRules = (board: GameState, e: KingdomEvent): string =>
  t(`kingdomEvents.${e.id}.rules`, {
    tiles: (e.tiles ?? []).map((i) => board.tiles[i]?.name ?? '').join(', '),
    gold: e.id === 'tournament' ? TOURNAMENT_PRIZE : e.id === 'wedding' ? WEDDING_GOLD : LIBERATION_GOLD,
    food: WEDDING_FOOD,
  });

export const eventHeralded = (e: KingdomEvent): string =>
  t('kingdomEvents.herald', { event: eventTitle(e), news: t(`kingdomEvents.${e.id}.news`) });

/** Free tiles, leaving out those no hero has the fame for yet (unless nothing else is left). */
export function freeTiles(board: GameState): number[] {
  const free = board.tiles.flatMap((tile, i) => (tile?.isOwnable && !tile.isOwned() && !tile.abandoned ? [i] : []));
  const topFame = Math.max(...board.players.map((p) => p.fame));
  const reachable = free.filter((i) => board.tiles[i].requiredFame <= topFame);
  return reachable.length > 0 ? reachable : free;
}

/** HERALD_CHANCE to draw an event for `year`: never last year's again, and no uprising without a free tile to hold. */
export function rollKingdomEvent(board: GameState, year: number): void {
  if (Math.random() >= HERALD_CHANCE) return;
  const last = eventOfYear(board, year - 1)?.id;
  const free = freeTiles(board);
  const pool = (Object.keys(EVENTS) as KingdomEventId[]).filter(
    (id) => id !== last && year >= EVENTS[id].fromYear && (free.length > 0 || (id !== 'dead' && id !== 'rebellion'))
  );
  const event: KingdomEvent = { id: pool[Math.floor(Math.random() * pool.length)], year };

  if (event.id === 'dead' || event.id === 'rebellion') {
    event.tiles = board.shuffle(free).slice(0, MAX_OCCUPIED_TILES);
    event.liberators = [];
    for (const i of event.tiles) occupyTile(board, board.tiles[i], event.id === 'dead' ? 'zombies' : 'rebels');
  }

  board.kingdomEvents.push(event);
  say(eventHeralded(event), 'debug');
}

function occupyTile(board: GameState, tile: Tile, by: 'zombies' | 'rebels'): void {
  tile.abandoned = true;
  tile.occupiedBy = by;
  // As strong as the guards they drove out, so the tile is no harder to take than usual.
  tile.wildBase = Math.min(Math.max(1, Math.round(tile.baseGarrison / ZOMBIE_POWER_WEIGHT)), MAX_OCCUPIERS);
  tile.garrison = tile.wildBase;
  tile.unclaimedSinceTurn = board.turns;
}

/** The year is over: whoever still holds a tile leaves it to its usual guards. */
function freeOccupiedTiles(board: GameState): void {
  for (const tile of board.tiles) {
    if (!tile?.occupiedBy) continue;
    tile.occupiedBy = undefined;
    tile.abandoned = false;
    tile.wildBase = undefined;
    tile.garrison = tile.baseGarrison;
    tile.unclaimedSinceTurn = undefined;
  }
}

/** Pays for an occupied tile `player` has just won; call before it changes hands. Returns the gold, 0 if it wasn't occupied. */
export function rewardLiberation(board: GameState, player: Player, tile: Tile): number {
  if (!tile.occupiedBy) return 0;
  tile.occupiedBy = undefined;
  player.gold += LIBERATION_GOLD;

  const event = eventOfYear(board, currentYear(board));
  if (event?.liberators && event.tiles) {
    event.liberators.push(player.id);
    if (event.liberators.length >= event.tiles.length) awardTopLiberator(board, event);
  }

  return LIBERATION_GOLD;
}

/** Most tiles liberated; on a tie, whoever got there first. */
function awardTopLiberator(board: GameState, event: KingdomEvent): void {
  if (event.result || !event.liberators?.length) return;
  const counts = new Map<number, number>();
  let top = event.liberators[0];
  for (const id of event.liberators) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
    if (counts.get(id)! > counts.get(top)!) top = id;
  }

  const hero = board.players.find((p) => p.id === top);
  if (!hero) return;
  const artifact = pickRandomUnownedArtifact(board, hero);
  if (artifact) grantArtifact(hero, artifact);
  else hero.gold += NO_ARTIFACT_GOLD;
  event.result = { playerIds: [top], ...(artifact ? { artifactId: artifact.id } : { gold: NO_ARTIFACT_GOLD }) };
  say(eventResult(board, event, (p) => p.name)!, 'success');
}

/** The most famous hero wins; heroes level on fame share the prize. */
function awardTournament(board: GameState, event: KingdomEvent): void {
  const topFame = Math.max(...board.players.map((p) => p.fame));
  const winners = board.players.filter((p) => p.fame === topFame);
  const gold = roundGold(TOURNAMENT_PRIZE / winners.length);
  for (const p of winners) p.gold += gold;
  event.result = { playerIds: winners.map((p) => p.id), gold };
  say(eventResult(board, event, (p) => p.name)!, 'success');
}

/** Pays out this year's event as the year ends. */
export function settleKingdomEvent(board: GameState): void {
  const event = eventOfYear(board, currentYear(board));
  if (event?.id === 'tournament') awardTournament(board, event);
  if (event?.liberators) awardTopLiberator(board, event);
  freeOccupiedTiles(board);
}

/** Royal Wedding: the first to reach the Castle with enough food sells it to the King. */
export function deliverWeddingFood(board: GameState, player: Player): void {
  if (!eventInForce(board, 'wedding')) return;
  const event = eventOfYear(board, currentYear(board))!;
  if (event.result || player.food < WEDDING_FOOD) return;
  player.food -= WEDDING_FOOD;
  player.gold += WEDDING_GOLD;
  event.result = { playerIds: [player.id], gold: WEDDING_GOLD };
  say(eventResult(board, event, (p) => p.name)!, 'success');
}

function eventResult(board: GameState, e: KingdomEvent, nameOf: (p: Player) => string): string | null {
  if (!e.result) return null;
  const names = board.players.filter((p) => e.result!.playerIds.includes(p.id)).map(nameOf);
  const artifact = e.result.artifactId ? getArtifact(e.result.artifactId) : undefined;
  return t(`kingdomEvents.${e.liberators ? 'liberation' : e.id}.result`, {
    event: eventTitle(e),
    names: names.join(` ${t('common.and')} `),
    prize: artifact ? `${artifact.emoji} ${artifact.name}` : `${e.result.gold}🟡`,
  });
}

/** Last year's outcome as HTML, for the year announcement; null when nobody won anything. */
export const eventResultHtml = (board: GameState, e: KingdomEvent): string | null =>
  eventResult(board, e, (p) => playerSpanHtml(p.name, p.color));
