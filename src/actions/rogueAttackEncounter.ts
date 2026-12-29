import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { showScreenWithFog, clearScreen } from '../utils/screenStore';
import { showBattleScreen } from '../game/battleGrid/battleResolution';
import { isHeadlessRun } from '../utils/headlessStore';
import { razeTile } from '../game/tileOwnership';
import { changeFame } from '../utils/fame';
import { KARMA_CURSED_ENCOUNTER_MULTIPLIER, KARMA_BLESSED_HOSTILE_MULTIPLIER, UPRISING_ENCOUNTER_MULT } from '../game/constants';
import { isCursed, isBlessed } from '../utils/karma';
import { currentYear, eventInForce } from '../game/yearCore';
import { t } from '../i18n';

const BASE_ENCOUNTER_CHANCE = 1 / 28;

// Yielded tiles are under the King's protection -- not a valid target.
const raidableTiles = (board: GameState): number[] =>
  board.activePlayer.ownedTiles.filter((idx) => !board.tiles[idx]?.isYielded);

/** Whether a horde raids the active player on this roll. */
export function drawsRogueAttack(board: GameState): boolean {
  const player = board.activePlayer;
  // No rogue attacks during the game's first two years.
  if (currentYear(board) <= 2) return false;

  // Max 1 per year
  if ((player.rogueAttackEncounters ?? 0) >= 1) return false;

  // Gated on fame alone -- this raids the tile's own garrison, not the
  // player's personal army, so the player's own armyPower/units aren't a
  // relevant precondition.
  if (player.fame < 3) return false;

  if (!raidableTiles(board).length) return false;
  const encounterChance =
    BASE_ENCOUNTER_CHANCE *
    (eventInForce(board, 'bandits') ? UPRISING_ENCOUNTER_MULT : 1) *
    (isCursed(player) ? KARMA_CURSED_ENCOUNTER_MULTIPLIER : isBlessed(player) ? KARMA_BLESSED_HOSTILE_MULTIPLIER : 1);
  return Math.random() < encounterChance;
}

/**
 * Rogue Attack: a roaming horde raids one of the player's own tiles.
 * Goes through the normal BattleScreen duel (brawl or automatic, same rule
 * as any other fight) with a synthetic NPC
 * "horde" Player standing in for the attacker role, so it always auto-rolls
 * regardless of brawl/non-brawl — there's no real entity to click for it.
 * The tile owner's garrison defends as usual (manual click in brawl mode,
 * same as any other tile battle).
 */
export function startRogueAttackEncounter(
  board: GameState,
  updateGameState: (board: GameState) => void,
  onContinue: () => void
): boolean {
  const player = board.activePlayer;

  // A target tile is structurally required: none left means no raid.
  const eligibleTiles = raidableTiles(board);
  if (eligibleTiles.length < 1) return false;
  player.rogueAttackEncounters = (player.rogueAttackEncounters ?? 0) + 1;

  const tileIdx = eligibleTiles[Math.floor(Math.random() * eligibleTiles.length)];
  const tile = board.tiles[tileIdx];
  if (!tile) return false;

  const garrison = tile.garrison;

  // Nothing to defend with — a real BattleScreen duel needs at least one
  // unit on the defending side, so this is an automatic raze, no battle.
  if (garrison <= 0) {
    const tileName = tile.name;
    razeTile(board, tile);
    changeFame(player, -1);
    updateGameState(board);

    // No decision, no battle -- the raze already happened above.
    if (isHeadlessRun()) {
      onContinue();
      return true;
    }

    showScreenWithFog({
      screenType: 'rogue-attack-razed',
      background: 'assets/screens/raid.jpeg',
      title: t('rogueAttack.title'),
      spriteImage: tile.spriteImage,
      fade: true,
      message: t('rogueAttack.razed', { tileName }),
      buttons: [
        {
          label: t('common.continue'),
          onClick: () => {
            clearScreen();
            onContinue();
          },
        },
      ],
    });

    return true;
  }

  const attackFactor = 0.3 + Math.random() * 0.9;
  const hordeUnits = Math.max(1, Math.round(garrison * attackFactor));
  const tileName = tile.name;

  const startBattle = () => {
    const horde = new Player({
      name: t('rogueAttack.horde'),
      color: '#8b5a2b',
      gold: 0,
      units: hordeUnits,
      position: -1,
      image: 'black',
      isComputer: true,
    });

    showBattleScreen(
      { mode: 'rogue', attacker: horde, defender: player, tile, gameState: board, updateGameState, onClose: onContinue },
      { screenType: 'rogue-attack', tileIndex: tileIdx, hordeUnits }
    );
  };

  // No decision here either -- a rogue raid always has to be fought.
  if (player.isComputer || isHeadlessRun()) {
    startBattle();
    return true;
  }

  // Announce the raid before it happens -- same background as an ambush
  // (both are "a hostile force appears" beats), with a button to move on to
  // the actual battle.
  showScreenWithFog({
    screenType: 'rogue-attack-incoming',
    background: 'assets/screens/raid.jpeg',
    title: t('rogueAttack.title'),
    fade: true,
    spriteImage: tile.spriteImage,
    htmlMessage: t('rogueAttack.incoming', { tileName, units: hordeUnits }),
    buttons: [{ label: t('rogueAttack.defend'), onClick: startBattle }],
  });

  return true;
}
