import { useModal } from '../../utils/diceStore';
import DiceModal from '../board/DiceModal';

export function ModalRenderer() {
  const { active, handler, result, key } = useModal();

  if (!active || !result || !handler) return null;

  return <DiceModal key={key} result={result} onRoll={handler} />;
}
