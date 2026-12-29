import { GameState } from './GameState';
import { freeTiles } from './kingdomEvents';
import { CONTRACT_YEARS } from './constants';

/** The King pays whoever claims this tile first, until the end of `untilYear`. */
export interface KingsContract {
  tilePosition: number;
  award: number;
  untilYear: number;
}

const MIN_MULTIPLIER = 2;
const MAX_MULTIPLIER = 5;

/** Once every CONTRACT_YEARS: a contract open to every player for a random free
 * tile, paying 2x-5x its level-1 price. */
export function issueKingsContract(board: GameState, year: number): void {
  if (board.contractIssuedYear !== undefined && year - board.contractIssuedYear < CONTRACT_YEARS) return;
  const candidates = freeTiles(board);
  if (candidates.length === 0) return;

  const tilePosition = candidates[Math.floor(Math.random() * candidates.length)];
  const price = board.tiles[tilePosition].prices[1] ?? 0;
  const multiplier = MIN_MULTIPLIER + Math.random() * (MAX_MULTIPLIER - MIN_MULTIPLIER);
  const award = Math.ceil((price * multiplier) / 50) * 50;
  board.kingsContracts.push({ tilePosition, award, untilYear: year + CONTRACT_YEARS - 1 });
  board.contractIssuedYear = year;
}

/** Closes the contract on a just-claimed tile and returns its award, 0 if it had none. */
export function resolveKingsContractOnClaim(board: GameState, tilePosition: number): number {
  const idx = board.kingsContracts.findIndex((c) => c.tilePosition === tilePosition);
  if (idx === -1) return 0;
  return board.kingsContracts.splice(idx, 1)[0].award;
}
