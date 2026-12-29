import { GameState } from '../game/GameState';
import { showScreenWithFog } from '../utils/screenStore';
import { showBattleScreen } from '../game/battleGrid/battleResolution';
import { isHeadlessRun } from '../utils/headlessStore';
import { formatArmy, HORDE_EMOJI } from '../utils/formatArmy';
import { KNIGHT_FAME, KARMA_HOSTILE_ENCOUNTER_MULTIPLIER, KARMA_BLESSED_HOSTILE_MULTIPLIER, UPRISING_ENCOUNTER_MULT } from '../game/constants';
import { isCursed, isBlessed } from '../utils/karma';
import { currentYear, eventInForce } from '../game/yearCore';
import { t } from '../i18n';
import { playerSpanHtml } from '../utils/html';

/** Whether bandits lie in wait on the empty road this roll ends on. */
export function drawsAmbush(board: GameState): boolean {
  const player = board.activePlayer;

  // No ambushes during the game's first two years
  if (currentYear(board) <= 2) return false;

  if (player.fame <= KNIGHT_FAME) return false;
  if (player.armyPower <= 15) return false;

  // Max 1 per year
  if ((player.ambushEncounters ?? 0) >= 1) return false;
  const encounterChance =
    (1 / 14) *
    (eventInForce(board, 'bandits') ? UPRISING_ENCOUNTER_MULT : 1) *
    (isCursed(player) ? KARMA_HOSTILE_ENCOUNTER_MULTIPLIER : isBlessed(player) ? KARMA_BLESSED_HOSTILE_MULTIPLIER : 1);
  return Math.random() < encounterChance;
}

export function startAmbushEncounter(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void
): boolean {
  const player = board.activePlayer;
  player.ambushEncounters = (player.ambushEncounters ?? 0) + 1;
  updateGameState(board);

  // The ambushers field 50–70% of the player's units, tier by tier -- the
  // same roll the total used to get, so a mounted player is waylaid by
  // mounted bandits.
  const scale = () => 0.5 + Math.random() * 0.2;
  const attackerRiders = Math.round(scale() * player.riders);
  const attackerMilitia = Math.max(attackerRiders > 0 ? 0 : 1, Math.round(scale() * player.militia));
  const attackerUnits = attackerMilitia + attackerRiders;

  const startBattle = () => {
    showBattleScreen(
      {
        mode: 'ambush',
        attacker: player,
        ambushAttackerUnits: attackerUnits,
        ambushAttackerRiders: attackerRiders,
        gameState: board,
        updateGameState,
        onClose: onContinue,
      },
      {
        screenType: 'ambush-battle',
        ambushAttackerUnits: attackerUnits,
        ambushAttackerRiders: attackerRiders,
      }
    );
  };

  // No decision here -- an ambush always has to be fought, so there's
  // nothing for a bot or a headless run to do but go straight to the battle.
  if (player.isComputer || isHeadlessRun()) {
    startBattle();
    return true;
  }

  showScreenWithFog({
    screenType: 'ambush',
    background: 'assets/screens/ambush.jpg',
    title: t('ambushEncounter.title'),
    fade: true,
    spriteImage: 'assets/figures/npc-brigand.webp',
    spriteNoRing: true,
    spriteWhole: true,
    htmlMessage: t('ambushEncounter.message', {
      playerSpan: playerSpanHtml(player.name, player.color),
      squad: formatArmy(attackerMilitia, attackerRiders, HORDE_EMOJI),
    }),
    buttons: [{ label: t('ambushEncounter.defend'), onClick: startBattle }],
  });

  return true;
}
