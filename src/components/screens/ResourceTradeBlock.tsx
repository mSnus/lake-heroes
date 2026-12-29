import React, { useState } from 'react';
import {
  Resource,
  tradeResource,
  harvestBuyPrice,
  harvestSellPrice,
  exchangeBatch as harvestExchangeBatch,
  ExchangeBatch,
  exchangeResource,
  maxExchangeBatches,
} from '../../game/resources';
import { GameState } from '../../game/GameState';
import { Player } from '../../game/Player';
import { DecoratedSlider } from '../ui/DecoratedSlider';
import { Gold } from '../snippets/Gold';
import { Food } from '../snippets/Food';
import { Arms } from '../snippets/Arms';
import { useT } from '../../i18n';
import { tJsx } from '../../i18n/tJsx';
import { DecoratedButton } from '../ui/DecoratedButton';
import '../../styles/HarvestModal.css';

export type TradeMode = 'buy' | 'sell' | 'exchange';
type Mode = TradeMode;

const RESOURCES: Resource[] = ['food', 'arms'];
const EX_KEY = { food: 'foodToArms', arms: 'armsToFood' } as const;

interface ResourceTradeBlockProps {
  board: GameState;
  player: Pick<Player, 'gold' | 'food' | 'arms'>;
  /** Called after any trade/exchange mutates `player` in place, to persist
   * and re-render -- with what a buy/sell actually moved (+ bought, - sold). */
  onTrade: (traded?: Partial<Record<Resource, number>>) => void;
  /** Another player on the other side of the trade: what `player` buys comes out of their stock
   * and pays them, what `player` sells goes to them and they pay for it. */
  counterparty?: Pick<Player, 'gold' | 'food' | 'arms'>;
  /** Per-resource gold prices -- default to the Harvest's own rates.
   * Traveling Traders (see actions/workersEncounter.tsx) halves the buy
   * price and doubles the sell price of whichever resource it's bargaining
   * on. */
  buyPrice?: (r: Resource) => number;
  sellPrice?: (r: Resource) => number;
  /** Exchange batch size for `from` -- defaults to the Harvest's own 3:2
   * rate. Traveling Traders passes a flat 1:1 rate instead. */
  exchangeBatch?: (from: Resource) => ExchangeBatch;
  /** Shown in place of the Trade button while nothing is dialled in (the Harvest's Finish button). */
  whenIdle?: React.ReactNode;
  /** The modes offered; with just one, the mode switch is hidden. */
  modes?: Mode[];
  /** The sell button's label for the gold a sale brings, instead of "Sell … for …". */
  sellButtonLabel?: (gold: number) => React.ReactNode;
}

/**
 * The buy/sell/exchange trading block shared by the Harvest screen
 * (HarvestModal) and the Traveling Traders encounter (TravelingTradersModal)
 * -- identical UI and mechanics, just different prices/rates passed in.
 */
export const ResourceTradeBlock: React.FC<ResourceTradeBlockProps> = ({
  board,
  player,
  onTrade,
  buyPrice = (r) => harvestBuyPrice(board, r),
  sellPrice = (r) => harvestSellPrice(board, r),
  exchangeBatch = (from) => harvestExchangeBatch(board, from),
  whenIdle,
  modes = ['buy', 'sell', 'exchange'],
  sellButtonLabel,
  counterparty,
}) => {
  const t = useT();
  const [mode, setMode] = useState<Mode>(modes.includes('sell') ? 'sell' : modes[0]);
  const [amounts, setAmounts] = useState<Record<Resource, number>>({ food: 0, arms: 0 });
  const [preview, setPreview] = useState<Partial<Record<Resource, number>>>({});
  const [exAmounts, setExAmounts] = useState({ foodToArms: 0, armsToFood: 0 });
  const [exPreview, setExPreview] = useState<Partial<{ foodToArms: number; armsToFood: number }>>(
    {}
  );

  const shown = (r: Resource) => preview[r] ?? amounts[r];
  const shownEx = (k: 'foodToArms' | 'armsToFood') => exPreview[k] ?? exAmounts[k];
  const other = (r: Resource): Resource => (r === 'food' ? 'arms' : 'food');
  // Buying shares one purse between both rows, so each row's max leaves
  // room for what the other has dialled in.
  const ownMax = (r: Resource) =>
    mode === 'sell'
      ? player[r]
      : Math.max(0, Math.floor((player.gold - shown(other(r)) * buyPrice(other(r))) / buyPrice(r)));
  // The other side can only part with what it holds, and only pay with the gold it has.
  const theirMax = (r: Resource) =>
    !counterparty
      ? Infinity
      : mode === 'sell'
        ? Math.max(0, Math.floor((counterparty.gold - shown(other(r)) * sellPrice(other(r))) / sellPrice(r)))
        : counterparty[r];
  const maxFor = (r: Resource) => Math.min(ownMax(r), theirMax(r));

  const total = shown('food') + shown('arms');
  const goldDelta =
    mode === 'sell'
      ? shown('food') * sellPrice('food') + shown('arms') * sellPrice('arms')
      : -(shown('food') * buyPrice('food') + shown('arms') * buyPrice('arms'));

  const exTotalF2A = shownEx('foodToArms');
  const exTotalA2F = shownEx('armsToFood');
  const exActive = exTotalF2A > 0 || exTotalA2F > 0;
  const foodDelta =
    exTotalA2F * exchangeBatch('arms').get - exTotalF2A * exchangeBatch('food').give;
  const armsDelta =
    exTotalF2A * exchangeBatch('food').get - exTotalA2F * exchangeBatch('arms').give;

  const switchMode = (next: Mode) => {
    setMode(next);
    setAmounts({ food: 0, arms: 0 });
    setPreview({});
    setExAmounts({ foodToArms: 0, armsToFood: 0 });
    setExPreview({});
  };

  const trade = () => {
    const traded: Partial<Record<Resource, number>> = {};
    for (const r of RESOURCES) {
      const n = Math.min(amounts[r], maxFor(r));
      if (n <= 0) continue;
      const done = tradeResource(player, r, mode === 'buy' ? n : -n, buyPrice(r), sellPrice(r));
      traded[r] = done;
      if (counterparty && done > 0) {
        counterparty[r] -= done;
        counterparty.gold += done * buyPrice(r);
      } else if (counterparty && done < 0) {
        counterparty[r] -= done;
        counterparty.gold += done * sellPrice(r);
      }
    }

    setAmounts({ food: 0, arms: 0 });
    setPreview({});
    onTrade(traded);
  };

  const doExchange = () => {
    exchangeResource(player, 'food', exAmounts.foodToArms, exchangeBatch('food'));
    exchangeResource(player, 'arms', exAmounts.armsToFood, exchangeBatch('arms'));
    setExAmounts({ foodToArms: 0, armsToFood: 0 });
    setExPreview({});
    onTrade();
  };

  const resourceLabel = (r: Resource, amount: number | string) =>
    r === 'food' ? <Food amount={amount} /> : <Arms amount={amount} />;

  return (
    <>
      {modes.length > 1 && (
        <div className="harvest-mode">
          {modes.map((m) => (
            <button
              key={m}
              className={'harvest-mode-button' + (mode === m ? ' harvest-mode-button--active' : '')}
              onClick={() => switchMode(m)}
            >
              {m === 'buy'
                ? t('harvest.buyMode')
                : m === 'sell'
                  ? t('harvest.sellMode')
                  : t('harvest.exchangeMode')}
            </button>
          ))}
        </div>
      )}

      {mode !== 'exchange' &&
        RESOURCES.map((r) => (
          <div key={r} className="hire-row">
            <div className="hire-row-name harvest-exchange-from">
              {resourceLabel(r, '')}
              <span className="harvest-exchange-rate">
                <Gold amount={mode === 'buy' ? buyPrice(r) : sellPrice(r)} />
              </span>
            </div>
            <DecoratedSlider
              min={0}
              max={maxFor(r)}
              value={Math.min(shown(r), maxFor(r))}
              onPreview={(v) => setPreview((p) => ({ ...p, [r]: v }))}
              onCommit={(v) => {
                setAmounts((a) => ({ ...a, [r]: v }));
                setPreview((p) => ({ ...p, [r]: undefined }));
              }}
            />
            <div className="hire-row-amount-label">{shown(r)}</div>
          </div>
        ))}

      {mode === 'exchange' &&
        RESOURCES.map((from) => {
          const key = EX_KEY[from];
          const { give, get } = exchangeBatch(from);
          const max = maxExchangeBatches(player, from, exchangeBatch(from));
          return (
            <div key={from} className="hire-row">
              <div className="hire-row-name harvest-exchange-from">
                {resourceLabel(from, '')}
                <span className="harvest-exchange-rate">
                  {give}:{get}
                </span>
              </div>
              <DecoratedSlider
                min={0}
                max={max}
                value={Math.min(shownEx(key), max)}
                disabled={max === 0}
                onPreview={(v) => setExPreview({ [key]: v, [EX_KEY[other(from)]]: 0 })}
                onCommit={(v) => {
                  // One direction at a time: moving one slider zeroes the other.
                  setExAmounts({ foodToArms: 0, armsToFood: 0, [key]: v });
                  setExPreview({});
                }}
              />
              <div className="hire-row-amount-label">
                {resourceLabel(other(from), shownEx(key) * get)}
              </div>
            </div>
          );
        })}

      <div className="harvest-trade">
        {mode !== 'exchange' && total > 0 ? (
          <DecoratedButton onClick={trade}>
            <span className="trade-button-line">
              {mode === 'sell' && sellButtonLabel
                ? sellButtonLabel(goldDelta)
                : tJsx(mode === 'buy' ? 'harvest.buyItemsFor' : 'harvest.sellItemsFor', {
                    items: (
                      <>
                        {shown('food') > 0 && <Food amount={shown('food')} />}
                        {shown('arms') > 0 && <Arms amount={shown('arms')} />}
                      </>
                    ),
                    gold: <Gold amount={Math.abs(goldDelta)} />,
                  })}
            </span>
          </DecoratedButton>
        ) : mode === 'exchange' && exActive ? (
          <DecoratedButton onClick={doExchange}>
            <span className="trade-button-line">
              {exTotalF2A > 0
                ? tJsx('harvest.tradeGiveFor', {
                    give: <Food amount={-foodDelta} />,
                    get: <Arms amount={armsDelta} />,
                  })
                : tJsx('harvest.tradeGiveFor', {
                    give: <Arms amount={-armsDelta} />,
                    get: <Food amount={foodDelta} />,
                  })}
            </span>
          </DecoratedButton>
        ) : (
          whenIdle
        )}
      </div>
    </>
  );
};

export default ResourceTradeBlock;
