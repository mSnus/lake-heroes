import { completeAction, waitFor } from '../game/turn';
import React from 'react';
import { GameState } from '../game/GameState';
import { Player } from '../game/Player';
import { Tile } from '../game/Tile';
import { TileClaimScreen } from '../components/screens/TileClaimScreen';
import { showScreen } from '../utils/screenStore';
import { isHeadlessRun } from '../utils/headlessStore';
import { planClaimGarrison } from '../ai/botPlans';
import { setTileGarrison } from './garrisonTile';
import { remainingCapacity, garrisonSlotCapacity } from '../game/army';

export interface TileClaimScreenParams {
  tile: Tile;
  player: Player;
  gameState: GameState;
  updateGameState: (board: GameState) => void;
}

export function showTileClaimScreen(params: TileClaimScreenParams): void {
  const { tile, player, gameState, updateGameState } = params;
  if (player.isComputer || isHeadlessRun()) {
    // Mirrors TileClaimScreen's own totalMilitiaPool/maxGarrison derivation.
    const totalMilitiaPool = player.militia + tile.garrisonMilitia;
    const maxGarrison = Math.min(
      tile.garrisonMilitia +
        remainingCapacity(
          tile.garrisonMilitia,
          tile.garrisonRiders,
          tile.garrisonSlots,
          'militia',
          garrisonSlotCapacity()
        ),
      totalMilitiaPool
    );
    const amount = planClaimGarrison(player, maxGarrison, totalMilitiaPool, tile.level);
    if (amount > 0) {
      setTileGarrison(gameState, player, tile, amount);
      updateGameState(gameState);
    }

    if (gameState.turn.kind === 'pending' && gameState.turn.action.kind === 'garrison') {
      completeAction(gameState, updateGameState);
    }

    return;
  }

  waitFor(gameState, updateGameState, { kind: 'garrison' });
  showScreen({ content: React.createElement(TileClaimScreen, params) });
}
