import { useCallback, useEffect, useRef, useState } from 'react';
import './styles/App.css';
import './styles/GameMenu.css';

import { Player } from './game/Player';
import { CHARACTER_EMOJI } from './ai/characters';
import { GameState } from './game/GameState';
import { Tile, TileJSON } from './game/Tile';
import { BoardCanvas } from './components/board/BoardCanvas';
import { PlayerLabel } from './components/snippets/PlayerLabel';
import { CurrentPlayerCard } from './components/board/CurrentPlayerCard';
import { loadFromStorage, saveToStorage, removeFromStorage } from './utils/storage';
import { halt, isHalted, resumeAfterHalt } from './utils/haltStore';
import { resetFogTransition } from './utils/transitionStore';
import { sayLocal, discardTopic } from './utils/say';
import { OwnedTiles } from './components/dashboard/OwnedTiles';
import tilesData from './settings/tiles.json';
import { buildBoardFromTemplates, SavedGameState } from './game/TileSet';
import { rehydrateGameState } from './game/rehydrate';
import { isLocallyDriven, isLocalHuman } from './game/seats';
import { YEAR_ANNOUNCED_KEY } from './actions/harvest';
import { clearOnlineSession } from './online/onlineStore';
import { useLiveFeed, resetLiveFeed } from './online/liveFeedStore';
import { resetRemoteMove } from './online/remoteMoveStore';
import { hostGame, joinGame } from './online/session';
import { useOnlineSync } from './online/useOnlineSync';
import ShareCodesScreen from './components/menu/ShareCodesScreen';
import TurnWaitShield from './components/board/TurnWaitShield';
import { CurrentTile } from './components/board/CurrentTile';
import { TurnAnnouncement } from './components/board/TurnAnnouncement';
import { AutoEndTurnNotice } from './components/board/AutoEndTurnNotice';
import { Gold } from './components/snippets/Gold';
import { gameStart } from './actions/gameStart';
import GameMessage from './components/snippets/GameMessage';
import { LogDrawer } from './components/board/LogDrawer';
import { PlayerSetup, setupFromPlayers } from './utils/playerSetup';
import { LogMessage, mergeLogEntry } from './utils/logMessage';
import { turnPlayerId } from './game/turnSummary';
import { ModalRenderer } from './components/screens/ModalRenderer';
import { BotController } from './components/BotController';
import { showDice, closeMovementDice } from './utils/diceStore';
import { requestShakeToRollPermission } from './utils/useShakeToRoll';
import { resolveAppVersion } from './utils/useAppVersion';
import { useScreen, showScreen, clearScreen } from './utils/screenStore';
import { resumeTurn } from './actions/resumeTurn';
import type { LegacyScreen } from './game/legacyTurn';
import { t } from './i18n';
import NewGameModal, { LAST_SETUP_KEY } from './components/screens/NewGameModal';
import { rollAndMove } from './actions/rollAndMove';
import { planMove, MovePlan } from './actions/movePlan';
import { DRAGON_GOLD } from './game/constants';
import { getSettings } from './utils/settingsStore';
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
import { GameAudio } from './components/GameAudio';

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
    // No constructor side effects (including a player shuffle) on a UI refresh.
    const snapshot = Object.assign(Object.create(GameState.prototype), gs) as GameState;
    gameStateRef.current = snapshot;
    setGameState(snapshot);
  }, []);

  // The modal animates a committed plan. Persist it as soon as the die is
  // thrown so reloading during the animation cannot reroll the move.
  const drivesTurn = !!gameState && isLocallyDriven(gameState.activePlayer, gameState);
  const phase = gameState?.turn.kind;
  useEffect(() => {
    if (phase === 'rolling' && drivesTurn) return;
    if (phase !== 'roll' || !drivesTurn || screen) {
      closeMovementDice();
      return;
    }

    showDice(
      (_roll: number, plan?: MovePlan) => {
        const board = gameStateRef.current;
        if (board?.turn.kind === 'rolling' && board.turn.plan === plan)
          void rollAndMove(board, updateGameState, plan);
      },
      {
        planRoll: (roll) => {
          const board = gameStateRef.current;
          if (!board || board.turn.kind !== 'roll') return;
          const plan = planMove(board, roll);
          board.advance({ kind: 'rolling', plan });
          updateGameState(board);
          return plan;
        },
      }
    );
  }, [phase, drivesTurn, screen, updateGameState]);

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

  // Persisted alongside game-state so the history survives a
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
          abandoned: tile.abandoned,
          occupiedBy: tile.occupiedBy,
          wildBase: tile.wildBase,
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
          updateGameState(board);
          resumeTurn(board, updateGameState);
        });
        return;
      }

      const saved = loadFromStorage('game-state', null);
      if (saved) {
        try {
          resolveAppVersion().then((version) =>
            sayLocal(`Dragon's Bounty v.${version}: restoring saved game`, 'info')
          );

          const restored = rehydrateGameState(
            saved as SavedGameState,
            loadFromStorage<LegacyScreen | null>('game-screen', null)
          );
          updateGameState(restored);
          resumeTurn(restored, updateGameState);
          return;
        } catch (e) {
          console.error('Could not restore saved game', e);
          setGameState(null);
          sayLocal('Could not restore this save. Starting a new game will replace it.', 'warning');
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
    if (!gameState.harvest) removeFromStorage(YEAR_ANNOUNCED_KEY);
    // Legacy metadata is discarded only after the combined write succeeded.
    removeFromStorage('game-screen');
  }, [gameState]);

  const handleStartGame = useCallback(
    (playersSetup: PlayerSetup[], online?: boolean) => {
      // The New Game screen prefills from this, however it's opened (the 🏆 button reloads the page).
      saveToStorage(LAST_SETUP_KEY, playersSetup);
      const { tiles, map, links } = buildBoardFromTemplates(
        tilesData as TileJSON[],
        playersSetup.length
      );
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
      // Do not start a local roll or bot while the host seat is being assigned.
      gameStart(initialGameState, () => {});

      // "Start Game" is a real user gesture, which iOS requires before it
      // will grant devicemotion access for shake-to-roll.
      requestShakeToRollPermission();

      clearScreen();

      sayLocal(
        `${initialGameState.activePlayer.name}, start the game by rolling the dice!`,
        'info'
      );

      if (online) {
        // The creating client's board is canonical: both the tile layout and
        // the turn order are randomised here, so it has to be uploaded before
        // anyone can join.
        void hostGame(initialGameState).then((codes) => {
          if (codes) {
            showScreen({
              content: <ShareCodesScreen gameState={initialGameState} />,
            });
          }

          updateGameState(initialGameState);
          resumeTurn(initialGameState, updateGameState);
        });
        return;
      }

      updateGameState(initialGameState);
      resumeTurn(initialGameState, updateGameState);
    },
    [updateGameState]
  );

  useOnlineSync({
    gameState,
    setGameState,
    setGameLog,
    updateGameState,
  });

  return (
    <div className="App">
      <GameAudio board={gameState} screen={screen} />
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
          const winner =
            gameState.players.find((p) => p.id === gameState.winner) ?? gameState.activePlayer;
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
                {tJsx('victory.congrats', {
                  title: honorific,
                  player: <PlayerLabel player={winner} />,
                })}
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
                style={{
                  display: 'flex',
                  columnGap: '1rem',
                  rowGap: 0,
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                }}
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
                    const previousPlayers = gameState
                      ? setupFromPlayers(gameState.players)
                      : undefined;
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
                      content: (
                        <NewGameModal onStart={handleStartGame} initialPlayers={previousPlayers} />
                      ),
                    });
                  }}
                >
                  👑 New Game
                </DecoratedButton>
              </div>
            </div>
          );
        })()}

      {gameState && <BotController gameState={gameState} updateGameState={updateGameState} />}

      {gameState && (
        <div id="mainContainer">
          <TurnWaitShield gameState={gameState} />
          <TurnAnnouncement gameState={gameState} />
          <AutoEndTurnNotice gameState={gameState} updateGameState={updateGameState} />

          <ShieldColumn gameState={gameState} updateGameState={updateGameState} />

          <ScreenRenderer gameState={gameState} updateGameState={updateGameState} />

          <div className="board-section">
            {/* liveBanner mirrors whoever is on turn, so an observer sees
                their banner change as it happens; it retires once the state
                carrying it has been applied (online/liveFeedStore.ts). */}
            {!screen && (
              <GameMessage
                message={liveFeed.banner ?? gameState.gameMessage}
                players={gameState.players}
              />
            )}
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
