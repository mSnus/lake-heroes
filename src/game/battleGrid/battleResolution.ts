import React from 'react';
import { ArmyLoss, BattleOutcome, BattleResolution, lossTotal } from '../../actions/battles/common';
import { changeKarma } from '../../utils/karma';
import { resolveTileBattle } from '../../actions/battles/resolveTileBattle';
import { resolveRogueAttack } from '../../actions/battles/resolveRogueAttack';
import { resolveCaravanBattle } from '../../actions/battles/resolveCaravanBattle';
import { resolveDragonBattle } from '../../actions/battles/resolveDragonBattle';
import { resolvePlayerBattle } from '../../actions/battles/resolvePlayerBattle';
import { resolveAmbush, AmbushOutcome } from '../../actions/battles/resolveAmbush';
import { resolveRuinsBattle } from '../../actions/battles/resolveRuinsBattle';
import { showTileClaimScreen } from '../../actions/showTileClaimScreen';
import { markReady } from '../../game/turn';
import { showScreen, clearScreen } from '../../utils/screenStore';
import { isHeadlessRun } from '../../utils/headlessStore';
import { getOverrides } from '../../utils/overridesStore';
import { getSettings } from '../../utils/settingsStore';
import { gameEvent } from '../../utils/events';
import { BattleScreen, type BattleScreenProps } from '../../components/screens/BattleScreen';
import { BattleSetup } from './battleSetup';
import { runHeadlessBattle } from './headlessBattle';

/**
 * Which real-game outcome a finished grid battle produces -- gold, fame, tile
 * ownership, casualties, all mutated on the same GameState/Player/Tile
 * instances the caller already holds. Shared by BattleScreen (which then
 * plays the result back through its result screen) and the headless economy
 * simulator (which just needs the mutation, not the screen).
 */
export function dispatchBattleResolution(
  props: BattleScreenProps,
  setup: BattleSetup,
  battleOutcome: BattleOutcome,
  atkKilled: ArmyLoss,
  defKilled: ArmyLoss
): BattleResolution {
  const resolution = resolveBattle(props, setup, battleOutcome, atkKilled, defKilled);
  // The outcome is committed before the result animation. A save taken
  // here must resume the continuation, never reapply casualties or rewards.
  const board = props.gameState;
  if (board.turn.kind === 'pending' && board.turn.action.kind === 'fight') {
    const captured =
      setup.isTile && battleOutcome === 'attacker' && setup.tile?.owner === props.attacker.id;
    board.advance(
      captured
        ? { kind: 'pending', action: { kind: 'garrison' }, then: { kind: 'ready' } }
        : board.turn.then
    );
  }

  // The fight settled the tile itself, so its card closes. After any other win the tile may still be claimed.
  if (resolution.victoryBg && setup.isTile) gameEvent('displayTile', {});

  return resolution;
}

function resolveBattle(
  props: BattleScreenProps,
  setup: BattleSetup,
  battleOutcome: BattleOutcome,
  atkKilled: ArmyLoss,
  defKilled: ArmyLoss
): BattleResolution {
  const { attacker, gameState } = props;
  const {
    isDragon,
    isCaravan,
    isPlayerBattle,
    isAmbush,
    isRuins,
    isRogue,
    isZombieAmbush,
    defender,
    tile,
    caravanPrize,
    caravanDefenceRiders,
    defence,
    battlefieldUnits,
    ambushAttackerUnits,
  } = setup;

  if (isDragon) return resolveDragonBattle(gameState, attacker, atkKilled, battleOutcome);
  if (isCaravan)
    return resolveCaravanBattle(
      gameState,
      attacker,
      {
        prize: caravanPrize!,
        defence,
        guardMilitia: defence - caravanDefenceRiders,
        guardRiders: caravanDefenceRiders,
      },
      atkKilled,
      battleOutcome
    );
  if (isPlayerBattle)
    return resolvePlayerBattle(
      gameState,
      attacker,
      defender!,
      battlefieldUnits!,
      atkKilled,
      defKilled,
      battleOutcome
    );
  if (isAmbush && isRuins) {
    // In ambush shape: attacker(grid)=monsters, defender(grid)=real player.
    return resolveRuinsBattle(gameState, attacker, defKilled, battleOutcome);
  }

  if (isAmbush) {
    // In ambush: attacker(grid)=NPC, defender(grid)=real player.
    // BattleOutcome 'defender' means the player wins the ambush.
    const ambushOutcome: AmbushOutcome =
      battleOutcome === 'defender' ? 'win' : battleOutcome === 'attacker' ? 'defeat' : 'tie';
    const res = resolveAmbush(
      gameState,
      attacker,
      ambushAttackerUnits!,
      defKilled,
      lossTotal(atkKilled),
      ambushOutcome
    );
    // "Defeating the zombies" -- a won ambush specifically against an
    // abandoned tile's zombie guard, not an ordinary bandit ambush.
    if (isZombieAmbush && ambushOutcome === 'win') {
      changeKarma(attacker, 1);
      // Repelled zombies leave their tile half-guarded, regrowing from there.
      const tile = gameState.activeTile;
      if (tile && !tile.isOwned() && tile.abandoned) {
        tile.wildBase = Math.floor(tile.garrison / 2);
        tile.garrison = tile.wildBase;
        tile.unclaimedSinceTurn = gameState.turns;
      }
    }

    return {
      outcome: battleOutcome,
      message: res.message,
      victoryBg: ambushOutcome === 'win',
      lostBg: ambushOutcome !== 'win',
    };
  }

  // attacker is the synthetic horde Player (see rogueAttackEncounter) -- no
  // real consequences land on it, so only the defender's own losses matter.
  if (isRogue) return resolveRogueAttack(gameState, defender!, tile!, defKilled, battleOutcome);
  return resolveTileBattle(
    gameState,
    attacker,
    defender,
    tile!,
    atkKilled,
    defKilled,
    battleOutcome
  );
}

/**
 * Everything BattleScreen's own handleClose does once a fight ends and the
 * player (or bot) moves on -- extracted so the headless path (below) can
 * replicate it exactly instead of a second, divergence-prone copy.
 */
export function handleBattleClose(
  props: BattleScreenProps,
  setup: BattleSetup,
  outcome: BattleOutcome | null
): void {
  const { attacker, gameState, updateGameState } = props;
  const { isCaravan, isPlayerBattle, isAmbush, isRogue, isDragon, isTile, tile } = setup;

  if (isCaravan || isPlayerBattle || isAmbush || isRogue) {
    (props as { onClose: () => void }).onClose();
  } else if (isDragon) {
    if (outcome !== 'attacker') markReady(gameState, updateGameState);
  } else {
    if (isTile && tile && outcome === 'attacker' && tile.owner === attacker.id) {
      showTileClaimScreen({ tile, player: attacker, gameState, updateGameState });
    } else markReady(gameState, updateGameState);
  }
}

/**
 * Fight this battle -- headless straight to a resolved GameState with no
 * animation, or the real interactive BattleScreen -- applying the same
 * post-battle continuation either way. The one place every battle in the
 * game (tile, caravan, dragon, player, ambush, rogue) should be started
 * from, so a headless run and a real one can never resolve differently.
 *
 * Also goes headless for a real, on-screen game when the ⚖️ "headless
 * combats" override is on -- unlike isHeadlessRun(), that doesn't touch
 * toasts/game-log, so everything except the battle animation itself still
 * behaves normally (result toasts, the claim/garrison screen after a win,
 * etc). It does still need to dismiss whatever encounter screen (caravan,
 * ambush, rogue, guards) the attack/defend button was clicked from, since
 * the normal path's showScreen(BattleScreen) call below would otherwise
 * have replaced it -- clearScreen() is a no-op during isHeadlessRun(), so
 * this is safe to call unconditionally here.
 */
export function showBattleScreen(props: BattleScreenProps, screenType: string): void {
  const { doNotDisplayBattles, onlyAiBattles } = getSettings();
  // onlyAiBattles narrows doNotDisplayBattles to battles with no human on
  // either side -- one a human attacks or is attacked in still shows,
  // regardless of the setting.
  const defender = 'defender' in props ? props.defender : undefined;
  const involvesHuman = !props.attacker.isComputer || (!!defender && !defender.isComputer);
  // The Dragon fight can end the game, so it always shows.
  const skipDisplay =
    props.mode !== 'dragon' && doNotDisplayBattles && (!onlyAiBattles || !involvesHuman);

  if (isHeadlessRun() || getOverrides().headlessCombats || skipDisplay) {
    clearScreen();
    const { setup, resolution } = runHeadlessBattle(props);
    // A real BattleScreen refreshes state as the animation plays out --
    // without a screen to do that here, the fight's own mutations (gold,
    // units, tile ownership) would otherwise sit un-rendered until whatever
    // the continuation below does next happens to trigger one.
    props.updateGameState(props.gameState);
    handleBattleClose(props, setup, resolution.outcome);
    return;
  }

  showScreen({ screenType, content: React.createElement(BattleScreen, props) });
}
