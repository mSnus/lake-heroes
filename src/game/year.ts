import { GameState } from './GameState';
import { emptyYearIncome } from './Player';
import { changeKarma } from '../utils/karma';
import { collectTileTurnIncome } from './income';
import { isHeadlessRun } from '../utils/headlessStore';
import { recordSimIncome } from '../utils/simLogStore';
import {
  currentYear,
  currentYearTurn,
  yearForRound,
  yearTurnForRound,
  addYearEffect,
  hasYearEffect,
  expireYearEffects,
  YearEffect,
  NO_INCOME_EFFECT,
  DOUBLE_INCOME_EFFECT,
} from './yearCore';
import { rollKingdomEvent, settleKingdomEvent } from './kingdomEvents';
import { issueKingsContract } from './kingsContracts';
import { DOUBLE_INCOME_GROUPS, DOUBLE_INCOME_CHANCE, DOUBLE_INCOME_MAX_GROUPS } from './constants';

/**
 * The shared calendar. Unlike a player's own `circles` (laps of the board,
 * tracked only for fame/stats now -- see actions/passStart.ts), this runs
 * at the same rate for everyone: one year per TURNS_PER_YEAR go-rounds, and
 * it's what the Yearly Bonus pays out on (see startNewYear below).
 *
 * It is derived from board.round rather than stored, so there is no second
 * counter to drift out of sync with the turn order, and a save from before
 * the calendar existed still reads a sensible year. board.round is bumped
 * in beginTurn the moment the last player's turn ends -- before the
 * prison-skip check, so a turn spent in jail passes the time like any
 * other.
 *
 * The arithmetic and the YearEffect query primitives actually live in
 * yearCore.ts (see its own doc comment for why) -- re-exported here so
 * every existing `from '../game/year'` import is unaffected.
 */
export {
  currentYear,
  currentYearTurn,
  yearForRound,
  yearTurnForRound,
  addYearEffect,
  hasYearEffect,
  expireYearEffects,
  NO_INCOME_EFFECT,
  DOUBLE_INCOME_EFFECT,
};
export type { YearEffect };

// This year's lucky groups (if any) flash a 🟨/🟪/🟩 badge, chosen per
// group here so income.ts's tileTurnIncome and this announcement can't
// name a group differently.
export const GROUP_EMOJI: Record<string, string> = { Mills: '🟨', Farms: '🟪', Fields: '🟩', Mines: '🔷', Crafts: '⬛' };

/**
 * Year end, as the Harvest round begins: the year's payouts -- the Yearly
 * Bonus (King's Grace's own formula, see game/kingsGrace.ts) included --
 * land for everyone at once, so the Harvest can show and trade them.
 * Landing directly on King's Castle still grants that same formula
 * immediately, as King's Grace, to just that one player (see
 * actions/king.tsx).
 */
export function endYear(board: GameState): void {
  // Tiles pay their owner once a year, here, for the whole table at once.
  for (const player of board.players) {
    player.dragonEncounters = 0;
    player.caravanEncounters = 0;
    player.ambushEncounters = 0;
    player.rogueAttackEncounters = 0;
    player.workersEncounters = 0;
    if (player.karma < 0) changeKarma(player, 1);
    else if (player.karma > 0) changeKarma(player, -1);

    const bonus = collectTileTurnIncome(board, player);
    if (isHeadlessRun()) recordSimIncome(bonus.gold, bonus.units, player);
  }

  // The year's income is complete -- the Harvest shows it.
  for (const player of board.players) {
    player.lastYearIncome = player.yearIncome ?? emptyYearIncome();
    player.yearIncome = emptyYearIncome();
  }

  settleKingdomEvent(board);
  const next = currentYear(board) + 1;
  board.kingsContracts = board.kingsContracts.filter((c) => c.untilYear >= next);
  issueKingsContract(board, next);
  rollKingdomEvent(board, next);
  rollLuckyGroups(board, next);
}

/** Each of DOUBLE_INCOME_GROUPS rolls DOUBLE_INCOME_CHANCE; random extras over the cap are dropped. */
function rollLuckyGroups(board: GameState, year: number): void {
  const onBoard = DOUBLE_INCOME_GROUPS.filter((g) => board.tiles.some((t) => t?.group === g));
  let promoted = onBoard.filter(() => Math.random() < DOUBLE_INCOME_CHANCE);
  while (promoted.length > DOUBLE_INCOME_MAX_GROUPS) {
    const dropped = Math.floor(Math.random() * promoted.length);
    promoted = promoted.filter((_, i) => i !== dropped);
  }

  for (const group of promoted) {
    addYearEffect(board, { id: DOUBLE_INCOME_EFFECT, fromYear: year, untilYear: year, group });
  }
}

export function luckyGroups(board: GameState, year: number): string[] {
  return board.yearEffects.flatMap((e) =>
    e.id === DOUBLE_INCOME_EFFECT && e.untilYear === year && e.group ? [e.group] : []
  );
}

/**
 * The first day of a new year, once the Harvest round is over: last year's
 * effects expire.
 */
export function startNewYear(board: GameState): void {
  expireYearEffects(board);
}
