import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { playerScore } from '../game/score';
import {
  DRAGON_MERCY_SCORE_RATIO,
  KARMA_HOSTILE_ENCOUNTER_MULTIPLIER,
  KARMA_CURSED_ENCOUNTER_MULTIPLIER,
  KARMA_BLESSED_HOSTILE_MULTIPLIER,
  UPRISING_ENCOUNTER_MULT,
} from '../game/constants';
import { isCursed, isBlessed } from '../utils/karma';
import { currentYear, eventInForce } from '../game/yearCore';
import {
  showDragonSkyScreen,
  showDragonAttackScreen,
  showDragonChallengeScreen,
} from '../utils/screenStore';
import { fightDragon, DRAGON_UNITS_THRESHOLD } from './fightDragon';
import { say, narrate } from '../utils/say';
import { checkArtifactProtection } from '../game/artifacts';
import { isHeadlessRun } from '../utils/headlessStore';
import { shouldChallengeDragon } from '../ai/decisions';
import { announce } from '../utils/announce';
import { t } from '../i18n';
import { escapeHtml, playerSpanHtml } from '../utils/html';
import { noteTurnEvent } from '../game/turnSummary';

const ENCOUNTER_CHANCE = 1 / 12;
const MAX_ENCOUNTERS_PER_YEAR = 1;
const FAME_THRESHOLD_ENCOUNTER = 4;
const FAME_THRESHOLD_ATTACK = 5;
const YEAR_THRESHOLD = 3;

/** Whether the Dragon shows up on this roll. */
export function drawsDragon(board: GameState): boolean {
  const player = board.activePlayer;
  if (currentYear(board) <= 4) return false;

  if (player.dragonEncounteredLastTurn) {
    player.dragonEncounteredLastTurn = false;
    return false;
  }

  if ((player.dragonEncounters ?? 0) >= MAX_ENCOUNTERS_PER_YEAR) return false;
  const awake = eventInForce(board, 'dragon') ? UPRISING_ENCOUNTER_MULT : 1;
  return Math.random() < ENCOUNTER_CHANCE * awake * (isCursed(player) ? KARMA_CURSED_ENCOUNTER_MULTIPLIER : 1);
}

export function startDragonEncounter(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void,
  // Cheat: force a dragon *attack* — skip both "soars overhead" outcomes.
  force = false
): boolean {
  const player = board.activePlayer;

  // Cursed (negative-karma) players get the same +125% hostility bump every
  // other roaming-threat odds reuses, clamped since this one starts higher.
  const baseAttackChance = player.fame > FAME_THRESHOLD_ATTACK ? 1 / 2 : 1 / 3;
  const ATTACK_CHANCE =
    isCursed(player)
      ? Math.min(1, baseAttackChance * KARMA_HOSTILE_ENCOUNTER_MULTIPLIER)
      : isBlessed(player)
        ? baseAttackChance * KARMA_BLESSED_HOSTILE_MULTIPLIER
        : baseAttackChance;

  player.dragonEncounters = (player.dragonEncounters ?? 0) + 1;
  player.dragonEncounteredLastTurn = true;

  if (!force) {
    if (player.fame < FAME_THRESHOLD_ENCOUNTER || currentYear(board) <= YEAR_THRESHOLD) {
      updateGameState(board);
      dragonSkyWithSay(board, onContinue);
      return true;
    }

    if (Math.random() >= ATTACK_CHANCE) {
      updateGameState(board);
      dragonSkyWithSay(board, onContinue);
      return true;
    }
  }

  // Dragon attacks!
  if (player.armyPower < DRAGON_UNITS_THRESHOLD) {
    // Nothing to burn -- an attack on a player who owns no tiles would be
    // pure flavor text with no real consequence, so it doesn't happen at
    // all rather than interrupt the turn for nothing.
    if (player.ownedTiles.length === 0) {
      updateGameState(board);
      dragonSkyWithSay(board, onContinue);
      return true;
    }

    // The dragon spares the table's weakest while the strongest is far
    // enough ahead -- burning the poorest player's last tile only widens a
    // gap the King's Grace is already trying to close.
    if (!force && underDragonMercy(board, player)) {
      updateGameState(board);
      dragonSkyWithSay(board, onContinue);
      return true;
    }

    handleWeakPlayerAttack(board, updateGameState, onContinue);
  } else if (isHeadlessRun()) {
    // Fight-or-flee is a real 2-way decision (showDragonChallengeScreen's
    // 2 buttons aren't auto-resolvable) -- same call BotController makes.
    updateGameState(board);
    if (shouldChallengeDragon(player)) {
      announce(player, 'botController.fightTheDragon');
      fightDragon(board, updateGameState);
    } else onContinue();
  } else {
    updateGameState(board);
    showDragonChallengeScreen(
      t('dragonEncounter.descends', {
        playerSpan: playerSpanHtml(player.name, player.color),
      }),
      () => fightDragon(board, updateGameState),
      onContinue,
      t('dragonEncounter.flee')
    );
  }

  return true;
}

/** True when `player` is the weakest by power score and the strongest is at
 * least DRAGON_MERCY_SCORE_RATIO times their score. */
function underDragonMercy(board: GameState, player: Player): boolean {
  if (board.players.length < 2) return false;

  const scores = board.players.map((p) => playerScore(board, p));
  const weakest = Math.min(...scores);
  const strongest = Math.max(...scores);
  if (weakest <= 0) return false;

  return (
    playerScore(board, player) === weakest &&
    strongest >= weakest * DRAGON_MERCY_SCORE_RATIO
  );
}

function dragonSkyWithSay(board: GameState, onContinue: () => void) {
  const player = board.activePlayer;
  // Flavor-only message -- skip it headless so it doesn't clutter the sim log.
  if (!isHeadlessRun()) say(t('dragonEncounter.soarsOverhead'), 'info');
  // The local flavor line above deliberately has no name in it (it's
  // written as what the acting player themself sees) -- observers need one.
  narrate(t('dragonEncounter.narrateSoarsOverhead', { playerName: player.name }));
  // Bots just carry on: the screen would only stall their turn on a click.
  if (player.isComputer) {
    onContinue();
    return;
  }

  showDragonSkyScreen(onContinue, player.name, player.color);
}

function handleWeakPlayerAttack(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void
) {
  const player = board.activePlayer;
  noteTurnEvent(t('summaryLog.dragonAttack'));

  const protection = checkArtifactProtection(player, 'dragon-attack');
  if (protection.saved) {
    const savedMessage = t('dragonEncounter.savedByArtifact', {
      playerName: player.name,
      artifactName: protection.artifact!.name,
      emoji: protection.artifact!.emoji,
    });
    say(savedMessage, 'success');
    updateGameState(board);
    showDragonAttackScreen(escapeHtml(savedMessage), onContinue);
    return;
  }

  let mostExpensiveIdx: number | null = null;
  let maxGold = -1;
  for (const idx of player.ownedTiles) {
    const tile = board.tiles[idx];
    if (!tile || tile.owner !== player.id || tile.isYielded) continue;
    const gold = tile.currentPrice.gold;
    if (gold > maxGold) {
      maxGold = gold;
      mostExpensiveIdx = idx;
    }
  }

  let message: string;

  // Also reached when every owned tile is yielded (under the King's
  // protection, same as Plague) and so skipped by the loop above, not just
  // a stale/invalid ownedTiles index (a tile gone, or no longer this
  // player's).
  if (mostExpensiveIdx === null) {
    message = escapeHtml(t('dragonEncounter.attacksYou'));
    say(t('dragonEncounter.attackedNothingToBurn', { playerName: player.name }), 'error');
  } else {
    const tile = board.tiles[mostExpensiveIdx];
    const tileName = tile.name;
    const tileSpan = playerSpanHtml(tileName, tile.groupColor);

    if (tile.level === 1) {
      // Nothing left to downgrade: the tile stays, its whole garrison burns.
      message = t('dragonEncounter.burnsYourGarrison', { tileName: tileSpan });
      tile.garrison = 0;
      say(t('dragonEncounter.garrisonKilled', { playerName: player.name, tileName }), 'error');
    } else {
      message = t('dragonEncounter.burnsYourTile', { tileName: tileSpan });
      // Half the garrison burns with the level. Set while the tile is still
      // owned, so the setter splits the loss across militia and riders.
      tile.garrison = Math.floor(tile.garrison / 2);
      tile._level = tile.level - 1;
      say(
        t('dragonEncounter.tileDamaged', { playerName: player.name, tileName, level: tile._level }),
        'error'
      );
    }
  }

  updateGameState(board);
  showDragonAttackScreen(message, onContinue);
}
