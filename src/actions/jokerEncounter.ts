import { GameState } from '../game/GameState';

const ENCOUNTER_CHANCE = 0.05;
// Only once every player at the table is a real contender -- a brand-new
// player isn't at risk of a random Taxes/Plague/Hurricane this early.
const MIN_FAME = 5;

/**
 * The Joker can also strike at random, before movement -- the same event
 * table and screen as landing on its own tile (see actions/joker.ts's
 * handleJoker), just a second, rarer way in.
 */
export function drawsJoker(board: GameState): boolean {
  if (board.players.some((p) => p.fame < MIN_FAME)) return false;
  return Math.random() < ENCOUNTER_CHANCE;
}
