import { GameState } from '../game/GameState';
import { say, sayLocal } from '../utils/say';
import { setEndTurn } from '../utils/endTurnStore';
import { unitCost, scaleCost, canPay, pay } from '../game/resources';
import { UnitTier } from '../game/army';
import { formatArmy } from '../utils/formatArmy';
import { t } from '../i18n';

export function buyUnits(
  board: GameState | null,
  amount: number,
  updateGameState: (board: GameState) => void,
  tier: UnitTier = 'militia',
  // Overrides the gold part of the price -- the Tavern charges a premium
  // over the King's Castle's own (see tavern.ts).
  priceOverride?: number,
  // Zeroes the food/arms cost -- the Workers encounter, gold only.
  goldOnly?: boolean
) {
  if (!board) return;

  const player = board.activePlayer;
  const unit = unitCost(tier, priceOverride, goldOnly);

  if (canPay(player, scaleCost(unit, amount))) {
    const gained = tier === 'riders' ? player.gainRiders(amount) : player.gainMilitia(amount);
    const paid = scaleCost(unit, gained);
    pay(player, paid);
    const before = player.hiredThisTurn ?? { militia: 0, riders: 0 };
    const hired = { ...before, [tier]: before[tier] + gained };
    player.hiredThisTurn = hired;
    const units = [hired.militia > 0 && `🧍${hired.militia}`, hired.riders > 0 && `🐎${hired.riders}`].filter(Boolean);
    say(
      t('buyUnits.bought', {
        playerName: player.name,
        units: units.join(` ${t('common.and')} `) || formatArmy(0, 0),
        army: formatArmy(player.militia, player.riders),
      }),
      'success',
      { topic: 'hire', actor: player.name, replace: before.militia + before.riders > 0 }
    );
    updateGameState(board);
  } else {
    sayLocal(t('buyUnits.notEnoughGold'), 'error');
  }

  setEndTurn();
}
