import { MOVE_STEP_MS } from '../game/constants';
import { GameState } from '../game/GameState';
import { promptReward } from './rewardRoll';
import { handleStables } from './stables';
import { handlePrison } from './prison';
import { handleKingCastle } from './king';
import { handleJoker } from './joker';
import { handlePortal } from './portal';
import { handleVisitOwnTile } from './visitOwnTile';
import { passStart } from './passStart';
import { afterMoveLogic } from './afterMoveLogic';
import { revealTile } from './revealTile';
import { showRuinsEncounter } from './ruinsEncounter';
import { say, narrate, narrateMove, openTopic } from '../utils/say';
import { resetRouteChoice } from '../utils/routeChoiceStore';
import { MovePlan } from './movePlan';
import { markReady, UpdateBoard } from '../game/turn';
import { gameEvent } from '../utils/events';
import { isHalted } from '../utils/haltStore';
import { isHeadlessRun } from '../utils/headlessStore';
import { setGameMessage } from '../utils/gameMessage';
import { recordSimTileVisit } from '../utils/simLogStore';
import { startDragonEncounter } from './dragonEncounter';
import { startCaravanEncounter } from './caravanEncounter';
import { startAmbushEncounter } from './ambushEncounter';
import { startRogueAttackEncounter } from './rogueAttackEncounter';
import { startWorkersEncounter } from './workersEncounter';
import { checkKnightPromotion } from './knightPromotion';
import { tickWildGarrisons } from '../game/wildGarrison';
import { t } from '../i18n';

export async function rollAndMove(
  board: GameState | null,
  updateGameState: (board: GameState) => void,
  plan: MovePlan,
  resumeAt?: number
) {
  if (!board || isHalted() || board.gameOver) return;
  if (resumeAt === undefined) {
    if (board.turn.kind === 'roll') board.advance({ kind: 'rolling', plan });
    if (board.turn.kind !== 'rolling') return;
    board.advance({ kind: 'moving', plan, next: 0 });
  } else if (board.turn.kind !== 'moving') return;

  const player = board.activePlayer;
  const { roll, path } = plan;
  const route = { dest: path[path.length - 1], path };
  if (!isHeadlessRun()) resetRouteChoice();

  setGameMessage(board, '');
  gameEvent('displayTile', {});

  const announceDestination = (dest: number) => {
    const nextTile = board.tiles[dest];
    let tileMessage = t('rollAndMove.rolledAndWentTo', {
      playerName: player.name,
      roll,
      tileName: nextTile.name,
    });

    if (!nextTile.isOwned()) {
      const cannotBuy =
        player.gold < nextTile.currentPrice.gold || player.fame < nextTile.requiredFame;
      const defenceTooStrong = player.armyPower < nextTile.getDefence(1);

      if (cannotBuy || defenceTooStrong) {
        const reasons = [
          ...(cannotBuy ? [t('rollAndMove.cannotBuyIt')] : []),
          ...(defenceTooStrong ? [t('rollAndMove.defenceTooStrong')] : []),
        ];
        tileMessage += t('rollAndMove.butReasons', {
          reasons: reasons.join(` ${t('common.and')} `),
        });
      }
    }

    // Logged as 'debug' locally but broadcast: to other players it's the only sign of the move.
    // An ownable tile's message instead opens a topic once the token lands (see below).
    if (!nextTile.isOwnable) {
      say(tileMessage, 'debug');
      narrate(tileMessage);
    }

    return tileMessage;
  };

  const proceedWithMove = async () => {
    if (isHalted()) return;
    const willCrossStart = route.path.includes(0);
    // After a reload only the topic opened on landing still needs the message.
    const arrivalMessage =
      resumeAt && !board.tiles[route.dest].isOwnable ? '' : announceDestination(route.dest);
    if (!resumeAt) {
      player.lastPath = [player.position, ...route.path.slice(0, -1)];
      player.lastPathEnd = route.dest;
    }

    // Step-by-step move with one animation interval per tile
    for (let step = (resumeAt ?? 0) + 1; step <= route.path.length; step++) {
      // The game was torn down (new game) while this loop was awaiting --
      // stop rather than keep mutating a board that nothing owns any more.
      if (isHalted()) return;

      const nextPos = route.path[step - 1];
      const willWrap = nextPos === 0;

      board.advance({ kind: 'moving', plan, next: step });
      player.position = nextPos;
      narrateMove(nextPos);

      if (willWrap) passStart(board, updateGameState);
      updateGameState(board);

      // Only the tile the move actually ENDS on counts as "landed on" --
      // tiles merely stepped over mid-roll (including a King's Castle
      // crossing that isn't also this move's last step) don't get logged.
      // Read AFTER the possible passStart above, so a landing that IS the
      // King's Castle crossing (which bumps player.circles inside
      // passStart) logs under the NEW circle it just started, not the one
      // this move began in.
      if (isHeadlessRun() && step === roll) recordSimTileVisit(board.tiles[nextPos].shortName);

      if (!isHeadlessRun()) {
        await new Promise((res) => setTimeout(res, MOVE_STEP_MS));
      }
    }

    if (isHalted()) return;

    // The rest of the visit (discovery, claim, battle, garrison) joins this as one line.
    if (board.tiles[route.dest].isOwnable) {
      openTopic(player.name, board.tiles[route.dest].name, arrivalMessage, 'debug', true);
    }

    board.advance({ kind: 'landing', plan });
    board.incTurns();
    tickWildGarrisons(board);
    const wasFogged = board.activeTile.fog;
    board.activeTile.fog = false;
    if (wasFogged) {
      revealTile(board);
    }

    // Show only the final tile the player landed on (the tiles passed over
    // during the roll stayed hidden) -- and only if it's an ownable tile.
    // Special tiles (King's Castle, Treasure Chest, etc.) get their own
    // dedicated screen right below via continueTileLogic, so auto-showing
    // the plain tile card underneath it would just be a redundant flash.
    gameEvent('displayTile', board.activeTile.isOwnable ? board.activeTile : {});

    updateGameState(board);

    const continueTileLogic = () => land(board, updateGameState, plan);
    // Knighthood is granted once the move has actually finished (token has
    // landed) but before the tile's own screen — most importantly the King's
    // Castle screen itself, on a turn that lands exactly there — so the
    // promotion always reads as "you arrived, and by the way you're a
    // Knight now" rather than interrupting the move mid-animation.
    if (checkKnightPromotion(board, updateGameState, continueTileLogic, willCrossStart)) return;
    continueTileLogic();
  };

  // Random encounters come after the roll, before movement starts.
  if (resumeAt !== undefined) return proceedWithMove();
  let continuation: Promise<void> | undefined;
  const continueFn = () => {
    if (board.turn.kind === 'pending') board.advance(board.turn.then);
    if (board.turn.kind !== 'moving' || continuation) return;
    continuation = proceedWithMove();
  };

  board.forcedEncounter = undefined;
  switch (plan.forced ?? plan.beforeMove) {
    case 'dragon':
      if (startDragonEncounter(board, updateGameState, continueFn, !!plan.forced))
        return continuation;
      break;
    case 'caravan-gold':
      if (startCaravanEncounter(board, updateGameState, continueFn, 'gold')) return continuation;
      break;
    case 'caravan-slaves':
      if (startCaravanEncounter(board, updateGameState, continueFn, 'slaves')) return continuation;
      break;
    case 'caravan-horses':
      if (startCaravanEncounter(board, updateGameState, continueFn, 'horses')) return continuation;
      break;
    case 'rogue':
      if (startRogueAttackEncounter(board, updateGameState, continueFn)) return continuation;
      break;
    case 'workers':
      if (startWorkersEncounter(board, updateGameState, continueFn)) return continuation;
      break;
    case 'joker':
      handleJoker(board, updateGameState, continueFn);
      return continuation;
  }

  await proceedWithMove();
}

/** The reveal, castle crossing, and turn count have already been committed. */
export function land(board: GameState, updateGameState: UpdateBoard, plan: MovePlan) {
  const player = board.activePlayer;

  const tile = board.activeTile;
  if (tile.id === 'portal') {
    handlePortal(board, updateGameState, plan.portalExit ?? 0, () =>
      land(board, updateGameState, plan)
    );
    return;
  }

  board.advance({ kind: 'resolve' });

  if (tile.id === 'treasure-chest') return promptReward(board, updateGameState, 'treasure');
  if (tile.id === 'tavern') return promptReward(board, updateGameState, 'tavern');
  if (tile.id === 'sphynx') return promptReward(board, updateGameState, 'sphynx');

  if (tile.id === 'stables') {
    handleStables(board, updateGameState);
    return;
  }

  if (tile.id === 'prison') {
    handlePrison(board, updateGameState);
    return;
  }

  if (tile.id === 'king-castle') {
    handleKingCastle(board, updateGameState);
    return;
  }

  if (tile.id === 'joker') {
    handleJoker(board, updateGameState);
    return;
  }

  if (tile.id === 'ruins') {
    showRuinsEncounter(board, updateGameState, () => markReady(board, updateGameState));
    return;
  }

  if (tile.id === 'road') {
    const finish = () => {
      if (board.turn.kind === 'pending') board.advance(board.turn.then);
      afterMoveLogic(board, updateGameState);
    };

    if (plan.onLanding === 'caravan' && startCaravanEncounter(board, updateGameState, finish))
      return;
    if (plan.onLanding === 'ambush' && startAmbushEncounter(board, updateGameState, finish)) return;
    finish();
    return;
  }

  if (tile.isOwned() && tile.owner === player.id) {
    handleVisitOwnTile(board, updateGameState);
    return;
  }

  afterMoveLogic(board, updateGameState);
}
