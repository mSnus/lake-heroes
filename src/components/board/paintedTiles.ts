import type { CSSProperties } from 'react';

// Sprite URL is stable across local, translated and restored tile instances.
const locations: Record<string, [string, string, string]> = {
  'assets/sprites/treasure.png': ['rider', 'rider', '100% 0'],
  'assets/sprites/castle.png': ['green', 'objects', '0 0'],
  'assets/sprites/grapes.png': ['green', 'objects', '100% 0'],
  'assets/sprites/tavern.png': ['fields', 'estates', '100% 0'],
  'assets/sprites/gold_mine.png': ['fields', 'estates', '0 100%'],
  'assets/sprites/windmill.png': ['fields', 'estates', '0 0'],
};
export function paintedTile(src: string, yearTurn: number): CSSProperties | undefined {
  const entry = locations[src];
  if (!entry) return;
  const [warm, cold, position] = entry;
  return {
    backgroundImage: `url(assets/scenery/${(yearTurn - 1) % 4 === 0 ? cold : warm}.webp)`,
    backgroundSize: warm === 'rider' ? '200% 100%' : '200% 200%',
    backgroundPosition: position,
    borderRadius: 0,
    boxShadow: 'none',
    opacity: 1,
  };
}
