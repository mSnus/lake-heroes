import React, { useState } from 'react';
import { Karma } from '../snippets/Karma';
import { GameState } from '../../game/GameState';
import { Tower } from '../snippets/Tower';
import { Player } from '../../game/Player';
import { clearScreen } from '../../utils/screenStore';
import { playerScore } from '../../game/score';
import { getArtifact } from '../../game/artifacts';
import { totalWealth } from '../../game/wealth';
import { STARS_TO_WIN } from '../../utils/stars';
import { playerTurnIncome } from '../../game/income';
import { computeAnnualReward, KingsGraceReward, kingsGraceEnded } from '../../game/kingsGrace';
import { formatArmy } from '../../utils/formatArmy';
import { PlayerLabel } from '../snippets/PlayerLabel';
import { Gold } from '../snippets/Gold';
import { DecoratedButton } from '../ui/DecoratedButton';
import { useT } from '../../i18n';
import { ResourceTradeBlock } from './ResourceTradeBlock';
import { Resource } from '../../game/resources';
import { playerTradeBuyPrice, playerTradeSellPrice, tradedDirection, recordTradeDirection } from '../../game/playerTrade';
import { isLocalTurn } from '../../game/seats';
import { say } from '../../utils/say';
import '../../styles/GameMenu.css';
import '../../styles/RealmOverviewScreen.css';

interface RealmOverviewScreenProps {
  gameState: GameState;
  /** Given when opened by the player whose turn it is -- trading with others needs it. */
  updateGameState?: (gameState: GameState) => void;
}

/** "+N" only when there is actually something coming in -- a permanent
 * "(+0)" on every line is noise. Riders never show one: no tile produces
 * them (see game/income.ts's tileTurnIncome, whose units land on militia). */
const delta = (n: number) => (n > 0 ? <span className="realm-delta">+{n}</span> : null);

/** Emoji alone are unreadable to anyone who hasn't memorised them -- the
 * names ride along as a tooltip. */
const artifactNames = (player: Player) =>
  player.artifacts.map((id) => getArtifact(id)?.name ?? id).join(', ');

/** The grace's unit payout before the army-slot fit clamps it down to
 * whatever room the player actually has (see kingsGrace.ts's
 * fitGraceUnits) -- what they'd get with empty slots, not what they're
 * really about to get. Watching for a full army and freeing room before
 * passing the King is the player's own lookout; this is a forecast, not a
 * promise. */
const hypotheticalUnits = (a: KingsGraceReward) => a.tileUnits + a.graceMilitiaOffered + a.graceRidersOffered;

/** Where a lap's pay comes from, as the row's tooltip -- the same breakdown
 * the player pane used to hide behind a click on its 🏰 figure. The grace is
 * the one source that can pay riders, so it spells out the tiers instead of
 * a single 👬 headcount. */
const annualBreakdown = (t: (k: string, v?: any) => string, a: KingsGraceReward): string => {
  const part = (gold: number, units: number, label: string) => {
    const items = [gold > 0 ? `${gold}🟡` : null, units > 0 ? `${units}👬` : null].filter(Boolean);
    return items.length > 0 ? `${items.join(` ${t('common.and')} `)} ${label}` : null;
  };

  const grace = [
    a.kingsGold > 0 ? `${a.kingsGold}🟡` : null,
    a.graceMilitiaOffered + a.graceRidersOffered > 0
      ? formatArmy(a.graceMilitiaOffered, a.graceRidersOffered)
      : null,
  ].filter(Boolean);

  return [
    grace.length > 0
      ? `${grace.join(` ${t('common.and')} `)} ${
          a.kingsHandicap < 1
            ? t('currentPlayer.asKingsGraceHandicapped', { pct: Math.round(a.kingsHandicap * 100) })
            : t('currentPlayer.asKingsGrace')
        }`
      : null,
    part(a.tileGold, a.tileUnits, t('currentPlayer.fromYourTiles')),
    part(a.arifactGold, 0, t('currentPlayer.fromPristineDiamond')),
  ]
    .filter(Boolean)
    .join(', ');
};

/**
 * Read-only survey of every player in the realm -- holdings, per-turn income,
 * estate and standing. Opened from the King's Castle tile when the active
 * player isn't standing on it (see BoardCanvas), so it never competes with
 * the Castle's own recruiting screen.
 */
const RealmOverviewScreen: React.FC<RealmOverviewScreenProps> = ({ gameState, updateGameState }) => {
  const t = useT();
  const me = gameState.activePlayer;
  const canTrade = !!updateGameState && !me.isComputer && isLocalTurn(gameState) && !gameState.harvest;
  const [tradingWith, setTradingWith] = useState<number | null>(null);
  const [, rerender] = useState(0);

  const logTrade = (other: Player, traded?: Partial<Record<Resource, number>>) => {
    for (const r of ['food', 'arms'] as Resource[]) {
      const n = traded?.[r] ?? 0;
      if (n === 0) continue;
      recordTradeDirection(gameState, other.id, r, n > 0 ? 'buy' : 'sell');
      const items = `${Math.abs(n)}${r === 'food' ? '🥙' : '⚔️'}`;
      const gold = Math.abs(n) * (n > 0 ? playerTradeBuyPrice(r) : playerTradeSellPrice(r));
      say(
        t(n > 0 ? 'playerTrade.bought' : 'playerTrade.sold', { playerName: me.name, otherName: other.name, items, gold }),
        'info'
      );
    }

    updateGameState?.(gameState);
    rerender((v) => v + 1);
  };

  // Strongest first -- the screen leads with the power score, so it reads as
  // a standings table rather than an arbitrary turn-order list.
  const ranked = [...gameState.players].sort(
    (a, b) => playerScore(gameState, b) - playerScore(gameState, a)
  );

  const tilesOf = (player: Player) =>
    gameState.tiles.filter((tile) => tile && tile.owner === player.id);

  return (
    <div className="realm-screen">
      <div className="realm-inner">
        {ranked.map((player) => {
          const graceEnded = kingsGraceEnded(gameState);
          const income = playerTurnIncome(gameState, player);
          const tiles = tilesOf(player);
          const annual = computeAnnualReward(gameState, player);

          return (
            <div key={player.id} className="realm-player">
              <div className="realm-player-name">
                <PlayerLabel player={player} showImage bold /> <Karma karma={player.karma} />
              </div>
              {canTrade && player.id !== me.id && (
                <button
                  className="realm-trade-button"
                  onClick={() => setTradingWith(tradingWith === player.id ? null : player.id)}
                >
                  {t('playerTrade.tradeWith', { name: player.name })}
                </button>
              )}
              {canTrade && tradingWith === player.id && (
                <div className="realm-trade">
                  <ResourceTradeBlock
                    key={player.id}
                    player={me}
                    counterparty={player}
                    modes={['buy', 'sell']}
                    buyPrice={playerTradeBuyPrice}
                    sellPrice={playerTradeSellPrice}
                    rowLimit={(mode, r) => {
                      const done = tradedDirection(gameState, player.id, r);
                      return done && done !== mode ? 0 : Infinity;
                    }}
                    onTrade={(traded) => logTrade(player, traded)}
                  />
                </div>
              )}
              {player.artifacts.length > 0 && (
                <div className="realm-artifacts" title={artifactNames(player)}>
                  {player.artifacts.map((id) => getArtifact(id)?.emoji ?? '').join('')}
                </div>
              )}

              <div className="realm-stats">
                <span>{player.fame}🏆</span>
                <span>
                  <Gold amount={player.gold} />
                  {delta(income.gold)}
                </span>
                <span>
                  {player.food}🥙{delta(income.food)}
                </span>
                <span>
                  {player.arms}⚔️{delta(income.arms)}
                </span>
                <span>
                  {player.militia}🧍{delta(income.units)}
                </span>
                <span>{player.riders}🐎</span>
              </div>

              {!graceEnded && (
                <div className="realm-annual" title={annualBreakdown(t, annual)}>
                  <span className="realm-annual-label">🏰 {t('year.yearlyBonusLabel')}:</span>
                  {annual.totalGold > 0 && (
                    <span>
                      +<Gold amount={annual.totalGold} />
                    </span>
                  )}
                  {hypotheticalUnits(annual) > 0 && <span>+{hypotheticalUnits(annual)}👬</span>}
                  {annual.kingsHandicap < 1 && (
                    <span className="realm-annual-grace">
                      {t('realmOverview.gracePct', { pct: Math.round(annual.kingsHandicap * 100) })}
                    </span>
                  )}
                </div>
              )}

              {tiles.length > 0 ? (
                <ul className="realm-tiles">
                  {tiles.map((tile) => (
                    <li key={tile.id} className={tile.isYielded ? 'realm-tile yielded' : 'realm-tile'}>
                      <span style={{ color: tile.groupTextColor }}>{tile.name}</span>
                      <span className="realm-tile-meta">
                        <Tower amount={tile.level} where="before" />
                        {tile.garrison > 0 && <> · {tile.garrison}🛡️</>}
                        {tile.isYielded && <> · 👑</>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="realm-no-tiles">{t('realmOverview.noTiles')}</div>
              )}

              <div className="realm-totals">
                <span>{playerScore(gameState, player)}⭐</span>
                <span>{totalWealth(gameState, player)}🧮</span>
                {/* 🌟, not ⭐ -- this is the prisoners-taken win counter (see
                    utils/stars.ts), not the power score just left of it. */}
                <span>
                  {player.stars}/{STARS_TO_WIN}🌟
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="game-menu" style={{ marginTop: '1rem' }}>
        <DecoratedButton onClick={clearScreen}>{t('common.close')}</DecoratedButton>
      </div>
    </div>
  );
};

export default RealmOverviewScreen;
