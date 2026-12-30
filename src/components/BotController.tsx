import { isLocallyDriven } from '../game/seats';
import { useEffect } from 'react';
import { GameState } from '../game/GameState';
import { ScreenConfig, useScreen } from '../utils/screenStore';
import { useModal, startDiceRoll } from '../utils/diceStore';
import { isHalted } from '../utils/haltStore';
import { gameEvent } from '../utils/events';
import { endTurn } from '../actions/endTurn';
import { nextBotDecision } from '../ai/botTurn';
import { useTransitionPhase } from '../utils/transitionStore';

// Matches the ~600ms auto-roll delay BattleScreen already uses for NPC sides.
const BOT_ACTION_DELAY_MS = 600;
// Closing a result screen gets a beat longer, so a human watching has time
// to read the outcome before it's dismissed.
const BOT_CLOSE_DELAY_MS = 800;

interface BotAction {
  run: () => void;
  delayMs: number;
}

function action(run: () => void, delayMs: number = BOT_ACTION_DELAY_MS): BotAction {
  return { run, delayMs };
}

interface Props {
  gameState: GameState | null;
  updateGameState: (gs: GameState) => void;
}

interface BotContext {
  board: GameState;
  screen: ScreenConfig | null;
  diceActive: boolean;
  rolling: boolean;
  updateGameState: (gs: GameState) => void;
}

function computeNextBotAction(ctx: BotContext): BotAction | null {
  const { board, screen, diceActive, rolling, updateGameState } = ctx;
  if (rolling) return null;

  // Combat and the human's year announcement have their own controls.
  // Single-button notices (e.g. prison or rewards) need only acknowledgement.
  if (screen) {
    if (screen.content || board.harvest || screen.buttons?.length !== 1) return null;
    return action(screen.buttons[0].onClick, BOT_CLOSE_DELAY_MS);
  }

  const decision = nextBotDecision(board, updateGameState);
  switch (decision?.kind) {
    case 'roll':
      return diceActive ? action(startDiceRoll) : null;
    case 'act':
      return action(decision.run);
    case 'end':
      return action(() => {
        gameEvent('displayTile', {});
        endTurn(board, updateGameState);
      });
    default:
      return null;
  }
}

export function BotController({ gameState, updateGameState }: Props) {
  const screen = useScreen();
  const { active: diceActive, rolling } = useModal();
  const transitionPhase = useTransitionPhase();

  useEffect(() => {
    const player = gameState?.activePlayer;
    // isLocallyDriven: online, exactly one client drives each bot (the host),
    // or every connected player would run the same bot turn independently.
    // Offline it is always true, so this is unchanged for a local game.
    if (
      !gameState ||
      gameState.gameOver ||
      !player?.isComputer ||
      !isLocallyDriven(player, gameState)
    )
      return;

    // A screen still behind the black transition would be dismissed before anyone saw it.
    if (transitionPhase !== 'idle') return;

    const nextAction = computeNextBotAction({
      board: gameState,
      screen,
      diceActive,
      rolling,
      updateGameState,
    });
    if (!nextAction) return;

    // Re-checked inside the timer, not just here: the game can be torn down
    // during the delay, and this action captures the board it was planned for.
    const t = setTimeout(() => {
      if (isHalted() || gameState.gameOver || gameState.activePlayer !== player) return;
      nextAction.run();
    }, nextAction.delayMs);
    return () => clearTimeout(t);
  }, [gameState, screen, diceActive, rolling, transitionPhase, updateGameState]);

  return null;
}
