import type { CSSProperties } from 'react';

// Both seasonal sheets use the same six columns, in row order. Match by
// sprite URL so translated tiles and saved games use the same artwork.
const rows = [
  ['water', 'bricks', 'pigs', 'sheep', 'chickens', 'wheat'],
  ['cabbage', 'fruit', 'fish', 'fur', 'bows', 'knives'],
  ['swords', 'lumber', 'pottery', 'charcoal', 'iron_forge', 'gunpowder'],
  ['gold_mine', 'silver_mine', 'copper_mine', 'archer_tower', 'arquebus_tower', 'cannon_tower'],
  ['castle', 'grapes', 'treasure', 'prison', 'sphynx', 'portal'],
  ['joker', 'ruins', 'stables', 'tavern', 'windmill', 'cows'],
];

const positions = new Map<string, string>();
rows.forEach((row, y) => {
  row.forEach((name, x) => {
    positions.set(`assets/sprites/${name}.png`, `${x * 20}% ${y * 20}%`);
  });
});

export function paintedTile(src: string, yearTurn: number): CSSProperties | undefined {
  const backgroundPosition = positions.get(src);
  if (!backgroundPosition) return;
  const season = (yearTurn - 1) % 4 === 0 ? 'winter' : 'summer';
  return {
    backgroundImage: `url(assets/scenery/tiles-${season}.webp)`,
    backgroundSize: '600% 600%',
    backgroundPosition,
    borderRadius: 0,
    boxShadow: 'none',
    opacity: 1,
  };
}
