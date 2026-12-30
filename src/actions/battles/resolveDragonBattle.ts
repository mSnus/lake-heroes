import { GameState } from '../../game/GameState';
import { Player } from '../../game/Player';
import { DRAGON_TIE_LOSS } from '../../game/constants';
import { ArmyLoss, BattleResolution, BattleOutcome, logBattleSummary, tallyArmy, armyLostStr, applyArmyLoss } from './common';
import { recordStatEvent } from '../../game/statistics';
import { setGameMessage } from '../../utils/gameMessage';
import { t } from '../../i18n';
import { noteTurnEvent } from '../../game/turnSummary';

/**
 * Resolve the dragon challenge.
 * - Win: game is won.
 * - Tie: attacker loses DRAGON_TIE_LOSS units.
 * - Defeat: attacker loses every unit that fell (the whole army, unless they
 *   escaped and kept their reserves), but keeps their gold.
 */
export function resolveDragonBattle(
  board: GameState,
  attacker: Player,
  attackerUnitsKilled: ArmyLoss,
  outcome: BattleOutcome
): BattleResolution {
  const armyBefore = tallyArmy(attacker);
  const goldBefore = attacker.gold;

  recordStatEvent(board, attacker, 'dragon');
  noteTurnEvent(t('summaryLog.dragonFight'));

  let message = '';
  let victoryBg = false;
  let lostBg = false;

  if (outcome === 'attacker') {
    setGameMessage(board, t('resolveDragonBattle.slaysGameMessage', { attackerName: attacker.name }));
    board.advance({ kind: 'finished' });
    board.winner = attacker.id;
    board.winCondition = 'dragon';
    message = t('resolveDragonBattle.slaysMessage');
    victoryBg = true;
  } else if (outcome === 'tie') {
    const beforeLoss = tallyArmy(attacker);
    attacker.units = Math.max(0, attacker.units - DRAGON_TIE_LOSS);
    const taken = armyLostStr(beforeLoss, attacker);
    setGameMessage(board, t('resolveDragonBattle.woundedGameMessage', { attackerName: attacker.name, army: taken }));
    message = t('resolveDragonBattle.woundedMessage', { army: taken });
    lostBg = true;
  } else {
    const beforeLoss = tallyArmy(attacker);
    applyArmyLoss(attacker, attackerUnitsKilled);
    const loss = armyLostStr(beforeLoss, attacker);
    setGameMessage(
      board,
      t('resolveDragonBattle.defeatedGameMessage', {
        attackerName: attacker.name,
        lossStr: loss ? t('resolveDragonBattle.lostSuffix', { loss }) : '',
      })
    );
    message = loss ? t('resolveDragonBattle.lost', { loss }) : t('resolveDragonBattle.defeated');
    lostBg = true;
  }

  logBattleSummary(attacker, t('resolveDragonBattle.theDragon'), outcome, null, armyBefore, goldBefore);

  return { outcome, message, victoryBg, lostBg };
}
