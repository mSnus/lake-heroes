import { isHeadlessRun } from '../utils/headlessStore';
import type { GameState } from '../game/GameState';
import type { PendingAction, UpdateBoard } from '../game/turn';
import { isLocallyDriven } from '../game/seats';
import { beginTurn } from './beginTurn';
import { resumeHarvestTurn } from './harvest';
import { promptReward } from './rewardRoll';
import { land, rollAndMove } from './rollAndMove';
import { afterMoveLogic, showTileEncounterScreen } from './afterMoveLogic';
import { offerCaravan } from './caravanEncounter';
import { offerDragonChallenge } from './fightDragon';
import { presentFight } from './fight';
import { handleKingCastle } from './king';
import { openStablesHireOnly } from './stables';
import { offerWorkers } from './workersEncounter';
import { showTileClaimScreen } from './showTileClaimScreen';
import { openStream } from '../online/stream';

// Same driver for a disk checkpoint, a join link and a remote handoff.
// Dice for 'roll' are projected by App. No caller decides when to roll.
export function resumeTurn(board: GameState, update: UpdateBoard): void {
  if (board.gameOver || !isLocallyDriven(board.activePlayer, board)) return;
  const state = board.turn;
  if (state.kind === 'handoff') return beginTurn(board, update);
  if (!isHeadlessRun()) openStream(board);
  switch (state.kind) {
    case 'harvest':
      return resumeHarvestTurn(board, update);
    case 'rolling':
      void rollAndMove(board, update, state.plan);
      return;
    case 'moving':
      void rollAndMove(board, update, state.plan, state.next);
      return;
    case 'landing':
      return land(board, update, state.plan);
    case 'resolve':
      return afterMoveLogic(board, update);
    case 'pending': {
      let consumed = false;
      const proceed = () => {
        if (consumed || board.gameOver) return;
        consumed = true;
        // A battle commits its continuation before the result is dismissed.
        if (board.turn.kind === 'pending') board.advance(state.then);
        update(board);
        resumeTurn(board, update);
      };

      return resumeAction(board, update, state.action, proceed);
    }

    case 'starting':
      throw new Error('Incomplete turn initialization');
    case 'roll':
    case 'ready':
    case 'skip':
    case 'finished':
      return;
  }
}

function resumeAction(
  board: GameState,
  update: UpdateBoard,
  action: PendingAction,
  proceed: () => void
): void {
  switch (action.kind) {
    case 'meetHeroes':
      return afterMoveLogic(board, update);
    case 'garrison':
      return showTileClaimScreen({
        gameState: board,
        player: board.activePlayer,
        tile: board.activeTile,
        updateGameState: update,
      });
    case 'toll':
      return showTileEncounterScreen(board, update);
    case 'rollReward':
      return promptReward(board, update, action.source, action.roll);
    case 'challenge':
      return offerDragonChallenge(board, update, action.surprise, proceed);
    case 'intercept':
      offerCaravan(board, update, proceed, action.caravan);
      return;
    case 'fight':
      return presentFight(board, update, action.battle, proceed);
    case 'trade':
      offerWorkers(board, update, proceed, action.demand);
      return;
    case 'recruit':
      switch (action.market) {
        case 'castle':
          return handleKingCastle(board, update);
        case 'stables':
          return openStablesHireOnly(board, update);
        case 'workers':
          offerWorkers(board, update, proceed);
          return;
      }
  }
}
