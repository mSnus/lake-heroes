import { GameState } from '../game/GameState';
import { endSmouldering } from '../game/tileOwnership';
import { gameEvent } from '../utils/events';
import { say } from '../utils/say';
import { DRAGON_UNITS_THRESHOLD, offerDragonChallenge, fightDragon } from './fightDragon';
import { isHeadlessRun } from '../utils/headlessStore';
import { shouldChallengeDragon, planGarrisonWithdrawal } from '../ai/decisions';
import { setEndTurn } from '../utils/endTurnStore';
import { releasePrisonerOfWar } from './releasePrisonerOfWar';
import { getPrisonProtectionArtifact } from '../game/artifacts';
import { endYear, startNewYear, yearForRound } from '../game/year';
import { beginHarvestTurn } from './harvest';
import { buyUnits } from './buyUnits';
import { planTurnHire, planGarrisonRecruits, pickTilesToTakeBack } from '../ai/botPlans';
import { takeTileBack } from './yieldTile';
import { setTileGarrison } from './garrisonTile';
import { upgradeSquad, maxUpgradable } from './upgradeSquad';
import { formatArmy } from '../utils/formatArmy';
import { announce } from '../utils/announce';
import { setGameMessage } from '../utils/gameMessage';
import { openStream } from '../online/stream';
import { t } from '../i18n';
import { startTurnSummary } from '../game/turnSummary';

/**
 * Everything that belongs to the player whose turn is STARTING: their per-turn
 * flag resets, their tiles' income, the round bump, the prison tick, and the
 * dragon challenge offer.
 *
 * Split out of endTurn because endTurn advances activePlayerIndex first, so all
 * of this already operated on the *incoming* player. Offline that distinction
 * is invisible -- the same browser does both. Online it is the whole point:
 * this half has to run on the incoming player's own machine, or their dragon
 * prompt and dice would open in the previous player's browser.
 *
 * Idempotent via board.turnStarted, so applying the same synced state twice
 * cannot collect the income twice.
 */
export function beginTurn(board: GameState, updateGameState: (board: GameState) => void) {
  if (board.turnStarted) return;
  board.turnStarted = true;
  startTurnSummary(board);

  // From here until endTurn, this client's narration is streamed to the other
  // players (online/stream.ts decides whether it is actually ours to narrate).
  openStream(board);

  if (board.stickyMessageOwner === board.activePlayer.id) board.stickyMessageOwner = null;
  setGameMessage(board, '');
  board.activePlayer.hasClaimedThisTurn = false;
  board.activePlayer.hasConsideredClaimThisTurn = false;
  board.activePlayer.hasResolvedTileEncounterThisTurn = false;
  board.activePlayer.hasCheckedKingsContractThisTurn = false;
  board.activePlayer.upgradesThisTurn = 0;
  board.activePlayer.garrisonSpentThisTurn = 0;
  board.activePlayer.tookFromGarrisonsThisTurn = false;
  board.activePlayer.owedToll = 0;
  board.activePlayer.hasSettledTollThisTurn = false;
  board.activePlayer.hasLootedThisTurn = false;
  board.activePlayer.lootedTileThisTurn = undefined;
  board.activePlayer.hiredThisTurn = undefined;
  endSmouldering(board, board.activePlayer);

  if (board.activePlayerIndex === 0) {
    // The last player's turn just ended, so this is also where the shared
    // calendar ticks over -- ahead of the prison-skip check below, which is
    // what makes a turn spent in jail still pass the time. The year's last
    // day is followed by a Harvest round, which is not a day itself.
    if (board.harvest) {
      board.harvest = false;
      board.round++;
      startNewYear(board);
    } else if (yearForRound(board.round + 1) > yearForRound(board.round)) {
      board.harvest = true;
      endYear(board);
    } else {
      board.round++;
    }

    console.debug(`Round ${board.round}`, board.players);
  }

  if (board.harvest) {
    beginHarvestTurn(board, updateGameState);
    return;
  }

  if (board.activePlayer.turnsToSkip > 0) {
    const player = board.activePlayer;
    player.turnsToSkip--;
    board.skippingTurn = true;

    // Released this tick (was their last skipped turn) -- pay a fine to quit
    // the prison, same as a real jailbreak. Doesn't apply to a Prisoner of
    // War's release, which already has its own separate ransom ritual right
    // after this block.
    if (player.turnsToSkip === 0 && !player.isPrisonerOfWar) {
      const prisonArtifact = getPrisonProtectionArtifact(player);
      const keptBefore = player.prisonExtraTurn;
      player.prisonExtraTurn = false;
      if (prisonArtifact) {
        setGameMessage(
          board,
          t('endTurn.prisonFineWaived', {
            playerName: player.name,
            artifactName: prisonArtifact.name,
            emoji: prisonArtifact.emoji,
          })
        );
        say(t('endTurn.prisonFineWaivedToast', { playerName: player.name, artifactName: prisonArtifact.name }), 'info');
      } else if (player.gold < 10 && !keptBefore) {
        // No gold for a bribe: one more turn in prison, then the guards let them go.
        player.prisonExtraTurn = true;
        player.turnsToSkip = 1;
        setGameMessage(board, t('endTurn.dwellsInPrison', { playerName: player.name }));
        say(t('endTurn.dwellsInPrison', { playerName: player.name }), 'info');
      } else if (player.gold < 10) {
        setGameMessage(board, t('endTurn.prisonConvinces', { playerName: player.name }));
        say(t('endTurn.prisonConvincesToast', { playerName: player.name }), 'info');
      } else {
        const fine = Math.round(player.gold / 4 / 10) * 10;
        if (fine === 0) {
          setGameMessage(board, t('endTurn.prisonConvinces', { playerName: player.name }));
          say(t('endTurn.prisonConvincesToast', { playerName: player.name }), 'info');
        } else {
          player.gold -= fine;
          setGameMessage(board, t('endTurn.prisonGoldFine', { playerName: player.name, fine }));
          say(t('endTurn.prisonGoldFineToast', { playerName: player.name, fine }), 'info');
        }
      }
    } else {
      setGameMessage(board, t('endTurn.dwellsInPrison', { playerName: player.name }));
      say(t('endTurn.dwellsInPrison', { playerName: player.name }), 'info');
    }

    updateGameState(board);
    setEndTurn();
    return;
  }

  board.skippingTurn = false;

  // A prisoner of war who has served their skipped turn is ransomed by the King
  // before they roll to leave prison.
  if (board.activePlayer.isPrisonerOfWar) {
    releasePrisonerOfWar(board);
    updateGameState(board);
  }

  if (board.activePlayer.isComputer) {
    const player = board.activePlayer;
    const withdrawal = planGarrisonWithdrawal(board, player);
    if (withdrawal.length > 0) {
      announce(player, 'botController.takeFromGarrisons', {
        amount: withdrawal.reduce((sum, w) => sum + w.amount, 0),
      });
      for (const { tile, amount } of withdrawal) setTileGarrison(board, player, tile, tile.garrisonMilitia - amount);
      player.tookFromGarrisonsThisTurn = true;
      if (player.isKnight) upgradeSquad(board, maxUpgradable(player, player.militia), updateGameState);
    }

    for (const tile of pickTilesToTakeBack(board, board.activePlayer)) {
      takeTileBack(board, board.activePlayer, tile);
    }

    const hire = planTurnHire(board.activePlayer, board);
    if (hire.riders > 0) buyUnits(board, hire.riders, updateGameState, 'riders');
    if (hire.militia > 0) buyUnits(board, hire.militia, updateGameState, 'militia');

    const recruits = planGarrisonRecruits(board, board.activePlayer);
    for (const { tile, amount } of recruits) {
      setTileGarrison(board, board.activePlayer, tile, tile.garrisonMilitia + amount);
    }

    const recruited = recruits.reduce((sum, r) => sum + r.amount, 0);
    if (recruited > 0) buyUnits(board, recruited, updateGameState, 'militia');
  }

  if (
    board.activePlayer.armyPower >= DRAGON_UNITS_THRESHOLD &&
    !board.activePlayer.hasBeenOfferedDragonChallenge
  ) {
    board.activePlayer.hasBeenOfferedDragonChallenge = true;
    say(
      t('endTurn.enoughToChallengeDragon', {
        playerName: board.activePlayer.name,
        army: formatArmy(board.activePlayer.militia, board.activePlayer.riders),
      }),
      'info'
    );
    setGameMessage(board, t('endTurn.dragonGuardsGold'));
    updateGameState(board);
    // Fight-or-flee is a real 2-way decision -- same call BotController
    // makes, and the same one startDragonEncounter's headless branch uses.
    if (isHeadlessRun()) {
      if (shouldChallengeDragon(board.activePlayer)) {
        announce(board.activePlayer, 'botController.fightTheDragon');
        fightDragon(board, updateGameState);
      }

      return;
    }

    offerDragonChallenge(board, updateGameState, () => gameEvent('showDice', null));
    return;
  }

  updateGameState(board);
  gameEvent('showDice', null);
}
