import { GameState } from '../../game/GameState';
import { Player } from '../../game/Player';
import { Tile } from '../../game/Tile';
import { captureTile, grantTile, razeTile } from '../../game/tileOwnership';
import { razesInstead } from '../../ai/decisions';
import { noteTurnEvent } from '../../game/turnSummary';
import { changeFame } from '../../utils/fame';
import { changeKarma } from '../../utils/karma';
import {
  ArmyLoss,
  BattleResolution,
  BattleOutcome,
  logBattleSummary,
  tallyArmy,
  armyLostStr,
  applyArmyLoss,
  applyGarrisonLoss,
} from './common';
import { resolveKingsContractOnClaim } from '../../game/kingsContracts';
import { rewardLiberation } from '../../game/kingdomEvents';
import { makeRoomForClaim } from '../makeRoomForClaim';
import { formatIncome, grantLootPrize } from '../lootTile';
import { lootPrize } from '../../game/income';
import { recordStatEvent } from '../../game/statistics';
import { say } from '../../utils/say';
import { setGameMessage } from '../../utils/gameMessage';
import { t } from '../../i18n';

/** Burn a rival's tile down, plundering half of what was sunk into it; returns the result message. */
export function razeRivalTile(board: GameState, attacker: Player, defender: Player | undefined, tile: Tile, lossStr = ''): string {
  // Read before the raze resets the level.
  const plunder = Math.floor(tile.currentPrice.gold / 2 / 5) * 5;
  razeTile(board, tile);
  attacker.gold += plunder;

  changeKarma(attacker, -1);
  if (defender) {
    changeFame(defender, -1);
    noteTurnEvent(t('summaryLog.razed', { tileName: tile.name, ownerName: defender.name }));
  }

  const plunderStr = plunder > 0 ? t('resolveTileBattle.plunderSuffix', { gold: plunder }) : '';
  setGameMessage(board, t('resolveTileBattle.razedGameMessage', { attackerName: attacker.name, tileName: tile.name, lossStr, plunderStr }));
  return t('resolveTileBattle.razes', { attackerName: attacker.name, tileName: tile.name, lossStr, plunderStr });
}

/**
 * Resolve a battle for a tile.
 * - Win on an unowned tile = CLAIM: attacker loses killed units, pays the
 *   level-1 gold price (units are already spent in the fight), and gains
 *   ownership. New owner's garrison starts empty — they must station troops.
 * - Win on an owned tile = CAPTURE: attacker loses killed units and takes
 *   the tile with its upgrades; it smoulders until the new owner's next turn.
 *   At the tile limit it is RAZED instead (see razesInstead).
 * - Defeat: attacker loses killed units. On an owned tile, the owner's real
 *   garrison takes real losses too (defenderUnitsKilled); on an unowned
 *   (wild-guarded) tile, the guard count is untouched -- they aren't a real
 *   player's army to whittle down.
 * - Tie: no fee; tile drops a level (if above 1); an owned tile's garrison
 *   still takes the losses it suffered defending (wild guards, again,
 *   don't).
 *
 * `defenderUnitsKilled` is already a real militia/riders headcount by the
 * time it reaches here — the grid battle's raw cell losses are rescaled
 * back to real units in BattleScreen (see game/battleGrid/scale.ts) before
 * this resolver is called, so no further rescaling happens here.
 */
export function resolveTileBattle(
  board: GameState,
  attacker: Player,
  defender: Player | undefined,
  tile: Tile,
  attackerUnitsKilled: ArmyLoss,
  defenderUnitsKilled: ArmyLoss,
  outcome: BattleOutcome
): BattleResolution {
  const armyBefore = tallyArmy(attacker);
  const goldBefore = attacker.gold;
  const claiming = !tile.isOwned();
  const razing = razesInstead(board, attacker, tile);

  // A tie leaves the tile owned by the same opponent, same as before the
  // fight -- without this, a reload right after a tied battle would
  // re-derive and re-show the same encounter screen from scratch (see
  // Player.hasResolvedTileEncounterThisTurn).
  attacker.hasResolvedTileEncounterThisTurn = true;

  let message = '';
  let victoryBg = false;
  let lostBg = false;

  if (outcome === 'attacker') {
    const beforeLoss = tallyArmy(attacker);
    applyArmyLoss(attacker, attackerUnitsKilled);
    const killed = armyLostStr(beforeLoss, attacker);
    const lossStr = killed ? t('resolveTileBattle.losingSuffix', { army: killed }) : '';

    if (claiming) {
      // Spoils as from a normal loot, unless this very tile was looted this turn.
      const spoils =
        attacker.lootedTileThisTurn === board.tiles.indexOf(tile) ? null : lootPrize(tile, board);
      const liberation = rewardLiberation(board, attacker, tile);
      makeRoomForClaim(board, attacker, tile);
      grantTile(board, tile, attacker);
      changeFame(attacker, 1);

      message = t('resolveTileBattle.claims', { attackerName: attacker.name, tileName: tile.name, lossStr });
      if (spoils) {
        message += ' ' + t('resolveTileBattle.claimSpoils', { reward: formatIncome(grantLootPrize(attacker, spoils)) });
      }

      const award = resolveKingsContractOnClaim(board, board.tiles.indexOf(tile));
      if (award > 0) {
        attacker.gold += award;
        message += ' ' + t('resolveTileBattle.contractFulfilled', { award });
        say(t('kingdomEvents.contractDone', { playerName: attacker.name, tileName: tile.name, award }), 'success');
      }

      if (liberation > 0) {
        message += ' ' + t('resolveTileBattle.liberated', { gold: liberation });
        say(t('kingdomEvents.liberated', { playerName: attacker.name, tileName: tile.name, gold: liberation }), 'success');
      }

      victoryBg = true;
    } else if (razing) {
      message = razeRivalTile(board, attacker, defender, tile, lossStr);
      victoryBg = true;
    } else {
      makeRoomForClaim(board, attacker, tile);
      captureTile(board, tile, attacker);

      changeKarma(attacker, -1);
      if (defender) changeFame(defender, -1);

      setGameMessage(board, t('resolveTileBattle.capturedGameMessage', { attackerName: attacker.name, tileName: tile.name, lossStr }));
      message = t('resolveTileBattle.captures', { attackerName: attacker.name, tileName: tile.name, lossStr });
      victoryBg = true;
    }
  } else if (outcome === 'defender') {
    const beforeLoss = tallyArmy(attacker);
    applyArmyLoss(attacker, attackerUnitsKilled);
    // Wild guards on an unowned tile aren't a real player's army — a failed
    // claim leaves their numbers untouched. Only a real owner's garrison
    // takes real losses.
    if (!claiming) applyGarrisonLoss(tile, defenderUnitsKilled);
    const killed = armyLostStr(beforeLoss, attacker);
    const lossStr = killed ? t('resolveTileBattle.losingSuffix', { army: killed }) : '';

    setGameMessage(board, t('resolveTileBattle.lostBattleGameMessage', { attackerName: attacker.name, tileName: tile.name, lossStr }));
    message = t('resolveTileBattle.retreats', { attackerName: attacker.name, tileName: tile.name, lossStr });
    lostBg = true;
  } else {
    // A tie on a garrisoned (owned) tile costs the attacker exactly what the
    // battle itself cost them (not the flat defence/4 formula below) and
    // wipes the garrison out entirely, rather than only partially thinning
    // it -- ownership stays with the defender either way. Wild guards on an
    // unowned tile aren't a real player's army, so a tied claim attempt
    // keeps the old flat-formula loss and leaves their numbers untouched.
    const beforeLoss = tallyArmy(attacker);
    if (claiming) attacker.units = Math.max(0, attacker.units - Math.floor(tile.defence / 4));
    else applyArmyLoss(attacker, attackerUnitsKilled);
    if (!claiming) tile.garrison = 0;
    const killed = armyLostStr(beforeLoss, attacker);
    const lossStr = killed ? t('resolveTileBattle.losingSuffix', { army: killed }) : '';
    if (tile.level > 1) {
      tile._level = tile.level - 1;
      setGameMessage(
        board,
        t('resolveTileBattle.degradedGameMessage', {
          attackerName: attacker.name,
          tileName: tile.name,
          level: tile.level,
          lossStr,
        })
      );
      message = t('resolveTileBattle.degradedMessage', { tileName: tile.name, lossStr });
    } else {
      setGameMessage(board, t('resolveTileBattle.stalemateGameMessage', { attackerName: attacker.name, tileName: tile.name, lossStr }));
      message = t('resolveTileBattle.armyRetreats', { attackerName: attacker.name, lossStr });
    }
  }

  const opponentName = defender ? defender.name : t('resolveTileBattle.theGuards');

  if (outcome === 'attacker' || outcome === 'defender') {
    recordStatEvent(board, attacker, outcome === 'attacker' ? 'battle-won' : 'battle-lost', opponentName);
  }

  logBattleSummary(attacker, opponentName, outcome, outcome === 'attacker' ? tile.name : null, armyBefore, goldBefore, claiming, razing);

  return { outcome, message, victoryBg, lostBg };
}
