import type { GameState } from '../game/GameState';
import { canEnd, UpdateBoard } from '../game/turn';
import { rollDice } from '../game/Dice';
import { claimTile } from '../actions/claimTile';
import { canLoot } from '../actions/lootTile';
import { sellTile } from '../actions/sellTile';
import { setTileGarrison } from '../actions/garrisonTile';
import { announce } from '../utils/announce';
import {
  getCharacterConfig,
  shouldClaimTile,
  shouldLootTile,
  pickUpgradeCandidate,
  pickGarrisonAction,
} from './decisions';
import { findSyndicateSaleCandidate } from './syndicate';
import { resolveLoot } from '../actions/rewardRoll';

export type BotDecision = { kind: 'roll' } | { kind: 'act'; run: () => void } | { kind: 'end' };

// One decision at a time. React waits between decisions and the simulator
// drains them immediately. Both re-evaluate after combat and resource changes.
export function nextBotDecision(
  board: GameState,
  updateGameState: UpdateBoard
): BotDecision | null {
  if (board.turn.kind === 'roll') return { kind: 'roll' };
  if (!canEnd(board.turn)) return null;
  const run = board.turn.kind === 'ready' ? chooseAfterMove(board, updateGameState) : null;
  return run ? { kind: 'act', run } : { kind: 'end' };
}

function chooseAfterMove(board: GameState, updateGameState: UpdateBoard): (() => void) | null {
  const player = board.activePlayer;
  const tile = board.activeTile;
  if (tile.isOwnable && !tile.isOwned() && !player.hasConsideredClaimThisTurn) {
    return () => {
      const cfg = getCharacterConfig(player);
      if (cfg?.buildsSyndicates && tile.requiredFame <= player.fame) {
        const saleCandidate = findSyndicateSaleCandidate(board, player, tile);
        if (saleCandidate) {
          announce(player, 'botController.sellForSyndicate', {
            saleName: saleCandidate.name,
            tileName: tile.name,
          });
          sellTile(board, player, saleCandidate);
        }
      }

      player.hasConsideredClaimThisTurn = true;
      if (shouldClaimTile(player, tile, board)) {
        announce(player, 'botController.claimTile', { tileName: tile.name });
        claimTile(board, updateGameState);
      } else if (canLoot(player) && shouldLootTile(player, tile, board)) {
        announce(player, 'botController.lootTile', { tileName: tile.name });
        resolveLoot(board, updateGameState, rollDice());
      }

      updateGameState(board);
    };
  }

  const cfg = getCharacterConfig(player);
  if (cfg && player.upgradesThisTurn < cfg.upgrade.maxPerTurn) {
    const candidate = pickUpgradeCandidate(board, player);
    if (candidate)
      return () => {
        player.gold -= candidate.prices[candidate.level + 1];
        candidate._level = candidate.level + 1;
        player.upgradesThisTurn++;
        updateGameState(board);
      };
  }

  const pick = pickGarrisonAction(board, player);
  if (!pick) return null;
  return () => {
    const { tile, amount } = pick;
    announce(player, 'botController.garrisonTile', { amount, tileName: tile.name });
    setTileGarrison(board, player, tile, tile.garrisonMilitia + amount);
    player.garrisonSpentThisTurn += amount;
    updateGameState(board);
  };
}
