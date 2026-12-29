import React, { useState } from 'react';
import { GameState } from '../../game/GameState';
import { currentYear } from '../../game/year';
import { GAME_START_YEAR } from '../../game/constants';
import GameModal from './GameModal';
import { DecoratedButton } from '../ui/DecoratedButton';
import { ResourceTradeBlock } from './ResourceTradeBlock';
import { PlayerLabel } from '../snippets/PlayerLabel';
import { Gold } from '../snippets/Gold';
import { Fame } from '../snippets/Fame';
import { Food } from '../snippets/Food';
import { Arms } from '../snippets/Arms';
import { IncomeLabel, hasIncome } from '../snippets/IncomeLabel';
import { Militia } from '../snippets/Militia';
import { Rider } from '../snippets/Rider';
import { useT } from '../../i18n';
import '../../styles/modal.css';
import '../../styles/SquadHirePanel.css';
import '../../styles/HarvestModal.css';

interface HarvestModalProps {
  gameState: GameState;
  updateGameState: (gs: GameState) => void;
  /** Ends the player's Harvest turn. */
  onClose: () => void;
}

/**
 * A player's Harvest turn (see actions/harvest.ts): the year's income, and
 * the shared buy/sell/exchange trading block (see ResourceTradeBlock) to
 * trade food and arms at fixed prices.
 */
const HarvestModal: React.FC<HarvestModalProps> = ({ gameState, updateGameState, onClose }) => {
  const t = useT();
  const player = gameState.activePlayer;
  const calendarYear = GAME_START_YEAR + currentYear(gameState);
  // Static `content:` element handed to screenStore once at mount -- nothing
  // re-invokes it on trade, so force a re-render to show it immediately.
  const [, forceRerender] = useState(0);

  return (
    <GameModal
      className="game-modal harvest-modal"
      backgroundImage="assets/screens/harvest.webp"
      noBorder={true}
    >
      <div
        className="modal-content tavern-screen harvest-screen"
        style={{ color: 'white', fontFamily: 'HeroesTextured' }}
      >
        <h2 className="text-title" style={{ marginBottom: 0}}>
          {t('harvest.title')}
        </h2>
        <div className="harvest-subtitle">{t('harvest.subtitle', { year: calendarYear })}</div>
        <h3>
          <PlayerLabel player={player} bold />
        </h3>
        <div className="harvest-stats">
          <Fame amount={player.fame} />
          <Gold amount={player.gold} />
          <Food amount={player.food} />
          <Arms amount={player.arms} />
        </div>

        <div className="harvest-income">
          <div className="harvest-caption">{t('harvest.yearIncome')}</div>
          <div className="harvest-stats">
            {hasIncome({ ...player.lastYearIncome, units: 0 } ?? {}) ? (
              <IncomeLabel
                income={{ ...player.lastYearIncome, units: 0 }}
                unitColor={player.image}
                unitKnight={player.isKnight}
              />
            ) : (
              t('harvest.noIncome')
            )}
          </div>
        </div>

        <ResourceTradeBlock
          board={gameState}
          player={player}
          onTrade={() => {
            updateGameState(gameState);
            forceRerender((v) => v + 1);
          }}
          whenIdle={<DecoratedButton onClick={onClose}>{t('harvest.finish')}</DecoratedButton>}
        />
      </div>
    </GameModal>
  );
};

export default HarvestModal;
