import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { generateMap, validateMap, MAP_COLS, TWO_PLAYER_MAP_COLS } = await server.ssrLoadModule(
    '/src/game/mapgen/generateMap.ts'
  );
  const { landscape } = await server.ssrLoadModule('/src/components/board/landscape.ts');
  const { dragonLair } = await server.ssrLoadModule('/src/components/board/mapGeometry.ts');
  const { paintedTile } = await server.ssrLoadModule('/src/components/board/paintedTiles.ts');
  assert.match(paintedTile('assets/sprites/castle.png', 1).backgroundImage, /objects/);
  assert.match(paintedTile('assets/sprites/castle.png', 2).backgroundImage, /green/);
  assert.equal(paintedTile('assets/sprites/water.png', 2), undefined);
  let total = 0,
    diagonal = 0;
  for (const cols of [TWO_PLAYER_MAP_COLS, MAP_COLS]) {
    for (let n = 0; n < 100; n++) {
      const board = generateMap(cols);
      const { map } = board;
      const before = JSON.stringify(board);
      const terrain = landscape(map);
      assert.deepEqual(terrain, landscape(JSON.parse(before).map));
      assert.equal(JSON.stringify(board), before);
      assert.deepEqual(validateMap(board), []);
      const lair = dragonLair(map);
      for (const p of terrain.scenery) {
        const x = Math.floor(p.x),
          y = Math.floor(p.y);
        if (x >= 0 && x < cols) assert.equal(map.cells[y * cols + x], 0);
        assert.ok(x < lair.x || x >= lair.x + lair.w || y < lair.y || y >= lair.y + lair.h);
      }
      assert.ok(terrain.bridges.length);
      const channel = terrain.bridges[0].x;
      assert.ok(channel < lair.x || channel > lair.x + lair.w);
      const expected = [];
      for (let y = 0; y < map.rows; y++)
        for (const dy of [-1, 0, 1]) {
          if (map.cells[y * cols + channel] & (1 << (6 - dy)))
            expected.push({ x: channel, y: y + 0.5 + dy / 2, angle: dy ? -dy * 45 : 0 });
        }
      assert.deepEqual(terrain.bridges, expected);
      for (const b of terrain.bridges) {
        assert.equal(terrain.course[b.y * 32].x, b.x);
        total++;
        if (b.angle) diagonal++;
      }
    }
  }
  console.log(
    '200 generated boards passed.',
    total,
    'bridges including',
    diagonal,
    'diagonal crossings.'
  );
} finally {
  await server.close();
}
