import { GameState } from '../game/GameState';
import { showScreenWithFog, clearScreen } from '../utils/screenStore';
import { afterEncounter, prepareFight } from './fight';
import { Battle, UpdateBoard, waitFor } from '../game/turn';
import { getPlayerImageSrc } from '../game/PlayerOptions';
import { formatArmy } from '../utils/formatArmy';
import { isHeadlessRun } from '../utils/headlessStore';
import { shouldAttackCaravan } from '../ai/decisions';
import { rollCaravanPrize, CaravanPrize } from '../game/caravanPrize';
import { announce } from '../utils/announce';
import { currentYear } from '../game/year';
import { narrate, say } from '../utils/say';
import { t } from '../i18n';
import { playerSpanHtml } from '../utils/html';
import { isBlessed } from '../utils/karma';
import { KARMA_BLESSED_CARAVAN_MULTIPLIER } from '../game/constants';

/** Share of the escort its cargo is worth that actually stands and fights:
 * with the 70-100% escort roll, 63-90% of the player's own army. */
const CARAVAN_GUARD_RATIO = 0.9;

/** Whether a caravan crosses the empty road this roll ends on. */
export function drawsCaravan(board: GameState): boolean {
  const player = board.activePlayer;

  // No caravans during the game's first two years
  if (currentYear(board) <= 2) return false;

  // Not enough units to threaten a caravan -- needs at least half the
  // militia cap filled, not just some flat minimum.
  if (player.units < player.armyCapacity.militia / 2) return false;

  // No back-to-back
  if (player.caravanEncounteredLastTurn) {
    player.caravanEncounteredLastTurn = false;
    return false;
  }

  // Max 1 per year
  if ((player.caravanEncounters ?? 0) >= 1) return false;
  return Math.random() < (1 / 6) * (isBlessed(player) ? KARMA_BLESSED_CARAVAN_MULTIPLIER : 1);
}

export function startCaravanEncounter(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void,
  // Cheat: guarantee one prize kind is present.
  force?: 'gold' | 'slaves' | 'horses'
): boolean {
  const player = board.activePlayer;
  player.caravanEncounters = (player.caravanEncounters ?? 0) + 1;
  player.caravanEncounteredLastTurn = true;
  updateGameState(board);

  // The escort mirrors the player's own army tier by tier -- the same
  // 70-100% roll the total used to get, drawn once per tier so a mounted
  // player meets mounted guards. The cargo is priced off that full escort,
  // but only CARAVAN_GUARD_RATIO of it actually turns out to fight.
  const scale = () => 0.7 + Math.random() * 0.3;
  const rawRiders = scale() * player.riders;
  const rawMilitia = scale() * player.militia;

  const escortRiders = Math.floor(rawRiders);
  const escortMilitia = Math.max(escortRiders > 0 ? 0 : 1, Math.floor(rawMilitia));
  const prizeUnits = escortMilitia + escortRiders;

  // Rounded off the raw figure, not off the escort -- flooring twice would
  // compound into a bigger cut than CARAVAN_GUARD_RATIO asks for.
  const defendingRiders = Math.floor(rawRiders * CARAVAN_GUARD_RATIO);
  const defendingMilitia = Math.max(
    defendingRiders > 0 ? 0 : 1,
    Math.floor(rawMilitia * CARAVAN_GUARD_RATIO)
  );
  const defendingUnits = defendingMilitia + defendingRiders;
  // A caravan's cargo is a mix -- gold, slaves and (for a Knight) horses,
  // each rolled on its own odds. The cheat guarantees its named kind is
  // present without suppressing the others.
  const prize: CaravanPrize = rollCaravanPrize(prizeUnits, player.isKnight);
  if (force) {
    const forced = rollCaravanPrize(prizeUnits, true);
    if (force === 'gold' && prize.gold <= 0) prize.gold = forced.gold || 100 * prizeUnits;
    if (force === 'slaves' && prize.slaves <= 0) prize.slaves = forced.slaves || 1;
    if (force === 'horses' && prize.horses <= 0) prize.horses = forced.horses || 1;
  }

  return offerCaravan(board, updateGameState, onContinue, {
    kind: 'caravan',
    guards: defendingUnits,
    riders: defendingRiders,
    prize,
  });
}

export function offerCaravan(
  board: GameState,
  updateGameState: UpdateBoard,
  onContinue: () => void,
  caravan: Extract<Battle, { kind: 'caravan' }>
): boolean {
  const player = board.activePlayer;
  const { guards: defendingUnits, prize } = caravan;
  const startBattle = () => prepareFight(board, updateGameState, caravan, onContinue)();

  if (player.isComputer || isHeadlessRun()) {
    if (shouldAttackCaravan(player, defendingUnits)) {
      announce(player, 'botController.attackTheCaravan');
      startBattle();
    } else {
      say(t('caravanEncounter.narrateLetPass', { playerName: player.name }), 'info');
      onContinue();
    }

    return true;
  }

  waitFor(board, updateGameState, { kind: 'intercept', caravan }, afterEncounter(board));
  const caravanDesc = describeCaravanCargo(prize);

  showScreenWithFog({
    screenType: 'caravan',
    background: 'assets/screens/caravan.jpg',
    spriteImage: getPlayerImageSrc(player.image, player.isKnight),
    // The caravan art is busy enough without SpriteCircleIcon's gilded ring
    // on top of the sprite.
    spriteNoRing: true,
    fade: true,
    htmlMessage: t('caravanEncounter.message', {
      playerSpan: playerSpanHtml(player.name, player.color),
      gold: player.gold,
      army: formatArmy(player.militia, player.riders),
      caravanDesc,
    }),
    buttons: [
      {
        label: t('caravanEncounter.letThemPass'),
        onClick: () => {
          narrate(t('caravanEncounter.narrateLetPass', { playerName: player.name }));
          clearScreen();
          onContinue();
        },
      },
      { label: t('caravanEncounter.attack'), onClick: startBattle },
    ],
  });

  return true;
}

/** The cargo line on the encounter screen -- zero components are left out
 * entirely, so a gold-only caravan reads exactly as it always did. */
export function describeCaravanCargo(prize: CaravanPrize): string {
  const parts: string[] = [];
  if (prize.gold > 0) parts.push(t('caravanEncounter.ofGoodsWorth', { prize: prize.gold }));
  if (prize.slaves > 0) parts.push(t('caravanEncounter.bringingChains', { prize: prize.slaves }));
  if (prize.horses > 0) parts.push(t('caravanEncounter.drivingHorses', { prize: prize.horses }));
  return parts.join(t('caravanEncounter.cargoJoin'));
}
