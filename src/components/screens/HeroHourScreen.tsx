import React from 'react';
import { Player } from '../../game/Player';
import { Tile } from '../../game/Tile';
import { GameState } from '../../game/GameState';
import { prepareFight } from '../../actions/fight';
import { ScreenBackground } from './ScreenBackground';
import { Fade } from './Fade';
import { PlayerLabel } from '../snippets/PlayerLabel';
import { changeKarma } from '../../utils/karma';
import { formatArmy } from '../../utils/formatArmy';
import { useT } from '../../i18n';
import '../../styles/BattleScreen.css';

interface HeroHourScreenProps {
  activePlayer: Player;
  opponents: Player[];
  tile: Tile;
  tileOwner: Player | null;
  gameState: GameState;
  updateGameState: (gs: GameState) => void;
  onFightDone: () => void;
  onGreetDone: () => void;
}

export const HeroHourScreen: React.FC<HeroHourScreenProps> = ({
  activePlayer,
  opponents,
  tile,
  tileOwner,
  gameState,
  updateGameState,
  onFightDone,
  onGreetDone,
}) => {
  const t = useT();
  const handleFight = (opponent: Player) => {
    // Karma judges the choice to attack, not whether it pays off.
    changeKarma(activePlayer, -1);
    const battlefieldUnits = Math.min(activePlayer.units, opponent.units);
    prepareFight(
      gameState,
      updateGameState,
      { kind: 'duel', opponent: opponent.id, units: battlefieldUnits },
      onFightDone
    )();
  };

  const handleGreet = () => {
    onGreetDone();
  };

  const greetLabel = tileOwner
    ? t('heroHourScreen.goToGuards', { tileName: tile.name })
    : t('heroHourScreen.greetAndPass');

  return (
    <ScreenBackground image="assets/screens/battle.jpg">
      <Fade />
      <div className="battle-screen">
        <div className="battle-header">{t('battleScreen.heroHour')}</div>
        <p className="hero-hour-message">
          <PlayerLabel player={activePlayer} /> {formatArmy(activePlayer.militia, activePlayer.riders)} {t('heroHourScreen.encounters')}{' '}
          {opponents.map((opponent, i) => (
            <React.Fragment key={opponent.id}>
              {i > 0 && ', '}
              <PlayerLabel player={opponent} /> {formatArmy(opponent.militia, opponent.riders)}
            </React.Fragment>
          ))}
          .
          <br />
          <br />
          {opponents.length === 1
            ? t('heroHourScreen.challengeSingular')
            : t('heroHourScreen.challengePlural')}
        </p>
        <div className="hero-hour-buttons">
          {opponents.map((opponent) => (
            <button
              key={opponent.id}
              className="game-menu-button"
              onClick={() => handleFight(opponent)}
            >
              {t('heroHourScreen.fightButton', { name: opponent.name })}
            </button>
          ))}
          <button className="game-menu-button" onClick={handleGreet}>
            {greetLabel}
          </button>
        </div>
      </div>
    </ScreenBackground>
  );
};
