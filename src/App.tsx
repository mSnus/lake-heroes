import React, { useCallback, useEffect, useRef, useState } from 'react';
import './styles/App.css';
import './styles/GameMenu.css';

import { Player } from './game/Player';
import { CHARACTER_EMOJI } from './ai/characters';
import { GameState, TurnPhase } from './game/GameState';
import { Tile, TileJSON } from './game/Tile';
import { BoardCanvas } from './components/board/BoardCanvas';
import { PlayerLabel } from './components/snippets/PlayerLabel';
import { CurrentPlayerCard } from './components/board/CurrentPlayerCard';
import { loadFromStorage, saveToStorage, removeFromStorage } from './utils/storage';
import { halt, isHalted, resumeAfterHalt } from './utils/haltStore';
import { resetFogTransition } from './utils/transitionStore';
import { say, sayLocal, discardTopic } from './utils/say';
import { OwnedTiles } from './components/dashboard/OwnedTiles';
import tilesData from './settings/tiles.json';
import { buildBoardFromTemplates, SavedGameState } from './game/TileSet';
import { rehydrateGameState } from './game/rehydrate';
import { isLocalTurn, isLocalHuman } from './game/seats';
import { showHarvestScreen } from './actions/harvest';
import { clearOnlineSession } from './online/onlineStore';
import { useLiveFeed, resetLiveFeed } from './online/liveFeedStore';
import { resetRemoteMove } from './online/remoteMoveStore';
import { hostGame, joinGame } from './online/session';
import { useOnlineSync } from './online/useOnlineSync';
import ShareCodesScreen from './components/menu/ShareCodesScreen';
import TurnWaitShield from './components/board/TurnWaitShield';
import { isMobileLayout } from './components/board/common';
import { CurrentTile } from './components/board/CurrentTile';
import { TurnAnnouncement } from './components/board/TurnAnnouncement';
import { AutoEndTurnNotice } from './components/board/AutoEndTurnNotice';
import { Gold } from './components/snippets/Gold';
import { gameStart } from './actions/gameStart';
import GameMessage from './components/snippets/GameMessage';
import { LogDrawer } from './components/board/LogDrawer';
import { PlayerSetup, setupFromPlayers } from './utils/playerSetup';
import { LogMessage } from './utils/logMessage';
import { turnPlayerId } from './game/turnSummary';
import { gameEvent } from './utils/events';
import { afterMoveLogic } from './actions/afterMoveLogic';
import { ModalRenderer } from './components/screens/ModalRenderer';
import { BotController } from './components/BotController';
import { showDice } from './utils/diceStore';
import { requestShakeToRollPermission } from './utils/useShakeToRoll';
import { resolveAppVersion } from './utils/useAppVersion';
import {
  useScreen,
  showScreen,
  clearScreen,
  showPrisonScreen,
  showTreasureScreen,
  showTavernScreen,
  showSphynxScreen,
  showJokerScreen,
  showDragonSkyScreen,
  showDragonAttackScreen,
  showDragonChallengeScreen,
  SavedScreen,
} from './utils/screenStore';
import { handleSphynx } from './actions/sphynx';
import { handleTavern } from './actions/tavern';
import { handleTreasureBox } from './actions/treasureBox';
import { fightDragon } from './actions/fightDragon';
import { t } from './i18n';
import { BattleScreen } from './components/screens/BattleScreen';
import NewGameModal, { LAST_SETUP_KEY } from './components/screens/NewGameModal';
import { rollAndMove } from './actions/rollAndMove';
import { planMove, MovePlan } from './actions/movePlan';
import { DRAGON_GOLD } from './game/constants';
import { getOverrides } from './utils/overridesStore';
import { getSettings } from './utils/settingsStore';
import { resetEndTurn, setEndTurn } from './utils/endTurnStore';
import { ActionBar } from './components/dashboard/ActionBar';
import { ShieldColumn } from './components/ui/ShieldColumn';
import VersionMismatchBanner from './components/board/VersionMismatchBanner';
import FogTransition from './components/screens/FogTransition';
import { ScreenRenderer } from './components/screens/ScreenRenderer';
import { DecoratedButton } from './components/ui/DecoratedButton';
import StatsScreen from './components/menu/StatsScreen';
import { tJsx } from './i18n/tJsx';
import { totalWealth } from './game/wealth';
import { currentYear } from './game/yearCore';

/** Most recent game-log entries kept (and persisted). A full game produces
 * thousands of messages, which would eventually blow localStorage's quota. */
const MAX_LOG_MESSAGES = 500;
const MAX_SUMMARY_LINES = 300;

/** Oldest lines fall off first, the detailed log and the turn summary each within its own cap. */
function trimLog(log: LogMessage[]): LogMessage[] {
  const summaries = log.filter((e) => e.summary).length;
  let dropSummary = Math.max(0, summaries - MAX_SUMMARY_LINES);
  let dropDetailed = Math.max(0, log.length - summaries - MAX_LOG_MESSAGES);
  if (!dropSummary && !dropDetailed) return log;
  return log.filter((e) => {
    if (e.summary && dropSummary > 0) return dropSummary-- <= 0;
    if (!e.summary && dropDetailed > 0) return dropDetailed-- <= 0;
    return true;
  });
}

const LEVEL_RANK: Record<string, number> = { debug: 0, default: 1, info: 2, success: 3, warning: 4, error: 5 };

/** Appends `entry`, or folds it into the last line when both share an actor and topic:
 * "X upgraded A, upgraded B" rather than two lines. */
function mergeLogEntry(log: LogMessage[], entry: LogMessage): LogMessage[] {
  const last = log[log.length - 1];
  if (!entry.topic || !entry.actor || !last || last.topic !== entry.topic || last.actor !== entry.actor) {
    return [...log, entry];
  }

  const part = entry.message.startsWith(`${entry.actor} `) ? entry.message.slice(entry.actor.length + 1) : entry.message;
  const level = LEVEL_RANK[entry.level] > LEVEL_RANK[last.level] ? entry.level : last.level;
  return [...log.slice(0, -1), { ...last, message: `${last.message}, ${part}`, level, timestamp: entry.timestamp }];
}

function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  // Restored up front (rather than in loadGameData's effect) so no message
  // logged during startup can land before the saved history is in place and
  // get overwritten by it.
  const [gameLog, setGameLog] = useState<LogMessage[]>(() =>
    loadFromStorage<LogMessage[]>('game-log', [])
  );
  const screen = useScreen();
  const liveFeed = useLiveFeed();

  // Always-current ref so dice/action closures never capture stale state
  const gameStateRef = useRef<GameState | null>(null);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const updateGameState = useCallback((gs: GameState | null): void => {
    if (!gs) return;
    const newGameState = Object.assign(new GameState(gs.tiles || [], gs.players || []), {
      ...gs,
    }) as GameState;
    setGameState(newGameState);
  }, []);

  const handleDiceRollAndMove = useCallback(
    function (_roll: number, plan: MovePlan) {
      resetEndTurn();
      rollAndMove(gameStateRef.current, updateGameState, plan);
    },
    [updateGameState]
  );

  const showMoveDice = useCallback(
    () =>
      showDice(handleDiceRollAndMove, (roll) =>
        gameStateRef.current ? planMove(gameStateRef.current, roll) : undefined
      ),
    [handleDiceRollAndMove]
  );

  // setPhase event listener and handler
  const onSetPhase = useCallback((e: Event) => {
    const current = gameStateRef.current;
    if (!current) return;

    const phase = (e as CustomEvent).detail as TurnPhase;

    if (!['before-move', 'rolling', 'moving', 'after-move'].includes(phase)) return;

    current.setPhase(phase);
    setGameState(current);
  }, []);
  useEffect(() => {
    window.addEventListener('setPhase', onSetPhase as EventListener);
    return () => window.removeEventListener('setPhase', onSetPhase as EventListener);
  }, [onSetPhase]);

  // showDice event: fired by endTurn/dragon to open the dice modal with the correct handler
  useEffect(() => {
    window.addEventListener('showDice', showMoveDice);
    return () => window.removeEventListener('showDice', showMoveDice);
  }, [showMoveDice]);

  useEffect(() => {
    const handleLogMessage = (e: Event) => {
      // Marked here, not in say(), so the flag never reaches the other players' logs.
      // The turn's own record comes first: the rendered state still names the
      // previous player while the next one's turn begins.
      const board = gameStateRef.current;
      const turnId = turnPlayerId() ?? board?.activePlayer?.id;
      const turnPlayer = board?.players.find((p) => p.id === turnId);
      const own = e.type === 'logMessageLocal' || (!!turnPlayer && isLocalHuman(turnPlayer));
      const detail: LogMessage = { ...((e as CustomEvent).detail as LogMessage), own };
      // Capped so a long game can't grow the log past what localStorage will
      // hold -- the oldest entries fall off the front.
      setGameLog((prev) => trimLog(mergeLogEntry(prev, detail)));
    };

    // Both names: sayLocal() dispatches its own so the online streamer can
    // ignore it (see utils/say.ts), but it still belongs in the history.
    window.addEventListener('logMessage', handleLogMessage);
    window.addEventListener('logMessageLocal', handleLogMessage);
    return () => {
      window.removeEventListener('logMessage', handleLogMessage);
      window.removeEventListener('logMessageLocal', handleLogMessage);
    };
  }, []);

  // Persisted alongside game-state/game-screen so the history survives a
  // reload; cleared by New Game together with them.
  useEffect(() => {
    if (isHalted()) return;
    saveToStorage('game-log', gameLog);
  }, [gameLog]);

  // Dev tool: reload tile definitions from tiles.json without resetting the game.
  // Usage from browser console: await __reloadTiles()
  useEffect(() => {
    (window as any).__reloadTiles = async () => {
      const gs = gameStateRef.current;
      if (!gs) {
        console.warn('__reloadTiles: no active game state');
        return;
      }

      const res = await fetch('/src/settings/tiles.json');
      if (!res.ok) throw new Error(`Failed to fetch tiles.json: ${res.status}`);
      const freshTemplates: TileJSON[] = await res.json();

      const byId = new Map<string, TileJSON>(freshTemplates.map((t) => [t.id, t]));

      // Rebuild each tile from fresh JSON but carry over runtime state
      const updatedTiles = gs.tiles.map((tile) => {
        const fresh = byId.get(tile.id);
        if (!fresh) return tile;
        return new Tile({
          ...fresh,
          owner: tile.owner,
          level: tile._level,
          garrison: tile.garrison,
          garrisonMilitia: tile.garrisonMilitia,
          garrisonRiders: tile.garrisonRiders,
          baseGarrison: tile.baseGarrison,
          unclaimedSinceTurn: tile.unclaimedSinceTurn,
          razedInRound: tile.razedInRound,
          smouldering: tile.smouldering,
        });
      });

      updateGameState({ ...gs, tiles: updatedTiles } as GameState);
      console.log(`[reloadTiles] ${updatedTiles.length} tiles refreshed from tiles.json`);
    };

    return () => {
      delete (window as any).__reloadTiles;
    };
  }, [updateGameState]);

  // Preload individual sprite PNGs so they're cached before tiles render
  useEffect(() => {
    (tilesData as TileJSON[]).forEach((t) => {
      if (t.spriteImage) {
        const img = new Image();
        img.src = t.spriteImage;
      }
    });
  }, []);

  const didInit = useRef(false);

  useEffect(() => {
    function loadGameData() {
      if (didInit.current) return;
      didInit.current = true;

      // A join link wins over whatever is in localStorage: the player followed
      // it deliberately, and the server's copy is the shared truth.
      const joinCode = new URLSearchParams(window.location.search).get('code');
      if (joinCode) {
        // Drop the code from the address bar so a later reload doesn't re-join
        // and discard a turn in progress.
        window.history.replaceState({}, '', window.location.pathname);
        void joinGame(joinCode.split(',')).then((board) => {
          if (!board) {
            showScreen({ content: <NewGameModal onStart={handleStartGame} /> });
            return;
          }

          resumeAfterHalt();
          setGameState(board);
          gameEvent('setPhase', board.turnPhase);
          if (isLocalTurn(board)) startLocalTurn(board);
        });
        return;
      }

      const saved = loadFromStorage('game-state', null);
      if (saved) {
        try {
          resolveAppVersion().then((version) =>
            sayLocal(`Dragon's Bounty v.${version}: restoring saved game`, 'info')
          );

          const restored = rehydrateGameState(saved as SavedGameState);

          setGameState(restored);

          // Mid-Harvest: the screen is rebuilt from state, not saved.
          if (restored.harvest) {
            if (restored.activePlayer.isComputer) setEndTurn();
            else if (isLocalHuman(restored.activePlayer)) showHarvestScreen(restored, updateGameState);
            gameEvent('setPhase', restored.turnPhase);
            return;
          }

          const savedScreen = loadFromStorage<SavedScreen | null>('game-screen', null);
          if (savedScreen) {
            switch (savedScreen.type) {
              case 'prison':
                showPrisonScreen(savedScreen.message ?? '');
                break;
              case 'joker':
                showJokerScreen(savedScreen.message ?? '');
                break;
              case 'dragon':
                showDragonChallengeScreen(
                  savedScreen.htmlMessage ?? savedScreen.message ?? '',
                  () => fightDragon(restored, updateGameState),
                  () => gameEvent('showDice', null)
                );
                break;
              case 'caravan':
                showScreen({
                  screenType: 'caravan',
                  background: 'assets/screens/caravan.jpg',
                  caravanDefence: savedScreen.caravanDefence,
                  caravanDefenceRiders: savedScreen.caravanDefenceRiders,
                  caravanPrize: savedScreen.caravanPrize,
                  message: savedScreen.message,
                  buttons: [
                    {
                      label: '⚔️ Attack!',
                      onClick: () =>
                        showScreen({
                          screenType: 'caravan-battle',
                          caravanDefence: savedScreen.caravanDefence,
                  caravanDefenceRiders: savedScreen.caravanDefenceRiders,
                          caravanPrize: savedScreen.caravanPrize,
                          content: (
                            <BattleScreen
                              mode="caravan"
                              attacker={restored.activePlayer}
                              gameState={restored}
                              updateGameState={updateGameState}
                              caravanDefence={savedScreen.caravanDefence!}
                              caravanDefenceRiders={savedScreen.caravanDefenceRiders}
                              caravanPrize={savedScreen.caravanPrize!}
                              onClose={() => gameEvent('showDice', null)}
                            />
                          ),
                        }),
                    },
                    {
                      label: '🕊️ Let it pass',
                      onClick: () => {
                        clearScreen();
                        gameEvent('showDice', null);
                      },
                    },
                  ],
                });
                break;
              case 'caravan-battle':
                showScreen({
                  screenType: 'caravan-battle',
                  caravanDefence: savedScreen.caravanDefence,
                  caravanDefenceRiders: savedScreen.caravanDefenceRiders,
                  caravanPrize: savedScreen.caravanPrize,
                  content: (
                    <BattleScreen
                      mode="caravan"
                      attacker={restored.activePlayer}
                      gameState={restored}
                      updateGameState={updateGameState}
                      caravanDefence={savedScreen.caravanDefence!}
                              caravanDefenceRiders={savedScreen.caravanDefenceRiders}
                      caravanPrize={savedScreen.caravanPrize!}
                      onClose={() => gameEvent('showDice', null)}
                    />
                  ),
                });
                break;
              case 'portal':
                showScreen({
                  screenType: 'portal',
                  background: 'assets/screens/portal.jpg',
                  spriteImage: restored.activeTile.spriteImage,
                  message: savedScreen.message,
                  buttons: [
                    {
                      label: 'Continue',
                      onClick: () => {
                        clearScreen();
                        afterMoveLogic(restored, updateGameState);
                      },
                    },
                  ],
                });
                break;
              case 'dragon-sky':
                showDragonSkyScreen(
                  () => gameEvent('showDice', null),
                  restored.activePlayer.name,
                  restored.activePlayer.color
                );
                break;
              case 'dragon-attack':
                showDragonAttackScreen(savedScreen.message ?? '', () =>
                  gameEvent('showDice', null)
                );
                break;
              case 'dragon-battle':
                showScreen({
                  screenType: 'dragon-battle',
                  content: (
                    <BattleScreen
                      mode="dragon"
                      attacker={restored.activePlayer}
                      gameState={restored}
                      updateGameState={updateGameState}
                    />
                  ),
                });
                break;
              case 'tile-battle': {
                // No extra identifiers needed -- the tile being fought over
                // is always whichever one the active player is standing on,
                // already implied by their (persisted) position.
                const tile = restored.activeTile;
                const defender = tile.owner
                  ? restored.players.find((p) => p.id === tile.owner)
                  : undefined;
                showScreen({
                  screenType: 'tile-battle',
                  content: (
                    <BattleScreen
                      attacker={restored.activePlayer}
                      defender={defender}
                      tile={tile}
                      gameState={restored}
                      updateGameState={updateGameState}
                    />
                  ),
                });
                break;
              }

              case 'player-battle': {
                const opponent = restored.players.find((p) => p.id === savedScreen.defenderId);
                if (opponent) {
                  showScreen({
                    screenType: 'player-battle',
                    defenderId: opponent.id,
                    battlefieldUnits: savedScreen.battlefieldUnits,
                    content: (
                      <BattleScreen
                        mode="player"
                        attacker={restored.activePlayer}
                        defender={opponent}
                        battlefieldUnits={savedScreen.battlefieldUnits ?? 0}
                        gameState={restored}
                        updateGameState={updateGameState}
                        onClose={() => gameEvent('showDice', null)}
                      />
                    ),
                  });
                }

                break;
              }

              case 'ambush-battle':
                showScreen({
                  screenType: 'ambush-battle',
                  ambushAttackerUnits: savedScreen.ambushAttackerUnits,
                  ambushAttackerRiders: savedScreen.ambushAttackerRiders,
                  content: (
                    <BattleScreen
                      mode="ambush"
                      attacker={restored.activePlayer}
                      ambushAttackerUnits={savedScreen.ambushAttackerUnits ?? 1}
                      ambushAttackerRiders={savedScreen.ambushAttackerRiders}
                      gameState={restored}
                      updateGameState={updateGameState}
                      onClose={() => gameEvent('showDice', null)}
                    />
                  ),
                });
                break;
              case 'rogue-attack': {
                const tile = restored.tiles[savedScreen.tileIndex ?? -1];
                const defender = tile
                  ? restored.players.find((p) => p.id === tile.owner)
                  : undefined;
                if (tile && defender) {
                  const horde = new Player({
                    name: t('rogueAttack.horde'),
                    color: '#8b5a2b',
                    gold: 0,
                    units: savedScreen.hordeUnits ?? 1,
                    position: -1,
                    image: 'black',
                    isComputer: true,
                  });
                  showScreen({
                    screenType: 'rogue-attack',
                    tileIndex: savedScreen.tileIndex,
                    hordeUnits: savedScreen.hordeUnits,
                    content: (
                      <BattleScreen
                        mode="rogue"
                        attacker={horde}
                        defender={defender}
                        tile={tile}
                        gameState={restored}
                        updateGameState={updateGameState}
                        onClose={() => gameEvent('showDice', null)}
                      />
                    ),
                  });
                }

                break;
              }

              case 'sphynx':
                showSphynxScreen((roll) => handleSphynx(restored, updateGameState, roll));
                break;
              case 'sphynx-result':
                showScreen({
                  screenType: 'sphynx-result',
                  background: 'assets/screens/sphynx.jpg',
                  fade: true,
                  message: savedScreen.message,
                  buttons: [
                    {
                      label: 'Continue',
                      action: 'end-turn',
                      onClick: () => {
                        clearScreen();
                        setEndTurn();
                      },
                    },
                  ],
                });
                break;
              case 'tavern':
                showTavernScreen(savedScreen.title ?? '', (roll) =>
                  handleTavern(restored, updateGameState, roll)
                );
                break;
              case 'tavern-result':
                showScreen({
                  screenType: 'tavern-result',
                  background: 'assets/screens/tavern.jpg',
                  message: savedScreen.message,
                  buttons: [
                    {
                      label: t('tavern.newFolksWelcome'),
                      action: 'end-turn',
                      onClick: () => {
                        clearScreen();
                        setEndTurn();
                      },
                    },
                  ],
                });
                break;
              case 'treasure':
                showTreasureScreen(savedScreen.title ?? 'Treasures', (roll) =>
                  handleTreasureBox(restored, updateGameState, roll)
                );
                break;
              case 'treasure-result':
                showScreen({
                  screenType: 'treasure-result',
                  background: 'assets/screens/treasure.jpg',
                  message: savedScreen.message,
                  fade: true,
                  buttons: [
                    {
                      label: '🪎 My precious!',
                      action: 'end-turn',
                      onClick: () => {
                        clearScreen();
                        setEndTurn();
                      },
                    },
                  ],
                });
                break;
              default:
                if (restored.skippingTurn) {
                  setEndTurn();
                } else if (restored.turnPhase === 'before-move') {
                  showMoveDice();
                } else {
                  afterMoveLogic(restored, updateGameState);
                }
            }
          } else if (restored.skippingTurn) {
            setEndTurn();
          } else if (restored.turnPhase === 'before-move') {
            showMoveDice();
          } else {
            afterMoveLogic(restored, updateGameState);
          }

          gameEvent('setPhase', restored.turnPhase);

          return;
        } catch (e) {
          console.error('Failed to restore saved game, starting fresh:', e);
          removeFromStorage('game-state');
          removeFromStorage('game-log');
          setGameLog([]);
        }
      }

      showScreen({ content: <NewGameModal onStart={handleStartGame} /> });
    }

    loadGameData();
  }, []);

  useEffect(() => {
    if (!gameState) return;
    // A halted session is being torn down -- persisting here would write the
    // old game back over the removal that New Game just did, and the reload
    // would restore it (bots and all).
    if (isHalted()) return;
    saveToStorage('game-state', gameState);
    if (screen?.screenType && !screen?.doNotPersist) {
      saveToStorage<SavedScreen>('game-screen', {
        type: screen.screenType,
        message: screen.message,
        htmlMessage: screen.htmlMessage,
        title: screen.title,
        caravanDefence: screen.caravanDefence,
        caravanDefenceRiders: screen.caravanDefenceRiders,
        caravanPrize: screen.caravanPrize,
        tileIndex: screen.tileIndex,
        defenderId: screen.defenderId,
        battlefieldUnits: screen.battlefieldUnits,
        ambushAttackerUnits: screen.ambushAttackerUnits,
        ambushAttackerRiders: screen.ambushAttackerRiders,
        hordeUnits: screen.hordeUnits,
      });
    } else {
      removeFromStorage('game-screen');
    }
  }, [gameState, screen]);

  /** Open the dice — but only for a seat this browser plays. playerOrder is
   * shuffled at creation, so hosting a game does not mean going first. */
  const startLocalTurn = useCallback(
    (board: GameState) => {
      if (!isLocalTurn(board)) return;
      showMoveDice();
    },
    [showMoveDice]
  );

  const handleStartGame = useCallback(
    (playersSetup: PlayerSetup[], online?: boolean) => {
      // The New Game screen prefills from this, however it's opened (the 🏆 button reloads the page).
      saveToStorage(LAST_SETUP_KEY, playersSetup);
      const { tiles, map, links } = buildBoardFromTemplates(tilesData as TileJSON[], playersSetup.length);
      // "Fog of war" setting: reveal every tile from the start instead of
      // the default, where each is hidden until a player lands on it.
      if (getSettings().disableFogOfWar) {
        tiles.forEach((tile) => {
          tile.fog = false;
        });
      }

      const players = playersSetup.map((p, i) => {
        const name =
          p.isComputer && p.character ? `${p.name} ${CHARACTER_EMOJI[p.character]}` : p.name;
        return new Player({ ...p, name, id: i + 1 });
      });
      const initialGameState = Object.assign(new GameState(tiles, players), { map, links });
      // Fresh session -- let loops run again (New Game halts them first).
      resumeAfterHalt();
      gameStart(initialGameState, updateGameState);

      // "Start Game" is a real user gesture, which iOS requires before it
      // will grant devicemotion access for shake-to-roll.
      requestShakeToRollPermission();

      clearScreen();
      gameEvent('setPhase', initialGameState.turnPhase);
      sayLocal(`${initialGameState.activePlayer.name}, start the game by rolling the dice!`, 'info');

      if (online) {
        // The creating client's board is canonical: both the tile layout and
        // the turn order are randomised here, so it has to be uploaded before
        // anyone can join.
        void hostGame(initialGameState).then((codes) => {
          if (codes) {
            showScreen({
              content: <ShareCodesScreen gameState={initialGameState} />,
              doNotPersist: true,
            });
          }

          startLocalTurn(initialGameState);
        });
        return;
      }

      showMoveDice();
    },
    [updateGameState, startLocalTurn, showMoveDice]
  );

  useOnlineSync({
    gameState,
    setGameState,
    setGameLog,
    updateGameState,
    startLocalTurn,
  });


  return (
    <div className="App">
      <VersionMismatchBanner />
      <FogTransition />

      <ModalRenderer />

      {!gameState && screen?.content && <>{screen.content}</>}

      {gameState?.gameOver &&
        (() => {
          // A save from before stars existed has no winCondition at all --
          // that can only mean a Dragon win, since it was the only way to
          // end the game then. Same reasoning for falling back to
          // activePlayer: the Dragon's winner always IS whoever's turn it
          // was when they landed the killing blow, but a star's winner is
          // the tile owner who took the prisoner, not necessarily them.
          const winner = gameState.players.find((p) => p.id === gameState.winner) ?? gameState.activePlayer;
          const isDragonWin = (gameState.winCondition ?? 'dragon') === 'dragon';
          // The Dragon's hoard is part of the victory tally only when it's
          // actually the thing that was won -- a stars win never saw it.
          const totalGold = totalWealth(gameState, winner) + (isDragonWin ? DRAGON_GOLD : 0);
          const years = currentYear(gameState);
          // Stable through re-renders: one honorific per finished game.
          const honorific = t(`victory.titles.t${((gameState.turns + winner.id) % 5) + 1}`);

          return (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 9999,
                background:
                  'linear-gradient(rgba(0,0,0,0.55), rgba(0,0,0,0.7)), url(assets/screens/game_won.jpg) center/cover no-repeat',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffe066',
                textAlign: 'center',
                gap: '1.5rem',
                padding: '24px',
              }}
            >
              <div className="text-title">{t('victory.heading')}</div>
              <div
                style={{
                  fontSize: '1.5rem',
                  maxWidth: '640px',
                  lineHeight: 1.5,
                  textShadow: '1px 1px 6px #000',
                  fontFamily: 'HeroesTextured',
                }}
              >
                {tJsx('victory.congrats', { title: honorific, player: <PlayerLabel player={winner} /> })}
                <br />
                <br />
                {tJsx('victory.summary', {
                  years,
                  fame: `${winner.fame}🏆`,
                  wealth: <Gold amount={totalGold.toLocaleString()} />,
                })}
                <br />
                <br />
                {t('victory.again')}
              </div>
              <div
                style={{ display: 'flex', columnGap: '1rem', rowGap: 0, flexWrap: 'wrap', justifyContent: 'center' }}
              >
                {/* Each plank sits ~19px inside its button box; -11px a side leaves 1rem between stacked planks. */}
                <DecoratedButton
                  style={{ margin: '-11px 0' }}
                  onClick={() => showScreen({ content: <StatsScreen gameState={gameState} /> })}
                >
                  Player Stats 📈
                </DecoratedButton>
                <DecoratedButton
                  style={{ margin: '-11px 0' }}
                  onClick={() => {
                    const previousPlayers = gameState ? setupFromPlayers(gameState.players) : undefined;
                    halt();
      resetFogTransition();
                    removeFromStorage('game-state');
                    removeFromStorage('game-screen');
                    removeFromStorage('game-log');
                    // Or the next game silently inherits this game's join code.
                    clearOnlineSession();
                    resetLiveFeed();
                    resetRemoteMove();
                    discardTopic();
                    setGameState(null);
                    setGameLog([]);
                    showScreen({
                      content: <NewGameModal onStart={handleStartGame} initialPlayers={previousPlayers} />,
                    });
                  }}
                >
                  👑 New Game
                </DecoratedButton>
              </div>
            </div>
          );
        })()}

      {gameState && (
        <BotController gameState={gameState} updateGameState={updateGameState} />
      )}

      {gameState && (
        <div id="mainContainer">
          <TurnWaitShield gameState={gameState} />
          <TurnAnnouncement gameState={gameState} />
          <AutoEndTurnNotice gameState={gameState} updateGameState={updateGameState} />

          <ShieldColumn
            gameState={gameState}
            updateGameState={updateGameState}
          />

          <ScreenRenderer gameState={gameState} updateGameState={updateGameState} />

          <div className="board-section">
            {/* liveBanner mirrors whoever is on turn, so an observer sees
                their banner change as it happens; it retires once the state
                carrying it has been applied (online/liveFeedStore.ts). */}
            {!screen && <GameMessage message={liveFeed.banner ?? gameState.gameMessage} players={gameState.players} />}
            <CurrentTile gameState={gameState} updateGameState={updateGameState} />
            <CurrentPlayerCard gameState={gameState} />
            <BoardCanvas board={gameState} updateGameState={updateGameState} />
            <LogDrawer entries={gameLog} players={gameState.players} />
          </div>

          <div className="side-pane">
            <ActionBar gameState={gameState} updateGameState={updateGameState} />


            <OwnedTiles gameState={gameState} updateGameState={updateGameState} />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
