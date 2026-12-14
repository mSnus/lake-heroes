import React, { useMemo, useRef } from 'react';
import { GameState } from '../../game/GameState';
import { Player } from '../../game/Player';
import { Tile } from '../../game/Tile';
import TileCard from '../board/TileCard';
import groups from '../../settings/groups.json';
import { syndicateMultiplier } from '../../game/syndicate';
import { useT } from '../../i18n';
import { MAX_OWNED_TILES } from '../../game/constants';
import '../../styles/OwnedTiles.css';

const groupOrder = (group: string): number => {
  const i = (groups as { name: string }[]).findIndex((g) => g.name === group);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};

const groupColor = (group: string): string =>
  (groups as { name: string; color: string }[]).find((g) => g.name === group)?.color ?? '#888';

const basePrice = (tile: Tile): number => tile.prices?.[1] ?? 0;

/** Same test as TileCard's own upgrade bell: not yielded, below level 3, and affordable now. */
const isUpgradable = (tile: Tile, gold: number): boolean => {
  const price = tile.prices?.[tile.level + 1];
  return !tile.isYielded && tile.level < 3 && !!price && gold >= price;
};

interface Props {
  gameState: GameState;
  updateGameState: (gameState: GameState) => void;
  /** Forwarded to TileCard — set while this list is shown inside a forced
   * pay-or-fight/sell-to-pay screen, so a tile click can't navigate away
   * from it (see TileCard's disableUpgradesScreen prop). */
  disableUpgradesScreen?: boolean;
  /** Forwarded to TileCard — render each card expanded from the start. */
  defaultExpanded?: boolean;
}

export const OwnedTiles: React.FC<Props> = ({ gameState, updateGameState, disableUpgradesScreen = false, defaultExpanded = false }) => {
  const t = useT();
  const cardRefs = useRef(new Map<number, HTMLDivElement>());
  if (!gameState) return <div></div>;

  // A square in the summary scrolls its tile's card into view.
  const scrollToCard = (idx: number) =>
    cardRefs.current.get(idx)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

  const activePlayer = gameState.activePlayer as Player;

  // Map owned tiles (keeping indices), sort by group then price, then bucket
  // into consecutive groups. A group the player owns in full is a syndicate.
  const grouped = useMemo(() => {
    const res: { tile: Tile; idx: number }[] = [];
    gameState.tiles.forEach((t: any, idx: number) => {
      if (t && t.owner === activePlayer.id) res.push({ tile: t as Tile, idx });
    });
    res.sort((a, b) => {
      const groupDiff = groupOrder(a.tile.group) - groupOrder(b.tile.group);
      if (groupDiff !== 0) return groupDiff;
      return basePrice(a.tile) - basePrice(b.tile);
    });

    const buckets: { group: string; syndicate: boolean; items: { tile: Tile; idx: number }[] }[] =
      [];
    for (const entry of res) {
      const group = entry.tile.group;
      let bucket = buckets[buckets.length - 1];
      if (!bucket || bucket.group !== group) {
        bucket = {
          group,
          syndicate: syndicateMultiplier(gameState, activePlayer, group) > 1,
          items: [],
        };
        buckets.push(bucket);
      }

      bucket.items.push(entry);
    }

    return buckets;
  }, [gameState, activePlayer.name]);

  const isEmpty = grouped.length === 0;
  const totalOwned = grouped.reduce((sum, bucket) => sum + bucket.items.length, 0);

  return (
    <div className="cards-pane-wrapper">
      {/* A quick-glance summary of the portfolio as MAX_OWNED_TILES slots: one dot per owned
          tile, in the same group order as the cards below and in its group's colour, then the
          empty slots still free. */}
      <div className={'owned-tiles-dots' + (totalOwned >= MAX_OWNED_TILES ? ' owned-tiles-dots--full' : '')}>
        {grouped.flatMap((bucket) =>
          bucket.items.map(({ tile, idx }) => {
            const badge = tile.isYielded ? '👑' : isUpgradable(tile, activePlayer.gold ?? 0) ? '🔔' : null;
            return (
              <span
                key={idx}
                className="owned-tiles-dot"
                style={{ backgroundColor: groupColor(bucket.group) }}
                onClick={() => scrollToCard(idx)}
              >
                {tile.name.substring(0, 2)}
                {badge && <span className="owned-tiles-dot-badge">{badge}</span>}
              </span>
            );
          })
        )}
        {Array.from({ length: Math.max(0, MAX_OWNED_TILES - totalOwned) }, (_, i) => (
          <span key={`free-${i}`} className="owned-tiles-dot owned-tiles-dot--free">
            {totalOwned + i + 1}
          </span>
        ))}
      </div>

      <div className="owned-cards">
        {isEmpty && <div className="poor-player">{t('ownedTiles.ownsNothing', { name: activePlayer.name })}</div>}

        {grouped.map((bucket) => (
          <div
            key={bucket.group}
            className={'owned-group' + (bucket.syndicate ? ' owned-group-syndicate' : '')}
          >
            {bucket.items.map(({ tile, idx }) => (
              <div
                key={idx}
                style={{ position: 'relative' }}
                ref={(el) => {
                  if (el) cardRefs.current.set(idx, el);
                  else cardRefs.current.delete(idx);
                }}
              >
                <TileCard
                  tile={tile}
                  mode="owned"
                  gameState={gameState}
                  updateGameState={updateGameState}
                  disableUpgradesScreen={disableUpgradesScreen}
                  defaultExpanded={defaultExpanded}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
