import { isHeadlessRun } from '../utils/headlessStore';
import { GameState } from './GameState';
import { GAME_START_YEAR } from './constants';
import { currentYear, currentYearTurn } from './yearCore';
import { getArtifact } from './artifacts';
import { t } from '../i18n';

/** ❄️🌱🌞🍂 for the 1st..4th turn of the year, as on the season dial. */
const SEASON_EMOJI = ['❄️', '🌱', '🌞', '🍂'];

interface TurnSnapshot {
  playerId: number;
  label: string;
  tiles: number[];
  artifacts: string[];
  tolls: { tileName: string; ownerName: string; gold: number }[];
  events: string[];
}

let current: TurnSnapshot | null = null;

/** Remembers where the active player stands as their turn begins. */
export function startTurnSummary(board: GameState): void {
  if (isHeadlessRun()) return;
  const player = board.activePlayer;
  if (!player) return;
  const season = SEASON_EMOJI[(currentYearTurn(board) - 1) % SEASON_EMOJI.length] ?? '';
  current = {
    playerId: player.id,
    label: `${season} ${GAME_START_YEAR + currentYear(board)}`,
    tiles: board.tiles.flatMap((tile, i) => (tile?.owner === player.id ? [i] : [])),
    artifacts: [...player.artifacts],
    tolls: [],
    events: [],
  };
}

/** Whose turn is being summarised, or null between turns and right after a reload. */
export function turnPlayerId(): number | null {
  return isHeadlessRun() ? null : current?.playerId ?? null;
}

/** A Joker or Dragon event during this turn, as its own short sentence. */
export function noteTurnEvent(sentence: string): void {
  if (isHeadlessRun()) return;
  current?.events.push(sentence);
}

/** Gold paid toward a tile's toll this turn; instalments for the same tile add up. */
export function noteTollPaid(tileName: string, ownerName: string, gold: number): void {
  if (isHeadlessRun()) return;
  const paid = current?.tolls.find((toll) => toll.tileName === tileName && toll.ownerName === ownerName);
  if (paid) paid.gold += gold;
  else current?.tolls.push({ tileName, ownerName, gold });
}

/** "a, b and c" */
function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${t('common.and')} ${items[items.length - 1]}`;
}

/**
 * One line for the turn just played: tolls paid, tiles taken and lost, artifacts found,
 * Joker and Dragon events -- or null when none of that happened.
 */
export function finishTurnSummary(board: GameState): string | null {
  if (isHeadlessRun()) return null;
  const snap = current;
  current = null;
  const player = board.activePlayer;
  if (!snap || !player || snap.playerId !== player.id) return null;

  const tilesNow = board.tiles.flatMap((tile, i) => (tile?.owner === player.id ? [i] : []));
  const taken = tilesNow.filter((i) => !snap.tiles.includes(i)).map((i) => board.tiles[i].name);
  const lost = snap.tiles.filter((i) => !tilesNow.includes(i)).map((i) => board.tiles[i].name);
  const found = player.artifacts
    .filter((id) => !snap.artifacts.includes(id))
    .map((id) => getArtifact(id)?.name ?? id);

  const parts: string[] = snap.tolls.map((toll) => t('summaryLog.paidToll', toll));
  if (taken.length) parts.push(t('summaryLog.took', { tiles: list(taken) }));
  if (lost.length) parts.push(t('summaryLog.lostTiles', { tiles: list(lost) }));
  if (found.length) parts.push(t('summaryLog.found', { items: list(found) }));
  if (!parts.length && !snap.events.length) return null;

  const events = snap.events.join(' ');
  return parts.length
    ? `${snap.label}: ${player.name} ${parts.join(', ')}.${events ? ' ' + events : ''}`
    : `${snap.label}: ${player.name} — ${events}`;
}
