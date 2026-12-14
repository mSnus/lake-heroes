import { GameState } from './GameState';
import { Player } from './Player';
import { resourcesGoldValue, unitGoldValue } from './resources';
import { SCORE_PER_ARTIFACT, SCORE_GOLD_PER_POINT } from './score';

/** An artifact's worth in gold, on the power score's own scale. */
export const ARTIFACT_GOLD_VALUE = SCORE_PER_ARTIFACT * SCORE_GOLD_PER_POINT;

// A player's wealth is what they hold (gold/units) plus the full price paid for
// every owned tile and its upgrades.
export function playerWealth(board: GameState, player: Player): { gold: number; units: number } {
  let gold = player.gold;
  let units = player.units;
  for (const idx of player.ownedTiles) {
    const t = board.tiles[idx];
    if (!t) continue;
    gold += t.currentPrice.gold;
    units += t.currentPrice.units;
  }

  return { gold, units };
}

/**
 * A player's total wealth expressed in gold: gold on hand, food and arms, every owned tile with
 * its upgrades, the whole army (garrisons included) valued by tier at its full recipe (see
 * unitGoldValue), and each artifact at ARTIFACT_GOLD_VALUE.
 */
export function totalWealth(board: GameState, player: Player): number {
  const w = playerWealth(board, player);
  const militiaValue = unitGoldValue('militia');
  const riderValue = unitGoldValue('riders');
  const owned = board.tiles.filter((tile) => tile?.owner === player.id);
  const garrisonMilitia = owned.reduce((sum, tile) => sum + tile.garrisonMilitia, 0);
  const garrisonRiders = owned.reduce((sum, tile) => sum + tile.garrisonRiders, 0);
  const armyValue = (player.militia + garrisonMilitia) * militiaValue + (player.riders + garrisonRiders) * riderValue;
  const tileUnitsValue = (w.units - player.units) * militiaValue;
  return w.gold + armyValue + tileUnitsValue + resourcesGoldValue(player) + player.artifacts.length * ARTIFACT_GOLD_VALUE;
}

/* Ranking players is done on power score now, not gold -- see
 * game/score.ts's strongestPlayer/weakestPlayer. totalWealth above survives
 * purely as a displayed figure (the 🧮 line on the realm overview). */
