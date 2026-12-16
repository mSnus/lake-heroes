import { GameState } from './GameState';
import { Player } from './Player';
import { GAME_START_YEAR } from './constants';
import { currentYear, currentYearTurn } from './yearCore';
import { getArtifact } from './artifacts';
import { formatArmy } from '../utils/formatArmy';
import { t } from '../i18n';

/** ❄️🌱🌞🍂 for the 1st..4th turn of the year, as on the season dial. */
const SEASON_EMOJI = ['❄️', '🌱', '🌞', '🍂'];

interface TurnSnapshot {
  playerId: number;
  label: string;
  tiles: number[];
  militia: number;
  riders: number;
  artifacts: string[];
  events: string[];
}

let current: TurnSnapshot | null = null;

/** The whole army, garrisons included -- moving units into a garrison isn't a loss. */
function armyTotals(board: GameState, player: Player): { militia: number; riders: number } {
  const owned = board.tiles.filter((tile) => tile?.owner === player.id);
  return {
    militia: player.militia + owned.reduce((sum, tile) => sum + tile.garrisonMilitia, 0),
    riders: player.riders + owned.reduce((sum, tile) => sum + tile.garrisonRiders, 0),
  };
}

/** Remembers where the active player stands as their turn begins. */
export function startTurnSummary(board: GameState): void {
  const player = board.activePlayer;
  if (!player) return;
  const season = SEASON_EMOJI[(currentYearTurn(board) - 1) % SEASON_EMOJI.length] ?? '';
  current = {
    playerId: player.id,
    label: `${season} ${GAME_START_YEAR + currentYear(board)}`,
    tiles: board.tiles.flatMap((tile, i) => (tile?.owner === player.id ? [i] : [])),
    ...armyTotals(board, player),
    artifacts: [...player.artifacts],
    events: [],
  };
}

/** Whose turn is being summarised, or null between turns and right after a reload. */
export function turnPlayerId(): number | null {
  return current?.playerId ?? null;
}

/** A Joker or Dragon event, or a razed tile, during this turn, as its own short sentence. */
export function noteTurnEvent(sentence: string): void {
  current?.events.push(sentence);
}

/** "a, b and c" */
function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${t('common.and')} ${items[items.length - 1]}`;
}

/**
 * One line for the turn just played: tiles taken and lost, the army's net change, artifacts
 * found, tiles razed, Joker and Dragon events -- or null when none of that happened.
 */
export function finishTurnSummary(board: GameState): string | null {
  const snap = current;
  current = null;
  const player = board.activePlayer;
  if (!snap || !player || snap.playerId !== player.id) return null;

  const tilesNow = board.tiles.flatMap((tile, i) => (tile?.owner === player.id ? [i] : []));
  const taken = tilesNow.filter((i) => !snap.tiles.includes(i)).map((i) => board.tiles[i].name);
  const lost = snap.tiles.filter((i) => !tilesNow.includes(i)).map((i) => board.tiles[i].name);
  const army = armyTotals(board, player);
  const dm = army.militia - snap.militia;
  const dr = army.riders - snap.riders;
  const found = player.artifacts
    .filter((id) => !snap.artifacts.includes(id))
    .map((id) => getArtifact(id)?.name ?? id);

  const parts: string[] = [];
  if (taken.length) parts.push(t('summaryLog.took', { tiles: list(taken) }));
  if (lost.length) parts.push(t('summaryLog.lostTiles', { tiles: list(lost) }));
  if (dm > 0 || dr > 0) parts.push(t('summaryLog.gainedArmy', { army: formatArmy(Math.max(0, dm), Math.max(0, dr)) }));
  if (dm < 0 || dr < 0) parts.push(t('summaryLog.lostArmy', { army: formatArmy(Math.max(0, -dm), Math.max(0, -dr)) }));
  if (found.length) parts.push(t('summaryLog.found', { items: list(found) }));
  if (!parts.length && !snap.events.length) return null;

  const events = snap.events.join(' ');
  return parts.length
    ? `${snap.label}: ${player.name} ${parts.join(', ')}.${events ? ' ' + events : ''}`
    : `${snap.label}: ${player.name} — ${events}`;
}
