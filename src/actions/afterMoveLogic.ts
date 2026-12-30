import React from 'react';
import { Tile } from '../game/Tile';
import { Player } from '../game/Player';
import { GameState } from '../game/GameState';
import { becomeBeggar } from './becomeBeggar';
import { showScreen, showPrisonScreen, clearScreen } from '../utils/screenStore';
import { markReady, waitFor } from '../game/turn';
import { isHeadlessRun } from '../utils/headlessStore';
import { say, sayInTopic, closeTopic } from '../utils/say';
import { currentYear } from '../game/year';
import { changeKarma } from '../utils/karma';
import { changeStars } from '../utils/stars';
import { fightTile } from './fightTile';
import { sellTile } from './sellTile';
import { claimUndefendedTile, razeUndefendedTile } from './claimUndefendedTile';
import { HeroHourScreen } from '../components/screens/HeroHourScreen';
import { TollScreen } from '../components/screens/TollScreen';
import { computeFeeOptions, FeeOptions } from './feeOptions';
import { checkZombieAmbushEncounter } from './zombieAmbushEncounter';
import { setGameMessage } from '../utils/gameMessage';
import {
  shouldSeekRevenge,
  sortTilesBySacrifice,
  pickHeroHourTarget,
  pickTilesToYield,
  sellResourcesForToll,
  razesInstead,
  razeWillingness,
} from '../ai/decisions';
import { yieldTile } from './yieldTile';
import { prepareFight } from './fight';
import { announce } from '../utils/announce';
import { isJailed, canRazeJailedTile, razeJailedTile } from './razeJailedTile';
import { noteTollPaid } from '../game/turnSummary';
import { t } from '../i18n';

export function afterMoveLogic(
  board: GameState | null,
  updateGameState: (board: GameState) => void
) {
  if (!board) return;

  const player = board.activePlayer;
  const tile = board.activeTile;

  console.log(`Action: after move logic for ${player.name} on ${tile.name}`, player, tile);

  // Special tiles end the turn here; empty road still gets Hero's Hour below.
  if (!tile.isOwnable && tile.id !== 'road') {
    markReady(board, updateGameState);
    return;
  }

  // Hero's Hour: other players at the same tile with enough units to fight
  // (not at King's Castle — it's neutral ground). Players with 0 units can
  // neither attack nor be attacked. Nobody duels at all before the game's
  // fifth year -- everyone is too green for it, so it's one check on the
  // shared calendar rather than one per hero.
  const heroHourOpen = currentYear(board) > 4;
  const playersHere = board.players.filter(
    (p) => p.id !== player.id && p.position === player.position && p.units > 0
  );
  if (heroHourOpen && playersHere.length > 0 && player.units > 0 && tile.id !== 'king-castle') {
    const tileOwner =
      tile.isOwned() && tile.owner !== player.id
        ? (board.players.find((p) => p.id === tile.owner) ?? null)
        : null;

    if (player.isComputer || isHeadlessRun()) {
      const target = pickHeroHourTarget(player, playersHere);
      if (target) {
        say(
          t('heroHourScreen.decidedToAttack', { playerName: player.name, targetName: target.name }),
          'info'
        );
        // Karma judges the choice to attack, not whether it pays off.
        changeKarma(player, -1);
        const battlefieldUnits = Math.min(player.units, target.units);
        prepareFight(
          board,
          updateGameState,
          { kind: 'duel', opponent: target.id, units: battlefieldUnits },
          () => markReady(board, updateGameState)
        )();
      } else if (tileOwner) {
        showTileEncounterScreen(board, updateGameState);
      } else {
        markReady(board, updateGameState);
      }

      return;
    }

    waitFor(board, updateGameState, { kind: 'meetHeroes' });
    showScreen({
      content: React.createElement(HeroHourScreen, {
        activePlayer: player,
        opponents: playersHere,
        tile,
        tileOwner,
        gameState: board,
        updateGameState,
        onFightDone: () => markReady(board, updateGameState),
        onGreetDone: () => {
          if (tileOwner) {
            showTileEncounterScreen(board, updateGameState);
          } else {
            clearScreen();
            markReady(board, updateGameState);
          }
        },
      }),
    });
    return;
  }

  if (!tile.isOwnable) {
    markReady(board, updateGameState);
    return;
  }

  if (tile.isOwned() && tile.owner !== player.id) {
    if (tile.isYielded) {
      say(
        t('afterMoveLogic.enjoysYieldedVisit', { playerName: player.name, tileName: tile.name }),
        'info'
      );
      markReady(board, updateGameState);
      return;
    }

    // Already paid/fought/accepted the loss this turn -- a reload before End
    // Turn was clicked would otherwise re-derive and re-show the same
    // encounter from scratch, since turnPhase is still 'after-move' and
    // (short of a win) tile ownership hasn't changed.
    if (player.hasResolvedTileEncounterThisTurn) {
      markReady(board, updateGameState);
      return;
    }

    showTileEncounterScreen(board, updateGameState);
    return;
  }

  // Landing on an abandoned (zombie-guarded) tile has a chance to ambush the
  // player — resolves like any other battle screen, then falls through to
  // end-turn same as always; the tile itself is untouched either way.
  if (!tile.isOwned() && tile.abandoned) {
    if (checkZombieAmbushEncounter(board, updateGameState, () => markReady(board, updateGameState)))
      return;
  }

  markReady(board, updateGameState);
}

/**
 * Auto-charges as much of the tile's toll as the player can currently
 * afford, transferring gold to the owner immediately -- paying is no
 * longer a choice, only whether to also seek revenge afterward is (see
 * showTileEncounterScreen). `player.owedToll` remembers what's still due
 * across repeated calls this encounter (e.g. after selling a tile to help
 * cover it), so re-entering never charges the same toll twice. Returns the
 * amount still owed after this charge -- 0 means it's fully settled.
 */
export function chargeToll(
  player: Player,
  owner: Player | undefined,
  tile: Tile,
  fee: number
): number {
  const owed = player.owedToll > 0 ? player.owedToll : fee;
  const payNow = Math.min(player.gold, owed);
  if (payNow > 0) {
    player.gold -= payNow;
    if (owner) {
      owner.gold += payNow;
      noteTollPaid(tile.name, owner.name, payNow);
    }

    sayInTopic(
      t('topics.paidToll', { fee: payNow, ownerName: owner?.name ?? '' }),
      t('payFee.paid', {
        playerName: player.name,
        fee: payNow,
        ownerName: owner?.name ?? '',
        tileName: tile.name,
      }),
      'info',
      { actor: player.name, subject: tile.name }
    );
  }

  const remaining = owed - payNow;
  player.owedToll = remaining;
  if (remaining > 0) {
    sayInTopic(
      t('topics.tollShortfall', { remaining }),
      t('afterMoveLogic.tollShortfall', {
        playerName: player.name,
        paid: payNow,
        remaining,
        tileName: tile.name,
      }),
      'warning',
      { actor: player.name, subject: tile.name }
    );
  }

  return remaining;
}

/** Ends the encounter as a prisoner of war -- the toll couldn't be fully
 * covered even after selling everything sellable (or there was nothing to
 * sell at all). Mirrors the old "accept loss" button's consequences
 * exactly, just triggered automatically instead of by manual choice.
 * `owner` -- the tile owner whose toll bankrupted them -- earns a star for
 * taking them prisoner (see utils/stars.ts); undefined only for the
 * defensive case of a toll with no real owner left to credit. */
export function triggerPrisonerOfWar(
  board: GameState,
  updateGameState: (board: GameState) => void,
  owner: Player | undefined
): void {
  const player = board.activePlayer;
  player.owedToll = 0;
  player.isPrisonerOfWar = true;
  if (owner) changeStars(board, owner, 1);
  becomeBeggar(board, updateGameState);
  markReady(board, updateGameState);
  if (!isHeadlessRun() && !board.gameOver) showPrisonScreen(board.gameMessage);
}

/** Show the guards / toll / revenge encounter for the active tile. */
export function showTileEncounterScreen(
  board: GameState,
  updateGameState: (board: GameState) => void
) {
  setGameMessage(board, '');
  const player = board.activePlayer;
  const tile = board.activeTile;
  const owner = board.players.find((p) => p.id === tile.owner);

  if (owner && tile.smouldering) {
    say(t('afterMoveLogic.smoulderingNoToll', { tileName: tile.name }), 'info');
    player.hasResolvedTileEncounterThisTurn = true;
    markReady(board, updateGameState);
    return;
  }

  // A jailed owner collects no fee; the tile can still be attacked from its Tile Card.
  if (owner && isJailed(board, owner)) {
    if (player.isComputer && canRazeJailedTile(board) && shouldSeekRevenge(board, player, tile)) {
      announce(
        player,
        tile.garrison > 0 ? 'botController.fight' : 'botController.takeUndefendedTile',
        {
          tile: tile.shortName,
        }
      );
      razeJailedTile(board, updateGameState);
      return;
    }

    say(t('afterMoveLogic.ownerInPrison', { ownerName: owner.name }), 'info');
    markReady(board, updateGameState);
    return;
  }

  const feeOptions = computeFeeOptions(board, player, tile);
  const { fee, defence, canFight } = feeOptions;

  if (player.isComputer || isHeadlessRun()) {
    resolveBotToll(board, updateGameState, tile, feeOptions);
    return;
  }

  waitFor(board, updateGameState, { kind: 'toll' });
  // An empty garrison means nothing to fight and no one to collect a toll:
  // the same screen offers a free takeover instead.
  if (defence === 0) {
    showScreen({
      content: React.createElement(TollScreen, {
        gameState: board,
        player,
        tile,
        owner,
        fee: 0,
        canFight: false,
        defenceless: true,
        updateGameState,
      }),
    });
    return;
  }

  // A re-entry after the toll was already settled this turn (e.g. after a
  // reload) -- TollScreen reads the live
  // flag itself and goes straight to the peace/revenge choice, charging
  // nothing again.
  let goldBefore: number | undefined;
  if (!player.hasSettledTollThisTurn) {
    goldBefore = player.gold;
    const remaining = chargeToll(player, owner, tile, fee);
    if (remaining <= 0) player.hasSettledTollThisTurn = true;
    updateGameState(board);
  }

  showScreen({
    content: React.createElement(TollScreen, {
      gameState: board,
      player,
      tile,
      owner,
      fee,
      canFight,
      goldBefore,
      updateGameState,
    }),
  });
}

function resolveBotToll(
  board: GameState,
  updateGameState: (board: GameState) => void,
  tile: Tile,
  opts: FeeOptions
): void {
  const player = board.activePlayer;
  const owner = board.players.find((p) => p.id === tile.owner);

  // An empty garrison is a free takeover, not a fight -- same shortcut the
  // real guards screen takes above (see the defence === 0 branch).
  if (opts.defence === 0) {
    if (!razesInstead(board, player, tile)) {
      announce(player, 'botController.takeUndefendedTile');
      claimUndefendedTile(board, updateGameState);
    } else if (Math.random() < razeWillingness(board, player, tile)) {
      announce(player, 'botController.razeTile', { tile: tile.shortName });
      razeUndefendedTile(board, updateGameState);
    } else {
      announce(player, 'botController.noRevenge');
      changeKarma(player, 1, 1);
      player.hasResolvedTileEncounterThisTurn = true;
      closeTopic();
      markReady(board, updateGameState);
    }

    return;
  }

  let remaining = player.hasSettledTollThisTurn ? 0 : chargeToll(player, owner, tile, opts.fee);
  updateGameState(board);

  if (remaining > 0 && (player.food > 0 || player.arms > 0)) {
    announce(player, 'botController.sellResourcesToPayFee');
    sellResourcesForToll(board, player, remaining);
    remaining = chargeToll(player, owner, tile, opts.fee);
    updateGameState(board);
  }

  const toYield = remaining > 0 ? pickTilesToYield(board, player, remaining) : [];
  if (toYield.length) {
    announce(player, 'botController.yieldTilesToPayFee');
    for (const t of toYield) {
      if (remaining <= 0) break;
      yieldTile(board, player, t);
      remaining = chargeToll(player, owner, tile, opts.fee);
    }

    updateGameState(board);
  }

  if (remaining > 0) {
    if (opts.hasSellableTiles) {
      announce(player, 'botController.sellTilesToPayFee');
      for (const t of sortTilesBySacrifice(board, player)) {
        if (remaining <= 0) break;
        sellTile(board, player, t);
        remaining = chargeToll(player, owner, tile, opts.fee);
      }

      updateGameState(board);
    }
  }

  if (remaining > 0) {
    announce(player, 'botController.acceptTheLoss');
    triggerPrisonerOfWar(board, updateGameState, owner);
    return;
  }

  player.hasSettledTollThisTurn = true;
  if (opts.canFight && shouldSeekRevenge(board, player, tile)) {
    announce(
      player,
      razesInstead(board, player, tile) ? 'botController.razeTile' : 'botController.fight',
      { tile: tile.shortName }
    );
    fightTile(board, updateGameState);
  } else {
    announce(player, 'botController.noRevenge');
    changeKarma(player, 1, 1);
    player.hasResolvedTileEncounterThisTurn = true;
    closeTopic();
    markReady(board, updateGameState);
  }
}
