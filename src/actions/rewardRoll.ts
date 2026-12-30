import type { GameState } from '../game/GameState';
import { rollDice } from '../game/Dice';
import { markReady, waitFor, RewardSource, UpdateBoard } from '../game/turn';
import { showDice, startDiceRoll } from '../utils/diceStore';
import { isHeadlessRun } from '../utils/headlessStore';
import { gameEvent } from '../utils/events';
import { showTreasureScreen, showTavernScreen, showSphynxScreen } from '../utils/screenStore';
import { t } from '../i18n';
import { handleTreasureBox } from './treasureBox';
import { handleSphynx } from './sphynx';
import { handleTavern } from './tavern';
import { lootTile } from './lootTile';
import { provokeZombiesByLoot } from './zombieAmbushEncounter';

export function resolveLoot(board: GameState, update: UpdateBoard, roll: number) {
  lootTile(board, board.activePlayer, board.activeTile, roll);
  markReady(board, update);
  gameEvent('displayTile', {});
  provokeZombiesByLoot(board, update);
  update(board);
}

const rewards = {
  treasure: handleTreasureBox,
  tavern: handleTavern,
  sphynx: handleSphynx,
  loot: resolveLoot,
};

export function promptReward(
  board: GameState,
  update: UpdateBoard,
  source: RewardSource,
  committed?: number
) {
  const apply = (roll: number) => rewards[source](board, update, roll);
  if (committed !== undefined || isHeadlessRun()) {
    apply(committed ?? rollDice());
    return;
  }

  waitFor(board, update, { kind: 'rollReward', source });
  showDice(apply, {
    recordRoll: (roll) => waitFor(board, update, { kind: 'rollReward', source, roll }),
  });
  switch (source) {
    case 'treasure':
      return showTreasureScreen(t('treasureBox.treasureFound'));
    case 'tavern':
      return showTavernScreen(board.activeTile.name);
    case 'sphynx':
      return showSphynxScreen();
    case 'loot':
      return startDiceRoll();
  }
}
