import type { GameState } from './GameState';
import type { MovePlan } from '../actions/movePlan';
import type { CaravanPrize } from './caravanPrize';

export type UpdateBoard = (board: GameState) => void;

export type Enemy = 'brigands' | 'occupiers' | 'ruins';
export type Battle =
  | { kind: 'duel'; opponent: number; units: number }
  | { kind: 'raid'; tile: number; units: number }
  | { kind: 'ambush'; enemy: Enemy; units: number; riders: number }
  | { kind: 'caravan'; guards: number; riders: number; prize: CaravanPrize }
  | { kind: 'dragon' }
  | { kind: 'tile' };

// Only decisions and already-drawn outcomes belong here. No JSX, callbacks,
// localized HTML, object references, or names of React components.
export type RewardSource = 'sphynx' | 'treasure' | 'tavern' | 'loot';
export type PendingAction =
  | { kind: 'challenge'; surprise: boolean }
  | { kind: 'intercept'; caravan: Extract<Battle, { kind: 'caravan' }> }
  | { kind: 'fight'; battle: Battle }
  | { kind: 'recruit'; market: 'workers' | 'castle' | 'stables' }
  | { kind: 'trade'; demand: 'food' | 'arms' }
  | { kind: 'rollReward'; source: RewardSource; roll?: number }
  | { kind: 'meetHeroes' }
  | { kind: 'garrison' }
  | { kind: 'toll' };

export type Continuation =
  | { kind: 'roll' }
  | { kind: 'moving'; plan: MovePlan; next: number }
  | { kind: 'landing'; plan: MovePlan }
  | { kind: 'resolve' }
  | { kind: 'ready' };

export type TurnState =
  | Continuation
  | { kind: 'rolling'; plan: MovePlan }
  | { kind: 'pending'; action: PendingAction; then: Continuation }
  | { kind: 'handoff'; fromHarvest: boolean }
  | { kind: 'starting' }
  | { kind: 'skip' }
  | { kind: 'harvest'; stage: 'announce' | 'trade' | 'done' }
  | { kind: 'finished' };

type Kind = TurnState['kind'];
const edges: Record<Kind, readonly Kind[]> = {
  handoff: ['starting'],
  starting: ['roll', 'skip', 'harvest'],
  roll: ['rolling', 'pending'],
  rolling: ['moving'],
  moving: ['moving', 'landing', 'pending'],
  landing: ['resolve', 'pending', 'ready'],
  resolve: ['pending', 'ready'],
  pending: ['pending', 'roll', 'moving', 'landing', 'resolve', 'ready'],
  ready: ['pending', 'handoff'],
  skip: ['handoff'],
  harvest: ['harvest', 'handoff'],
  finished: [],
};

export function canEnd(turn: TurnState): boolean {
  return (
    turn.kind === 'ready' ||
    turn.kind === 'skip' ||
    (turn.kind === 'harvest' && turn.stage === 'done')
  );
}

export function transition(current: TurnState, next: TurnState): TurnState {
  if (current.kind === 'finished') return current;
  if (next.kind === 'finished') return next;
  const wrongContinuation =
    current.kind === 'pending' && next.kind !== 'pending' && next.kind !== current.then.kind;
  if (
    wrongContinuation ||
    !edges[current.kind].includes(next.kind) ||
    (next.kind === 'handoff' && !canEnd(current))
  ) {
    throw new Error(`Invalid turn transition ${current.kind} -> ${next.kind}`);
  }

  return next;
}

export function phaseOf(turn: TurnState): 'before-move' | 'rolling' | 'moving' | 'after-move' {
  switch (turn.kind) {
    case 'rolling':
    case 'moving':
      return turn.kind;
    case 'pending':
      return turn.then.kind === 'moving' ? 'before-move' : phaseOf(turn.then);
    case 'landing':
    case 'resolve':
    case 'ready':
    case 'finished':
      return 'after-move';
    default:
      return 'before-move';
  }
}

export function waitFor(
  board: GameState,
  update: UpdateBoard,
  action: PendingAction,
  then: Continuation = { kind: 'ready' }
) {
  if (board.gameOver) return;
  board.advance({ kind: 'pending', action, then });
  update(board);
}

export function markReady(board: GameState, update: UpdateBoard) {
  if (board.gameOver || canEnd(board.turn)) return;
  board.advance({ kind: 'ready' });
  update(board);
}

// A shop can also be opened manually while waiting for the movement roll.
export function openMarket(board: GameState, update: UpdateBoard, market: 'castle' | 'stables') {
  const turn = board.turn.kind === 'pending' ? board.turn.then : board.turn;
  waitFor(
    board,
    update,
    { kind: 'recruit', market },
    turn.kind === 'roll' ? turn : { kind: 'ready' }
  );
}

export function completeAction(board: GameState, update: UpdateBoard) {
  if (board.turn.kind !== 'pending') return;
  board.advance(board.turn.then);
  update(board);
}
