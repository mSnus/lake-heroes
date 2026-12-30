import React, { useEffect, useRef } from 'react';
import ReactDice, { ReactDiceRef } from 'react-dice-complete';
import '../../styles/dice.css';
import { closeModal, DiceResult } from '../../utils/diceStore';
import { eventFace, MovePlan } from '../../actions/movePlan';
import { EventDie } from './EventDie';

// Must match the rollTime prop passed to ReactDice (in ms)
const ROLL_TIME_MS = 1500;
const HOLD_MS = 200;
/** Long enough to read the event die when something came up. */
const EVENT_HOLD_MS = 900;

const DICE_PROPS = {
  rollDone: () => {},
  faceColor: '#efe5dc',
  dotColor: '#5a3a1a',
  dieSize: 80,
  disableIndividual: true,
  rollTime: 1.5,
  outline: true,
  outlineColor: '#8b6914',
} as const;

interface Props {
  onRoll: (roll: number, plan?: MovePlan) => void;
  result: DiceResult;
}

export const DiceWidget: React.FC<Props> = ({ onRoll, result }) => {
  const diceRef = useRef<ReactDiceRef>(null);
  const { plan, roll } = result;

  useEffect(() => {
    diceRef.current?.rollAll([roll]);
    const hold = plan && eventFace(plan) !== 'nothing' ? EVENT_HOLD_MS : HOLD_MS;
    const timer = setTimeout(() => {
      closeModal();
      onRoll(roll, plan);
    }, ROLL_TIME_MS + hold);
    return () => clearTimeout(timer);
  }, [plan, roll, onRoll]);

  return (
    <div className="dice-container">
      <ReactDice numDice={1} ref={diceRef} {...DICE_PROPS} />
      {plan && <EventDie face={eventFace(plan)} rollSeconds={ROLL_TIME_MS / 1000} />}
    </div>
  );
};
