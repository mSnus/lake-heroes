import { GameState } from '../game/GameState';
import { say, narrate } from '../utils/say';
import { TREASURE_BOX_MULTIPLIER } from '../game/constants';
import { currentYear } from '../game/year';
import { showScreen, clearScreen } from '../utils/screenStore';
import { markReady } from '../game/turn';
import { grantArtifact, pickRandomUnownedArtifact } from '../game/artifacts';
import { recordStatEvent } from '../game/statistics';
import { t } from '../i18n';
import { playerSpanHtml } from '../utils/html';
import { roundGold } from '../game/resources';

type TreasureSize = 'small' | 'medium' | 'large';

const TREASURE_SIZE_MULTIPLIERS: Record<TreasureSize, number> = {
  small: 1,
  medium: 2,
  large: 3,
};

const ARTIFACT_CHANCE = 0.25; // 25% chance to find an artifact
const MAX_ROLL = 6; // rollDice()'s upper bound — the best possible die result

// 0-60 small, 60-85 medium, 85-100 large
function rollTreasureSize(): TreasureSize {
  const roll = Math.random() * 100;
  if (roll < 60) return 'small';
  if (roll < 85) return 'medium';
  return 'large';
}

export function handleTreasureBox(
  board: GameState | null,
  updateGameState: (board: GameState) => void,
  roll: number
) {
  if (!board) return;
  console.log('Action: treasure box');

  const player = board.activePlayer;
  recordStatEvent(board, player, 'treasure');

  const wantsArtifact = Math.random() < ARTIFACT_CHANCE;
  const foundArtifact = wantsArtifact ? pickRandomUnownedArtifact(board, player) : null;

  // Every artifact this player could actually receive is already spoken
  // for (globally exhausted, or the Blade/Axe exclusivity rule blocks the
  // only one left) — compensate with the best possible chest instead of
  // falling back to a normal roll.
  const exhausted = wantsArtifact && !foundArtifact;
  const size: TreasureSize = exhausted ? 'large' : rollTreasureSize();
  const effectiveRoll = exhausted ? MAX_ROLL : roll;
  const sizeLabel = t(`treasureBox.size.${size}`);

  if (foundArtifact) {
    grantArtifact(player, foundArtifact);

    updateGameState(board);
    say(
      t('treasureBox.foundArtifact', {
        playerName: player.name,
        size: sizeLabel,
        artifactName: foundArtifact.name,
      }),
      'success'
    );

    markReady(board, updateGameState);
    showScreen({
      screenType: 'treasure-result',
      background: 'assets/screens/treasure.jpg',
      title: t('treasureBox.treasureFound'),
      htmlMessage: t('treasureBox.foundArtifactHtml', {
        playerSpan: playerSpanHtml(player.name, player.color),
        size: sizeLabel,
        artifactName: foundArtifact.name,
        emoji: foundArtifact.emoji,
      }),
      fade: true,
      buttons: [
        {
          label: t('treasureBox.letTreasuresGrow'),
          action: 'end-turn',
          onClick: () => {
            clearScreen();
            markReady(board, updateGameState);
          },
        },
      ],
    });
    return;
  }

  const MULTIPLIER_YEARS_START = 1;
  const MULTIPLIER_YEARS_6 = 2;
  const MULTIPLIER_YEARS_12 = 2.5;

  // Scales with the shared calendar, so a trailing player's haul is worth
  // the same as the leader's at any given moment.
  const years = currentYear(board);
  const yearMultiplier =
    years >= 12 ? MULTIPLIER_YEARS_12 : years >= 6 ? MULTIPLIER_YEARS_6 : MULTIPLIER_YEARS_START;

  const sizeMultiplier = TREASURE_SIZE_MULTIPLIERS[size];
  const goldReward = roundGold(
    effectiveRoll * TREASURE_BOX_MULTIPLIER * yearMultiplier * sizeMultiplier
  );

  player.gold += goldReward;

  updateGameState(board);
  narrate(
    t('treasureBox.foundGold', {
      playerName: player.name,
      size: sizeLabel,
      roll: effectiveRoll,
      gold: goldReward,
    })
  );

  markReady(board, updateGameState);
  showScreen({
    screenType: 'treasure-result',
    background: 'assets/screens/treasure.jpg',
    title: t('treasureBox.treasureFound'),
    htmlMessage: t('treasureBox.foundGoldHtml', {
      playerSpan: playerSpanHtml(player.name, player.color),
      size: sizeLabel,
      gold: goldReward,
    }),
    fade: true,
    buttons: [
      {
        label: t('treasureBox.letTreasuresGrow'),
        action: 'end-turn',
        onClick: () => {
          clearScreen();
          markReady(board, updateGameState);
        },
      },
    ],
  });
}
