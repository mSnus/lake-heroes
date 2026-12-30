import { GameState } from '../GameState';
import { gameStart } from '../../actions/gameStart';
import { rollDice } from '../Dice';
import { rollAndMove } from '../../actions/rollAndMove';
import { planMove } from '../../actions/movePlan';
import { endTurn } from '../../actions/endTurn';
import { nextBotDecision } from '../../ai/botTurn';
import { setHeadlessRun } from '../../utils/headlessStore';
import { setSimLogBoard, resetSimLog } from '../../utils/simLogStore';

export interface HeadlessGameOptions {
  /** Hard cap on the highest circle count reached by any player. */
  maxCircles?: number;
}

export type HeadlessStopReason = 'circle-cap' | 'game-over';

export interface HeadlessGameResult {
  stopReason: HeadlessStopReason;
  turnsPlayed: number;
}

const DEFAULT_MAX_CIRCLES = 50;

async function driveOneTurn(board: GameState, update: (board: GameState) => void) {
  while (!board.gameOver) {
    const decision = nextBotDecision(board, update);
    switch (decision?.kind) {
      case 'roll':
        await rollAndMove(board, update, planMove(board, rollDice()));
        break;
      case 'act':
        decision.run();
        break;
      case 'end':
        return endTurn(board, update);
      default:
        throw new Error('Unresolved simulation turn: ' + board.turn.kind);
    }
  }
}

/** Run the same bot turns as the UI without animation or the online transport. */
export async function runHeadlessGame(
  board: GameState,
  updateGameState: (board: GameState) => void,
  options: HeadlessGameOptions = {}
): Promise<HeadlessGameResult> {
  const maxCircles = options.maxCircles ?? DEFAULT_MAX_CIRCLES;

  setHeadlessRun(true);
  resetSimLog();
  setSimLogBoard(board);
  try {
    if (!board.gameStarted) gameStart(board, updateGameState);
    for (;;) {
      if (Math.max(...board.players.map((p) => p.circles)) >= maxCircles) {
        return { stopReason: 'circle-cap', turnsPlayed: board.turns };
      }

      await driveOneTurn(board, updateGameState);

      if (board.gameOver) {
        return { stopReason: 'game-over', turnsPlayed: board.turns };
      }
    }
  } finally {
    setHeadlessRun(false);
    setSimLogBoard(null);
  }
}
