import { useSyncExternalStore } from 'react';
import { rollDice } from '../game/Dice';
import { vibrateDiceRoll } from './vibrateDiceRoll';
import type { MovePlan } from '../actions/movePlan';

type RollOptions =
  | { planRoll: (roll: number) => MovePlan | undefined }
  | { recordRoll: (roll: number) => void };

export type DiceResult = { roll: number; plan?: MovePlan };
type ModalState = {
  active: boolean;
  handler?: (roll: number, plan?: MovePlan) => void;
  options?: RollOptions;
  key: number;
  result?: DiceResult;
};

let state: ModalState = { active: false, key: 0 };
const listeners = new Set<() => void>();

// Cheat-screen "force next roll": makes the next movement die (DiceWidget's
// single-die roll) return this value instead of a random 1-6, then reverts
// to normal randomness.
let forcedRoll: number | null = null;

export function setForcedRoll(value: number): void {
  forcedRoll = value;
}

function emit() {
  listeners.forEach((l) => l());
}

export function showDice(handler: NonNullable<ModalState['handler']>, options: RollOptions) {
  if (state.active) {
    console.log('Dice already shown');
    return;
  }

  state = { active: true, handler, options, key: state.key + 1 };
  emit();
}

export function closeModal() {
  console.log('Closing dice modal');
  state = { active: false, key: state.key };
  emit();
}

export function startDiceRoll() {
  if (!state.active || state.result || !state.options) return;
  // Called directly from the click/keypress handler, so this is still
  // within the user-gesture window the Vibration API requires on Chrome.
  vibrateDiceRoll();
  // Commit before animation. A re-mount must never draw another outcome.
  const rolled = forcedRoll ?? rollDice();
  forcedRoll = null;
  const { options } = state;
  const plan = 'planRoll' in options ? options.planRoll(rolled) : undefined;
  if ('recordRoll' in options) options.recordRoll(rolled);
  state = { ...state, result: { roll: plan?.roll ?? rolled, plan } };
  emit();
}

export function useModal() {
  const modal = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state
  );
  return { ...modal, rolling: !!modal.result };
}

/** Reward and loot dice have their own handlers. Only dismiss movement input. */
export function closeMovementDice() {
  if (state.options && 'planRoll' in state.options) closeModal();
}
