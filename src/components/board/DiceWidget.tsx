import React, { useEffect, useRef, useState } from 'react';
import ReactDice, { ReactDiceRef } from 'react-dice-complete';
import '../../styles/dice.css';
import { closeModal, consumeForcedRoll } from '../../utils/diceStore';
import { rollDice } from '../../game/Dice';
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
  rolling: boolean;
  /** Set for a movement roll: draws the whole move, whose event the second die shows. */
  planRoll?: (roll: number) => MovePlan | undefined;
}

export const DiceWidget: React.FC<Props> = ({ onRoll, rolling, planRoll }) => {
  const diceRef = useRef<ReactDiceRef>(null);
  const [plan, setPlan] = useState<MovePlan>();

  useEffect(() => {
    if (!rolling) return;
    const rolled = consumeForcedRoll() ?? rollDice();
    const planned = planRoll?.(rolled);
    const roll = planned?.roll ?? rolled;
    setPlan(planned);
    diceRef.current?.rollAll([roll]);
    const hold = planned && eventFace(planned) !== 'nothing' ? EVENT_HOLD_MS : HOLD_MS;
    const timer = setTimeout(() => {
      closeModal();
      onRoll(roll, planned);
    }, ROLL_TIME_MS + hold);
    return () => clearTimeout(timer);
  }, [rolling]);

  if (!rolling) return null;

  return (
    <div className="dice-container">
      <ReactDice numDice={1} ref={diceRef} {...DICE_PROPS} />
      {plan && <EventDie face={eventFace(plan)} rollSeconds={ROLL_TIME_MS / 1000} />}
    </div>
  );
};
