import { GameState } from '../game/GameState';
import { showScreen, clearScreen } from '../utils/screenStore';
import { markReady, openMarket, completeAction } from '../game/turn';
import { isHeadlessRun } from '../utils/headlessStore';
import { buyUnits } from './buyUnits';
import { sellUnits } from './sellUnits';
import { upgradeSquad } from './upgradeSquad';
import KingsCastleModal from '../components/screens/KingsCastleModal';
import { narrate } from '../utils/say';
import { planArmyPurchase } from '../ai/botPlans';
import { t } from '../i18n';

export function handleKingCastle(
  board: GameState | null,
  updateGameState: (board: GameState) => void
) {
  if (!board) return;
  if (board.turns === 0) return;

  console.log('Action: king castle for', board.activePlayer);

  const player = board.activePlayer;
  let graceReceived: { gold: number; militia: number; riders: number } | null = null;
  if (!player.hasSeenCastleThisTurn) {
    player.hasSeenCastleThisTurn = true;
    narrate(t('king.narrateVisit', { playerName: player.name }));

    // Already paid on arriving here (see passStart); shown again on the screen.
    board.kingRewardMessage = t('king.kingsGrace');
    graceReceived = player.lastGrace;

    updateGameState(board);
  }

  if (player.isComputer || isHeadlessRun()) {
    for (const step of planArmyPurchase(player)) {
      if (step.kind === 'sell') sellUnits(board, step.count, updateGameState, step.tier);
      else if (step.kind === 'upgrade') upgradeSquad(board, step.count, updateGameState);
      else buyUnits(board, step.count, updateGameState, step.tier);
    }

    markReady(board, updateGameState);
    return;
  }

  openMarket(board, updateGameState, 'castle');
  showScreen({
    screenType: 'kings-castle',
    content: (
      <KingsCastleModal
        gameState={board}
        graceReceived={graceReceived}
        onBuy={(amount, tier) => {
          buyUnits(board, amount, updateGameState, tier);
        }}
        onSell={(tier, amount) => {
          sellUnits(board, amount, updateGameState, tier);
        }}
        onUpgrade={(count) => {
          upgradeSquad(board, count, updateGameState);
        }}
        onSkip={() => {
          clearScreen();
          completeAction(board, updateGameState);
        }}
      />
    ),
  });
}
