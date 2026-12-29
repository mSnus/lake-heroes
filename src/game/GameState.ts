export type TurnPhase = 'before-move' | 'rolling' | 'moving' | 'after-move';

/** Cheat-forced random encounter (see GameState.forcedEncounter). */
export type ForcedEncounter = 'dragon' | 'caravan-gold' | 'caravan-slaves' | 'caravan-horses' | 'rogue' | 'workers' | 'joker';

import { Player } from './Player';
import { Tile } from './Tile';
import { KingsContract } from './kingsContracts';
import type { KingdomEvent, YearEffect } from './yearCore';
import type { PlayerTurnStat, PlayerStatEvent } from './statistics';
import { classicLinks } from './boardPath';
import type { BoardMap } from './mapgen/generateMap';

export class GameState {
  tiles: Tile[];
  /** Board graph: the slots each slot leads to (more than one = a fork). */
  links: number[][] = classicLinks();
  /** Generated road map; absent on saves from the classic hand-drawn board. */
  map?: BoardMap;
  players: Player[];
  playerOrder: number[];
  activePlayerIndex: number;
  lastDice: number;
  turns: number = 0;
  round: number = 1;
  gameStarted: boolean = false;
  turnPhase: TurnPhase;
  gameMessage: string = '';
  // Set while a sticky banner (a Joker result) stays up: blanking is ignored
  // until this player's next turn begins or another message replaces it.
  stickyMessageOwner: number | null = null;
  kingRewardMessage: string = '';
  kingsContracts: KingsContract[] = [];
  /** Year the last contract was issued for -- the next waits CONTRACT_YEARS. */
  contractIssuedYear?: number;
  // Decrees and other calendar-scoped effects currently in force -- see
  // game/year.ts. Empty for a save written before the calendar existed,
  // which is exactly "nothing in force".
  yearEffects: YearEffect[] = [];
  kingdomEvents: KingdomEvent[] = [];
  gameOver: boolean = false;
  /** Id of the player who ended the game, once gameOver is true -- the
   * victory screen falls back to activePlayer when unset (a save from
   * before this existed, which can only mean a Dragon win, since that was
   * the only way to end the game then). */
  winner?: number;
  /** How the game was won, for the victory screen's flavor text -- unset
   * only for the same pre-existing-save case `winner` is. */
  winCondition?: 'dragon' | 'stars';
  /** True for the Harvest round between two years: nobody moves and it is
   * not a day -- each player in turn trades food/arms, then ends their turn
   * (see actions/harvest.ts). */
  harvest: boolean = false;
  // True while the active player is serving a skipped (prison) turn — persisted
  // so a reload doesn't offer them the dice.
  skippingTurn: boolean = false;
  // Has the current player's turn-start work (flag resets, tile income, prison
  // tick, dragon offer — see actions/beginTurn.ts) already run? Guards against
  // running it twice when the same state is applied more than once, which a
  // reload or a re-synced online turn can do.
  turnStarted: boolean = false;
  // Per-player-per-turn history for the Statistics screen.
  turnStats: PlayerTurnStat[] = [];
  statEvents: PlayerStatEvent[] = [];
  // Cheat (👻 screen): forces the named random encounter to fire on the next
  // roll, bypassing its usual odds/eligibility, then clears itself.
  forcedEncounter?: ForcedEncounter;

  constructor(tiles: Tile[], players: Player[]) {
    this.tiles = tiles;
    this.players = players;
    this.playerOrder = this.shuffle(Array.from({ length: players.length }, (_, i) => i));
    this.activePlayerIndex = 0;
    this.lastDice = 1;
    this.turnPhase = 'before-move';
  }

  shuffle(arr: number[]): number[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }

    return arr;
  }

  get activePlayer(): Player {
    return this.players[this.playerOrder[this.activePlayerIndex]];
  }

  get activeTile(): Tile {
    return this.tiles[this.activePlayer.position];
  }

  setPhase(phase: TurnPhase) {
    this.turnPhase = phase;
  }

  incTurns() {
    this.turns = this.turns + 1;
  }
}
