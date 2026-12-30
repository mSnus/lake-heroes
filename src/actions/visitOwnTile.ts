import { GameState } from '../game/GameState';
import { say } from '../utils/say';
import { markReady } from '../game/turn';
import { syndicateMultiplier } from '../game/syndicate';
import { groupEffectMultiplier } from '../game/groupEffects';
import { setGameMessage } from '../utils/gameMessage';
import { VISIT_GOLD_MULT, VISIT_UNITS_SHARE } from '../game/constants';
import { famineShare } from '../game/income';
import { t } from '../i18n';

const RESOURCE_EMOJI = { gold: '🟡', food: '🥙', arms: '⚔️' };
export function handleVisitOwnTile(
  board: GameState | null,
  updateGameState: (board: GameState) => void
) {
  if (!board) return;

  const tile = board.activeTile;
  const player = board.activePlayer;

  console.log('Action: visit own tile', player, tile);

  if (tile.isYielded) {
    setGameMessage(board, t('visitOwnTile.yourTileYielded', { tileName: tile.name }));
    updateGameState(board);
    markReady(board, updateGameState);
    return;
  }

  const mult = syndicateMultiplier(board, player, tile.group);
  const syndicateTag = mult > 1 ? ' (💰×2)' : '';
  const effectMult = groupEffectMultiplier(board, player, tile);

  const rewards = [];
  if (tile.bonusType === 'gold' || tile.bonusType === 'food' || tile.bonusType === 'arms') {
    const reward = Math.round((tile.bonuses[tile.level] || 0) * mult * effectMult * famineShare(board, tile) * VISIT_GOLD_MULT);
    rewards.push(`${reward}${RESOURCE_EMOJI[tile.bonusType]}`);
    player[tile.bonusType] += reward;
  }

  if (tile.bonusType === 'units') {
    const unitsReward = Math.round((tile.bonuses[tile.level] || 0) * mult * effectMult * VISIT_UNITS_SHARE);
    rewards.push(`${unitsReward}🧍`);
    player.units += unitsReward;
  }

  const rewardsStr = rewards.join(` ${t('common.and')} `);
  say(t('visitOwnTile.provides', { tileName: tile.name, playerName: player.name, rewards: rewardsStr, syndicateTag }), 'info');

  updateGameState(board);
  markReady(board, updateGameState);
}
