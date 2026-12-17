import { GameState, ForcedEncounter } from '../game/GameState';
import { routesAhead } from '../game/boardPath';
import { KARMA_PRISON_CHANCE } from '../game/constants';
import { pickRoute } from '../ai/decisions';
import { chosenRoute } from '../utils/routeChoiceStore';
import { isCursed } from '../utils/karma';
import { isHeadlessRun } from '../utils/headlessStore';
import { drawsDragon } from './dragonEncounter';
import { drawsRogueAttack } from './rogueAttackEncounter';
import { drawsWorkers } from './workersEncounter';
import { drawsJoker } from './jokerEncounter';
import { drawsCaravan } from './caravanEncounter';
import { drawsAmbush } from './ambushEncounter';
import { drawPortalExit } from './portal';

/** The six faces of the event die. */
export type EventFace = 'caravan' | 'joker' | 'dragon' | 'traders' | 'rogues' | 'nothing';

/** Everything a movement roll decides, drawn as the dice are thrown so the event die can show it. */
export interface MovePlan {
  roll: number;
  path: number[];
  /** Where the Portal leads, when the move ends on it. */
  portalExit?: number;
  beforeMove: 'dragon' | 'rogue' | 'workers' | 'joker' | null;
  onLanding: 'caravan' | 'ambush' | null;
  forced?: ForcedEncounter;
}

export function planMove(board: GameState, rolled: number): MovePlan {
  const player = board.activePlayer;
  let roll = rolled;

  // The road was picked before rolling (bots pick theirs now); the move follows it.
  const road =
    player.isComputer || isHeadlessRun()
      ? pickRoute(board, player, routesAhead(board, player.position))
      : chosenRoute(board);

  // A cursed player's die is quietly loaded whenever Prison sits on the picked road.
  if (isCursed(player)) {
    const prisonStep = road.path.findIndex((slot) => board.tiles[slot]?.id === 'prison') + 1;
    if (prisonStep >= 1 && Math.random() < KARMA_PRISON_CHANCE) roll = prisonStep;
  }

  const path = road.path.slice(0, roll);
  while (path.length < roll) path.push(board.links[path[path.length - 1]][0]);

  const dest = path[path.length - 1];
  const portalExit = board.tiles[dest].id === 'portal' ? drawPortalExit(board, dest) : undefined;
  const plan: MovePlan = { roll, path, portalExit, beforeMove: null, onLanding: null };

  // Cheat: a forced encounter takes the place of the usual draw, unless it can't happen.
  const forced = board.forcedEncounter;
  const raidable = player.ownedTiles.some((idx) => !board.tiles[idx]?.isYielded);
  if (forced && (forced !== 'rogue' || raidable)) return { ...plan, forced };

  if (drawsDragon(board)) plan.beforeMove = 'dragon';
  else if (drawsRogueAttack(board)) plan.beforeMove = 'rogue';
  else if (drawsWorkers(board)) plan.beforeMove = 'workers';
  // One Joker a turn: none at random when the move may end on his tile anyway (the Portal can lead there).
  else if (!['joker', 'portal'].includes(board.tiles[dest].id) && drawsJoker(board)) plan.beforeMove = 'joker';

  // Caravans and ambushes only ever meet a player on empty road.
  if (board.tiles[portalExit ?? dest].id === 'road') {
    if (drawsCaravan(board)) plan.onLanding = 'caravan';
    else if (drawsAmbush(board)) plan.onLanding = 'ambush';
  }

  return plan;
}

const FACES: Record<string, EventFace> = {
  dragon: 'dragon',
  rogue: 'rogues',
  ambush: 'rogues',
  workers: 'traders',
  joker: 'joker',
  caravan: 'caravan',
  'caravan-gold': 'caravan',
  'caravan-slaves': 'caravan',
  'caravan-horses': 'caravan',
};

export function eventFace(plan: MovePlan): EventFace {
  return FACES[plan.forced ?? plan.beforeMove ?? plan.onLanding ?? ''] ?? 'nothing';
}
