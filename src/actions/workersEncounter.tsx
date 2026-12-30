import React from 'react';
import { waitFor, UpdateBoard } from '../game/turn';
import { afterEncounter } from './fight';
import { GameState } from '../game/GameState';
import { showScreenWithFog, clearScreen } from '../utils/screenStore';
import { isHeadlessRun } from '../utils/headlessStore';
import { currentYear } from '../game/year';
import { planArmyPurchase } from '../ai/botPlans';
import { buyUnits } from './buyUnits';
import { sellUnits } from './sellUnits';
import { upgradeSquad } from './upgradeSquad';
import { getOverrides } from '../utils/overridesStore';
import { Resource } from '../game/resources';
import WorkersModal from '../components/screens/WorkersModal';
import TravelingTradersModal from '../components/screens/TravelingTradersModal';
import { announce } from '../utils/announce';
import { narrate, say } from '../utils/say';
import { t } from '../i18n';

/** Once the encounter fires, this likely a Traveling Traders fair instead
 * of the usual Workers hire opportunity (see TravelingTradersModal) --
 * same trigger, same once-a-year cap, just a coin flip on which screen. */
const TRADING_FAIR_CHANCE = 0.5;

/** Same base odds as a caravan. */
const ENCOUNTER_CHANCE = 1 / 12;
/** A player who's held zero units for over a year is twice as likely to
 * run into this -- the whole point of the encounter is to rescue exactly
 * that player, see the module doc below. */
const LONG_TERM_ZERO_MULT = 2;

/** Free Folk hire at the King's Castle gold prices (no food or arms). */
const freeFolkMilitiaPrice = () => getOverrides().militiaPrice;
const freeFolkRiderPrice = () => getOverrides().riderPrice;
const freeFolkUpgradePrice = () => freeFolkRiderPrice() - freeFolkMilitiaPrice();

/** Whether Free Folk or Traders turn up on this roll. */
export function drawsWorkers(board: GameState): boolean {
  const player = board.activePlayer;

  // Tracked on every draw, whether or not an encounter can actually fire
  // this turn, so "how long has this player held zero units" stays accurate
  // across turns it wasn't even eligible to roll (year 1, already used this
  // year, etc).
  if (player.units > 0) {
    player.zeroUnitsSinceYear = undefined;
  } else if (player.zeroUnitsSinceYear === undefined) {
    player.zeroUnitsSinceYear = currentYear(board);
  }

  // No workers during the game's first two years.
  if (currentYear(board) <= 2) return false;

  // Max 1 per year.
  if ((player.workersEncounters ?? 0) >= 1) return false;

  const longTermZero =
    player.units === 0 &&
    player.zeroUnitsSinceYear !== undefined &&
    currentYear(board) - player.zeroUnitsSinceYear > 1;
  return Math.random() < (longTermZero ? ENCOUNTER_CHANCE * LONG_TERM_ZERO_MULT : ENCOUNTER_CHANCE);
}

/**
 * Workers: a free-standing hire opportunity, independent of the Tavern or
 * King's Castle. Exists to rescue a player who has lost their whole army
 * and owns no tiles -- with nothing left to garrison or claim with, they'd
 * otherwise be stuck until they happen to land on the Tavern or get
 * outplayed into irrelevance. Also just another source of units generally.
 *
 * Unlike caravans/ambushes this never fights -- it's a pure hire dialogue
 * at the King's Castle prices, but gold only (no food/arms), so there's no
 * kind to pick, only whether it fires at all.
 */
export function startWorkersEncounter(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void
): boolean {
  const player = board.activePlayer;
  player.workersEncounters = (player.workersEncounters ?? 0) + 1;
  updateGameState(board);

  const demand =
    Math.random() < TRADING_FAIR_CHANCE ? (Math.random() < 0.5 ? 'food' : 'arms') : undefined;
  return offerWorkers(board, updateGameState, onContinue, demand);
}

export function offerWorkers(
  board: GameState,
  updateGameState: UpdateBoard,
  onContinue: () => void,
  demandResource?: Resource
): boolean {
  const player = board.activePlayer;
  if (demandResource) {
    const visit = t('travelingTraders.narrateVisit', { playerName: player.name });

    // Bots already hire every turn through their own regular budget (planTurnHire),
    // so there's nothing for them to do at a resource-trading fair.
    if (player.isComputer || isHeadlessRun()) {
      say(visit, 'info');
      onContinue();
      return true;
    }

    waitFor(
      board,
      updateGameState,
      { kind: 'trade', demand: demandResource },
      afterEncounter(board)
    );
    narrate(visit);
    showScreenWithFog({
      screenType: 'traveling-traders',
      background: 'assets/screens/caravan.jpg',
      fade: true,
      content: React.createElement(TravelingTradersModal, {
        gameState: board,
        updateGameState,
        demandResource,
        onClose: () => {
          clearScreen();
          onContinue();
        },
      }),
    });

    return true;
  }

  const visit = t('workersEncounter.narrateVisit', { playerName: player.name });
  if (player.isComputer || isHeadlessRun()) {
    say(visit, 'info');
    const steps = planArmyPurchase(player, {
      militiaPrice: freeFolkMilitiaPrice(),
      riderPrice: freeFolkRiderPrice(),
    });
    if (steps.length > 0) announce(player, 'botController.hireWorkers');
    for (const step of steps) {
      if (step.kind === 'sell') sellUnits(board, step.count, updateGameState, step.tier);
      else if (step.kind === 'upgrade')
        upgradeSquad(board, step.count, updateGameState, freeFolkUpgradePrice());
      else
        buyUnits(
          board,
          step.count,
          updateGameState,
          step.tier,
          step.tier === 'riders' ? freeFolkRiderPrice() : freeFolkMilitiaPrice(),
          true
        );
    }

    onContinue();
    return true;
  }

  waitFor(board, updateGameState, { kind: 'recruit', market: 'workers' }, afterEncounter(board));
  narrate(visit);
  showScreenWithFog({
    screenType: 'workers',
    background: 'assets/screens/caravan.jpg',
    fade: true,
    content: React.createElement(WorkersModal, {
      gameState: board,
      onBuy: (amount, tier) => {
        buyUnits(
          board,
          amount,
          updateGameState,
          tier,
          tier === 'riders' ? freeFolkRiderPrice() : freeFolkMilitiaPrice(),
          true
        );
      },
      onSell: (tier, amount) => {
        sellUnits(board, amount, updateGameState, tier);
      },
      onUpgrade: (count) => {
        upgradeSquad(board, count, updateGameState, freeFolkUpgradePrice());
      },
      onSkip: () => {
        clearScreen();
        onContinue();
      },
    }),
  });

  return true;
}
