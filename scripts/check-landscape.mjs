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
  const {
    dragonLair,
    BORDER_ROWS,
    slotPosition,
    project,
    CELL_CQI,
    TILE_CQI,
    layerSizeCqi,
    SHEAR,
    PITCH,
    groundMargin,
    drawnRows,
  } = await server.ssrLoadModule('/src/components/board/mapGeometry.ts');
  const { paintedTile } = await server.ssrLoadModule('/src/components/board/paintedTiles.ts');
  assert.match(paintedTile('assets/sprites/castle.png', 1).backgroundImage, /objects/);
  assert.match(paintedTile('assets/sprites/castle.png', 2).backgroundImage, /green/);
  assert.match(paintedTile('assets/sprites/water.png', 2).backgroundImage, /village/);
  assert.equal(paintedTile('assets/sprites/unknown.png', 2), undefined);
  const { default: tiles } = await server.ssrLoadModule('/src/settings/tiles.json');
  // Road cells have no sprite. Every illustrated tile needs a unique frame.
  const illustrated = tiles.filter((t) => t.spriteImage);
  for (const turn of [1, 2, 3, 4]) {
    const frames = new Set();
    for (const tile of illustrated) {
      const style = paintedTile(tile.spriteImage, turn);
      assert.ok(style, tile.id);
      frames.add(style.backgroundImage + style.backgroundPosition);
    }
    assert.equal(frames.size, illustrated.length);
  }
  for (const name of ['prison', 'sphynx', 'portal', 'joker', 'ruins', 'stables']) {
    const sprite = `assets/sprites/${name}.png`;
    const winter = paintedTile(sprite, 1);
    const summer = paintedTile(sprite, 3);
    assert.match(summer.backgroundImage, /landmarks/);
    assert.notEqual(winter.backgroundPosition, summer.backgroundPosition);
    assert.deepEqual(paintedTile(sprite, 5), winter);
  }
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
      const { w, h } = layerSizeCqi(map);
      const groundWidth = (cols + 2 * groundMargin(map)) * CELL_CQI;
      assert.ok(groundWidth >= w + drawnRows(map) * CELL_CQI * Math.abs(SHEAR));
      for (const [i, { x, y }] of map.slots.entries()) {
        const pos = slotPosition(map, i);
        const row = y + 0.5 - map.rows / 2;
        // Apply the ground's CSS transform about its centre independently.
        const gx = w / 2 + (x + 0.5 - cols / 2 + SHEAR * row) * CELL_CQI;
        const gy = h / 2 + row * CELL_CQI * PITCH;
        assert.ok(Math.abs((pos.x * w) / 100 + TILE_CQI / 2 - gx) < 1e-8);
        assert.ok(Math.abs((pos.y * h) / 100 + TILE_CQI / 2 - gy) < 1e-8);
        const centre = project(map, x + 0.5, y + 0.5);
        assert.ok(centre.x > 0 && centre.x < 100 && centre.y > 0 && centre.y < 100);
      }
      for (const p of terrain.scenery) {
        const x = Math.floor(p.x),
          y = Math.floor(p.y);
        if (x >= 0 && x < cols && y >= 0 && y < map.rows) assert.equal(map.cells[y * cols + x], 0);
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
        assert.equal(terrain.course[(b.y + BORDER_ROWS) * 32].x, b.x);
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
