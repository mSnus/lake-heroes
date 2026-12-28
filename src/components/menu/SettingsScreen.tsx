import React from 'react';
import { playCue } from '../../utils/gameAudio';
import { clearScreen } from '../../utils/screenStore';
import { DecoratedButton } from '../ui/DecoratedButton';
import { setSettings, useSettings } from '../../utils/settingsStore';
import { fullscreenSupported, setFullscreen } from '../../utils/fullscreen';
import { LANGUAGES, setLanguage, useLanguage, Language, useT } from '../../i18n';
import GameModal from '../screens/GameModal';
import '../../styles/modal.css';
import '../../styles/CheatScreen.css';
import '../../styles/SettingsScreen.css';

const SettingsScreen: React.FC = () => {
  const t = useT();
  const settings = useSettings();
  const language = useLanguage();

  return (
    <GameModal className="game-modal" backgroundImage="assets/screens/dragon.jpg" noBorder>
      <div className="modal-content cheat-screen settings-screen">
        <h2 className="game-title">⚙️ {t('settingsScreen.title')}</h2>

        <div className="settings-field">
          <label>{t('common.language')}</label>
          <select
            className="settings-language-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.name}
              </option>
            ))}
          </select>
        </div>

        {fullscreenSupported() && (
          <div className="settings-field">
            <label className="settings-toggle-label">
              <input
                type="checkbox"
                checked={settings.fullscreen}
                onChange={(e) => setFullscreen(e.target.checked)}
              />
              {t('settingsScreen.fullscreen')}
            </label>
            <span className="settings-hint">{t('settingsScreen.fullscreenHint')}</span>
          </div>
        )}

        {(['musicVolume', 'effectsVolume'] as const).map((key) => (
          <div className="settings-field settings-volume" key={key}>
            <label htmlFor={key}>
              {t(`settingsScreen.${key}`)}
              <output htmlFor={key}>{settings[key]}%</output>
            </label>
            <input
              id={key}
              type="range"
              min={0}
              max={100}
              value={settings[key]}
              aria-valuetext={`${settings[key]}%`}
              onChange={(e) => setSettings({ [key]: e.currentTarget.valueAsNumber })}
              onPointerUp={() => { if (key === 'effectsVolume') playCue('ding'); }}
            />
          </div>
        ))}

        <div className="settings-field">
          <label>{t('settingsScreen.gameLog')}</label>
          <select
            className="settings-language-select"
            value={settings.logMode}
            onChange={(e) => setSettings({ logMode: e.target.value as 'summary' | 'detailed' })}
          >
            <option value="summary">{t('settingsScreen.logSummary')}</option>
            <option value="detailed">{t('settingsScreen.logDetailed')}</option>
          </select>
        </div>

        <div className="settings-field">
          <label className="settings-toggle-label">
            <input
              type="checkbox"
              checked={settings.autoEndTurn}
              onChange={(e) => setSettings({ autoEndTurn: e.target.checked })}
            />
            {t('settingsScreen.autoEndTurn')}
          </label>
          <span className="settings-hint">{t('settingsScreen.autoEndTurnHint')}</span>
        </div>

        <div className="settings-field">
          <div className="settings-toggle-row">
            <label className="settings-toggle-label">
              <input
                type="checkbox"
                checked={settings.doNotDisplayBattles}
                onChange={(e) => setSettings({ doNotDisplayBattles: e.target.checked })}
              />
              {t('settingsScreen.doNotDisplayBattles')}
            </label>
            <label className="settings-toggle-label">
              <input
                type="checkbox"
                checked={settings.onlyAiBattles}
                disabled={!settings.doNotDisplayBattles}
                onChange={(e) => setSettings({ onlyAiBattles: e.target.checked })}
              />
              {t('settingsScreen.onlyAiBattles')}
            </label>
          </div>
          <span className="settings-hint">{t('settingsScreen.doNotDisplayBattlesHint')}</span>
        </div>

        <div className="settings-field">
          <label className="settings-toggle-label">
            <input
              type="checkbox"
              checked={settings.mapAutoZoom}
              onChange={(e) => setSettings({ mapAutoZoom: e.target.checked })}
            />
            {t('settingsScreen.mapAutoZoom')}
          </label>
          <span className="settings-hint">{t('settingsScreen.mapAutoZoomHint')}</span>
        </div>

        <div className="settings-field">
          <label htmlFor="hero-motion">{t('settingsScreen.heroMotion')}</label>
          <select
            id="hero-motion"
            className="settings-language-select"
            value={settings.heroMotion}
            onChange={(e) => setSettings({ heroMotion: e.target.value as typeof settings.heroMotion })}
          >
            <option value="system">{t('settingsScreen.motionSystem')}</option>
            <option value="on">{t('settingsScreen.motionOn')}</option>
            <option value="off">{t('settingsScreen.motionOff')}</option>
          </select>
        </div>

        <div className="settings-field">
          <label className="settings-toggle-label">
            <input
              type="checkbox"
              checked={!settings.disableFogOfWar}
              onChange={(e) => setSettings({ disableFogOfWar: !e.target.checked })}
            />
            {t('settingsScreen.fogOfWar')}
          </label>
          <span className="settings-hint">{t('settingsScreen.fogOfWarHint')}</span>
        </div>

        <div
          className="button-group"
          style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}
        >
          <DecoratedButton onClick={clearScreen}>{t('settingsScreen.saveAndClose')}</DecoratedButton>
        </div>
      </div>
    </GameModal>
  );
};

export default SettingsScreen;
