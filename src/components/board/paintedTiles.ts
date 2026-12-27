import type { CSSProperties } from 'react';

// Sprite URL is stable across local, translated and restored tile instances.
const locations: Record<string, [string, string, string, string?]> = {
  'assets/sprites/treasure.png': ['rider', 'rider', '100% 0'],
  'assets/sprites/castle.png': ['green', 'objects', '0 0'],
  'assets/sprites/grapes.png': ['green', 'objects', '100% 0'],
  'assets/sprites/tavern.png': ['fields', 'estates', '100% 0'],
  'assets/sprites/gold_mine.png': ['fields', 'estates', '0 100%'],
  'assets/sprites/windmill.png': ['fields', 'estates', '0 0'],
};

// Five columns, row-major. The last cell is spare bridge art.
const village = [
  'water', 'bricks', 'copper_mine', 'silver_mine', 'pigs',
  'cows', 'sheep', 'chickens', 'wheat', 'cabbage',
  'fruit', 'fish', 'fur', 'bows', 'knives',
  'swords', 'lumber', 'pottery', 'charcoal', 'iron_forge',
  'gunpowder', 'archer_tower', 'arquebus_tower', 'cannon_tower',
];
village.forEach((name, i) => {
  locations[`assets/sprites/${name}.png`] = [
    'village', 'village', `${(i % 5) * 25}% ${Math.floor(i / 5) * 25}%`,
  ];
});

// The lower half repeats the two rows of landmarks with winter artwork.
const landmarks = ['prison', 'sphynx', 'portal', 'joker', 'ruins', 'stables'];
landmarks.forEach((name, i) => {
  const x = (i % 3) * 50;
  const row = Math.floor(i / 3);
  locations[`assets/sprites/${name}.png`] = [
    'landmarks', 'landmarks', `${x}% ${row * 100 / 3}%`, `${x}% ${(row + 2) * 100 / 3}%`,
  ];
});

const sheetSizes: Record<string, string> = {
  rider: '200% 100%',
  village: '500% 500%',
  landmarks: '300% 400%',
};

export function paintedTile(src: string, yearTurn: number): CSSProperties | undefined {
  const entry = locations[src];
  if (!entry) return;
  const [warm, cold, position, winterPosition = position] = entry;
  const winter = (yearTurn - 1) % 4 === 0;
  const sheet = winter ? cold : warm;
  return {
    backgroundImage: `url(assets/scenery/${sheet}.webp)`,
    filter: winter && sheet === 'village'
      ? 'saturate(.7) brightness(1.08) drop-shadow(0 -0.5cqi 0.1cqi #fff) drop-shadow(0.65cqi 0.65cqi 0.38cqi #1d203b80)'
      : undefined,
    backgroundSize: sheetSizes[sheet] ?? '200% 200%',
    backgroundPosition: winter ? winterPosition : position,
    // Compensate for the transparent strip below the chest on the rider sheet.
    translate: src === 'assets/sprites/treasure.png' ? '0 3.5%' : undefined,
    borderRadius: 0,
    boxShadow: 'none',
    opacity: 1,
  };
}
