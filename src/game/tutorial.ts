import { GameState } from './GameState';
import { Player } from './Player';
import { playerOptions } from './PlayerOptions';
import { Tile, TileJSON } from './Tile';
import { dirBetween } from './mapgen/roads';
import { energyFor, resolveBrawlCombat } from './battleGrid/engine';
import { GridBattleState } from './battleGrid/types';
import { KNIGHT_FAME, MILITIA_HP, MOVE_STEP_MS, TURNS_PER_YEAR } from './constants';
import { collectTileTurnIncome, playerTurnIncome, tileTurnIncome } from './income';
import { pay, unitCost } from './resources';
import { STARS_TO_WIN } from '../utils/stars';
import tiles from '../settings/tiles.json';

// A short clockwise road around the 2x3 dragon cliff. The castle is always slot zero.
const route = [
  [1, 0],
  [2, 0],
  [3, 0],
  [3, 1],
  [3, 2],
  [3, 3],
  [3, 4],
  [2, 4],
  [1, 4],
  [0, 4],
  [0, 3],
  [0, 2],
  [0, 1],
  [0, 0],
];
const places = [
  'king-castle',
  'road',
  'cows-farm',
  'road',
  'swords',
  'road',
  'windmill',
  'road',
  'gold-mine',
  'road',
  'wheat-field',
  'road',
  'cabbage-field',
  'road',
];
const field = places.indexOf('wheat-field');
const slots = route.map(([x, y]) => ({ x, y }));
const cells = Array<number>(20).fill(0);
const links = slots.map(({ x, y }, i) => {
  const next = (i + 1) % slots.length;
  const to = slots[next];
  cells[y * 4 + x] |= 1 << dirBetween(x, y, to.x, to.y);
  cells[to.y * 4 + to.x] |= 1 << dirBetween(to.x, to.y, x, y);
  return [next];
});
export const practiceMap = { cols: 4, rows: 5, slots, cells };

// Start in melee range. A local seed gives the same one-round fight on every replay.
export const skirmish: GridBattleState = {
  cols: 6,
  rows: 5,
  turn: 1,
  status: 'ongoing',
  obstacles: [],
  reserves: [],
  units: [
    [1, 1],
    [1, 3],
    [2, 1],
    [2, 2],
    [2, 3],
    [2, 4],
    [3, 1],
    [3, 3],
  ].map(([col, row], i) => ({
    id: String(i),
    col,
    row,
    stableIndex: i,
    side: i < 6 ? 'attacker' : 'defender',
    kind: 'militia',
    hp: MILITIA_HP,
    maxHp: MILITIA_HP,
    energy: energyFor('militia'),
    retreatStreak: 0,
    safetyMoves: 0,
    swapCooldown: 0,
  })),
};

export interface Lesson {
  chapter: number;
  text: string;
  action?: string;
  delay?: number;
  enter?: () => void;
  phase?: 'idle' | 'attack-defend' | 'impact' | 'outcome';
  target?: number;
  dice?: number;
  remaining?: number;
  cue?: 'clash' | 'rumble' | 'rustle';
}

// This board belongs only to the mounted tutorial. No saved game, AI scheduler,
// online transport or shared screen queue participates in its turns.
export function createTutorial(name: string, botName: string) {
  const cost = unitCost('riders');
  const hero = new Player({
    ...playerOptions[1],
    id: 1,
    name,
    gold: cost.gold + 20,
    units: 6,
    fame: KNIGHT_FAME - 1,
    position: field - 3,
  });
  const bot = new Player({
    ...playerOptions[0],
    id: 2,
    name: botName,
    gold: 0,
    units: 2,
    position: field - 7,
    isComputer: true,
    character: 'explorer',
  });
  const board = new GameState(
    places.map(
      (id) =>
        new Tile({
          ...(tiles.find((tile) => tile.id === id) as TileJSON),
          fog: false,
        })
    ),
    [hero, bot]
  );
  board.map = practiceMap;
  board.links = links;
  board.playerOrder = [0, 1];
  board.gameStarted = true;
  board.round = TURNS_PER_YEAR;
  const wheat = board.tiles[field];
  wheat.garrison = 2;
  hero.arms = cost.arms;
  hero.food = Math.max(0, cost.food - tileTurnIncome(wheat).food);
  hero.stars = STARS_TO_WIN - 1;
  // Park–Miller sequence chosen for these starting positions.
  let seed = 51;
  const fight = resolveBrawlCombat(skirmish, {
    rng: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    defenderAbsorbBonus: wheat.getGarrisonAbsorbBonus(1),
  });

  // One clock tick per road segment. Always let the last footstep finish.
  function roll(chapter: number, player: Player, dice: number, target?: number): Lesson[] {
    const frame = { chapter, dice, target, text: player.isComputer ? 'farmer' : 'travel' };
    return [
      {
        ...frame,
        remaining: dice,
        delay: 750,
        enter() {
          board.activePlayerIndex = board.players.indexOf(player);
          board.lastDice = dice;
          board.turn = {
            kind: 'rolling',
            plan: {
              roll: dice,
              path: Array.from(
                { length: dice },
                (_, j) => (player.position + j + 1) % places.length
              ),
              beforeMove: null,
              onLanding: null,
            },
          };
        },
      },
      ...Array.from({ length: dice }, (_, i) => ({
        ...frame,
        remaining: dice - i - 1,
        delay: MOVE_STEP_MS + 40,
        enter() {
          if (board.turn.kind === 'rolling' || board.turn.kind === 'moving')
            board.turn = { kind: 'moving', plan: board.turn.plan, next: i + 1 };
          player.position = links[player.position][0];
        },
      })),
    ];
  }

  const script: Lesson[] = [
    { chapter: 1, text: 'start', action: 'roll', target: field },
    ...roll(1, hero, 3, field),
    {
      chapter: 2,
      text: 'guards',
      action: 'fight',
      target: field,
      enter() {
        board.turn = { kind: 'ready' };
      },
    },
    { chapter: 2, text: 'guards', phase: 'idle', delay: 750 },
    { chapter: 2, text: 'guards', phase: 'attack-defend', delay: 600, cue: 'rumble' },
    { chapter: 2, text: 'guards', phase: 'impact', delay: 380, cue: 'clash' },
    { chapter: 2, text: 'guards', phase: 'outcome', delay: 850 },
    {
      chapter: 2,
      text: 'claimed',
      action: 'guard',
      target: field,
      enter() {
        hero.militia = fight.state.units.filter((u) => u.side === 'attacker').length;
        wheat.garrison = 0;
        wheat.owner = hero.id;
        hero.ownedTiles.push(field);
        hero.fame++;
      },
    },
    {
      chapter: 2,
      text: 'guarded',
      target: field,
      delay: 950,
      enter() {
        hero.militia--;
        wheat.garrisonMilitia = 1;
      },
    },
    ...roll(2, bot, 2),
    {
      chapter: 3,
      text: 'harvest',
      action: 'collect',
      target: field,
      enter() {
        board.turn = { kind: 'harvest', stage: 'trade' };
        board.activePlayerIndex = 0;
      },
    },
    {
      chapter: 4,
      text: 'castle',
      action: 'roll',
      target: 0,
      cue: 'rustle',
      enter() {
        collectTileTurnIncome(board, hero);
        board.turn = { kind: 'roll' };
        board.round++;
      },
    },
    ...roll(4, hero, places.length - field, 0),
    {
      chapter: 4,
      text: 'knight',
      action: 'recruit',
      target: 0,
      enter() {
        board.turn = { kind: 'ready' };
        hero.isKnight = hero.fame >= KNIGHT_FAME;
      },
    },
    {
      chapter: 5,
      text: 'challenge',
      action: 'end',
      target: field,
      enter() {
        pay(hero, cost);
        hero.gainRiders(1);
      },
    },
    ...roll(5, bot, 5, field),
    {
      chapter: 5,
      text: 'won',
      action: 'finish',
      target: field,
      enter() {
        board.turn = { kind: 'ready' };
        bot.isPrisonerOfWar = true;
        hero.stars++;
        board.advance({ kind: 'finished' });
        board.winner = hero.id;
        board.winCondition = 'stars';
      },
    },
  ];
  return { board, script, fight, cost, harvest: () => playerTurnIncome(board, hero).food };
}
