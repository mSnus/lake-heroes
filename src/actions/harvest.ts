import React from 'react';
import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { planHarvestTrades, applyHarvestTrade } from '../ai/harvestPlan';
import { CONTRACT_YEARS, GAME_START_YEAR } from '../game/constants';
import { isLocalHuman, isLocallyDriven } from '../game/seats';
import { eventHeralded, eventOfYear, eventResultHtml, eventRules } from '../game/kingdomEvents';
import { currentYear, GROUP_EMOJI, luckyGroups } from '../game/year';
import { isHeadlessRun } from '../utils/headlessStore';
import { loadFromStorage, saveToStorage } from '../utils/storage';
import { resetEndTurn, setEndTurn } from '../utils/endTurnStore';
import { showScreen, clearScreen } from '../utils/screenStore';
import { gameEvent } from '../utils/events';
import { say } from '../utils/say';
import { t } from '../i18n';
import { endTurn } from './endTurn';
import HarvestModal from '../components/screens/HarvestModal';

function botHarvest(player: Player, board: GameState): void {
  const before = { gold: player.gold, food: player.food, arms: player.arms };
  for (const trade of planHarvestTrades(player, board)) applyHarvestTrade(board, player, trade);

  const parts = (
    [
      ['gold', '🟡'],
      ['food', '🥙'],
      ['arms', '⚔️'],
    ] as const
  )
    .map(([k, emoji]) => [player[k] - before[k], emoji] as const)
    .filter(([d]) => d !== 0)
    .map(([d, emoji]) => `${d > 0 ? '+' : ''}${d}${emoji}`);
  if (parts.length > 0) say(t('harvest.botTraded', { playerName: player.name, summary: parts.join(' ') }), 'debug');
}

/** Ends a Harvest turn -- the screen's close button. */
export function finishHarvestTurn(board: GameState, updateGameState: (board: GameState) => void): void {
  clearScreen();
  gameEvent('setPhase', 'before-move');
  endTurn(board, updateGameState);
}

/** Shows the active player's Harvest screen. */
function showHarvestScreen(board: GameState, updateGameState: (board: GameState) => void): void {
  showScreen({
    content: React.createElement(HarvestModal, {
      gameState: board,
      updateGameState,
      onClose: () => finishHarvestTurn(board, updateGameState),
    }),
  });
}

/** The year this device last announced; App clears it outside the Harvest. */
export const YEAR_ANNOUNCED_KEY = 'year-announced';

const needsYearAnnouncement = (board: GameState): boolean =>
  board.players.some(isLocalHuman) && loadFromStorage<number>(YEAR_ANNOUNCED_KEY, 0) !== currentYear(board) + 1;

/** The announcement's paragraphs, as HTML: last year's winners, the Herald's news, lucky groups and a new contract. */
export function yearNews(board: GameState, year: number): string[] {
  const news: string[] = [];
  const last = eventOfYear(board, year - 1);
  const result = last && eventResultHtml(board, last);
  if (result) news.push(result);

  const event = eventOfYear(board, year);
  if (event) news.push(`${eventHeralded(event)}<br /><small>${eventRules(board, event)}</small>`);

  const groups = luckyGroups(board, year).map((g) => `${GROUP_EMOJI[g] ?? ''} ${t(`year.groupName.${g}`)}`);
  if (groups.length > 0) news.push(t('year.doubleIncomeAnnounce', { groups: groups.join(` ${t('common.and')} `) }));

  for (const c of board.kingsContracts.filter((c) => c.untilYear === year + CONTRACT_YEARS - 1)) {
    news.push(
      t('kingdomEvents.contract', {
        tileName: board.tiles[c.tilePosition].name,
        award: c.award,
        year: GAME_START_YEAR + c.untilYear,
      })
    );
  }

  return news.length > 0 ? news : [t('year.ordinaryAnnounce')];
}

function showYearAnnouncement(board: GameState, onContinue: () => void): void {
  const year = currentYear(board) + 1;
  // A bot's previous turn may have left this set, which would end its turn behind the screen.
  resetEndTurn();
  showScreen({
    background: 'assets/screens/king.jpg',
    fade: true,
    title: t('year.announceTitle', { year: GAME_START_YEAR + year }),
    htmlMessage: yearNews(board, year).join('<br /><br />'),
    buttons: [
      {
        label: t('year.rideOn'),
        onClick: () => {
          saveToStorage(YEAR_ANNOUNCED_KEY, year);
          clearScreen();
          onContinue();
        },
      },
    ],
  });
}

/** Rebuilds a Harvest turn interrupted by a reload. */
export function resumeHarvestTurn(board: GameState, updateGameState: (board: GameState) => void): void {
  const player = board.activePlayer;
  if (!isLocallyDriven(player, board)) return;
  if (needsYearAnnouncement(board)) beginHarvestTurn(board, updateGameState);
  else if (player.isComputer) setEndTurn();
  else showHarvestScreen(board, updateGameState);
}

/**
 * A player's turn in the Harvest round (see beginTurn): no dice, no move,
 * no tile income -- a human trades on the Harvest screen and ends the turn
 * by closing it; a bot trades by rule and ends it straight away. The first
 * one on each device waits for the new year's announcement to be closed.
 */
export function beginHarvestTurn(board: GameState, updateGameState: (board: GameState) => void): void {
  const player = board.activePlayer;
  board.skippingTurn = false;

  if (!isHeadlessRun() && needsYearAnnouncement(board)) {
    updateGameState(board);
    showYearAnnouncement(board, () => beginHarvestTurn(board, updateGameState));
    return;
  }

  if (player.isComputer || isHeadlessRun()) {
    botHarvest(player, board);
    updateGameState(board);
    setEndTurn();
    return;
  }

  updateGameState(board);
  showHarvestScreen(board, updateGameState);
}
