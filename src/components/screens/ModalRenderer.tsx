import { useModal } from '../../utils/diceStore';
import DiceModal from '../board/DiceModal';

export function ModalRenderer() {
  const { active, handler, planRoll, key, rolling } = useModal();

  if (!active) return null;

  return (
    <DiceModal
      key={key}
      rolling={rolling}
      planRoll={planRoll}
      onRoll={(roll, plan) => handler?.(roll, plan)}
    />
  );
}
