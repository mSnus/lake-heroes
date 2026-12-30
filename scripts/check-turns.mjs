import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
const load = (name) => server.ssrLoadModule('/src/' + name);
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, v),
  removeItem: (k) => storage.delete(k),
};
globalThis.window = Object.assign(new EventTarget(), {
  scrollTo() {},
  matchMedia: () => ({ matches: false }),
});
globalThis.document = Object.assign(new EventTarget(), {
  body: { classList: { add() {}, remove() {} } },
});
let requests = 0;
globalThis.fetch = async () => {
  requests++;
  throw new Error('Unexpected HTTP request');
};
const log = console.log;
console.log = console.info = console.debug = () => {};
try {
  const { GameState } = await load('game/GameState.ts');
  const { Player } = await load('game/Player.ts');
  const { buildBoardFromTemplates } = await load('game/TileSet.ts');
  const { default: tiles } = await load('settings/tiles.json');
  const { gameStart } = await load('actions/gameStart.ts');
  const { runHeadlessGame } = await load('game/economy/headlessDriver.ts');
  const { startOnlineSession, clearOnlineSession, getOnline } = await load('online/onlineStore.ts');
  const { rehydrateGameState } = await load('game/rehydrate.ts');
  const { transition, canEnd } = await load('game/turn.ts');
  const { beginTurn } = await load('actions/beginTurn.ts');
  const { endTurn } = await load('actions/endTurn.ts');
  const { resumeTurn } = await load('actions/resumeTurn.ts');
  const { rollAndMove } = await load('actions/rollAndMove.ts');
  const { setHeadlessRun } = await load('utils/headlessStore.ts');
  const { nextBotDecision } = await load('ai/botTurn.ts');
  let seed = 1347;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const update = () => {};
  const create = (n = 2, bot = true) => {
    const ps = Array.from(
      { length: n },
      (_, j) =>
        new Player({
          id: j + 1,
          name: 'Bot' + j,
          position: 0,
          color: 'blue',
          image: 'blue',
          gold: 0,
          units: 0,
          isComputer: bot,
          character: ['warrior', 'wizard', 'explorer'][j % 3],
        })
    );
    const x = buildBoardFromTemplates(tiles, n);
    const board = Object.assign(new GameState(x.tiles, ps), x, {
      playerOrder: ps.map((_, i) => i),
    });
    gameStart(board, update);
    return board;
  };
  const json = (b) => JSON.parse(JSON.stringify(b));
  const restore = (b) => rehydrateGameState(json(b));
  const b = create(2, false);
  assert.throws(() => transition({ kind: 'roll' }, { kind: 'handoff', fromHarvest: false }));
  assert.equal(canEnd(b.turn), false);
  endTurn(b, update);
  assert.equal(b.activePlayerIndex, 0);
  b.turn = { kind: 'ready' };
  b.players[1].turnsToSkip = 2;
  endTurn(b, update);
  assert.equal(b.turn.kind, 'skip');
  assert.equal(b.activePlayer.turnsToSkip, 1);
  beginTurn(b, update);
  assert.equal(b.activePlayer.turnsToSkip, 1);
  assert.equal(restore(b).turn.kind, 'skip');
  log('Turn guards and prison passed');
  const { buildEnvelope } = await load('online/envelope.ts');
  const { openMarket, completeAction, markReady } = await load('game/turn.ts');
  const { createTutorial } = await load('game/tutorial.ts');
  const { showTileEncounterScreen } = await load('actions/afterMoveLogic.ts');
  const { clearScreen } = await load('utils/screenStore.ts');
  const fixture = () => {
    const { board } = createTutorial('Hero', 'Bot');
    Object.assign(board.activePlayer, { stars: 0, fame: 1 });
    board.round = 2;
    return board;
  };
  const plan = { path: [0, 1], roll: 2, beforeMove: null, onLanding: null };
  const moving = { kind: 'moving', plan, next: 0 };
  const caravan = {
    kind: 'caravan',
    guards: 5,
    riders: 1,
    prize: { gold: 20, slaves: 1, horses: 0 },
  };
  const offer = { kind: 'intercept', caravan };
  const legacy = json(fixture());
  delete legacy.turnVersion;
  delete legacy.turn;
  assert.equal(rehydrateGameState(legacy).turn.kind, 'roll');
  assert.equal(rehydrateGameState({ ...legacy, gameOver: true }).turn.kind, 'finished');
  const migrated = rehydrateGameState(
    { ...legacy, turnPhase: 'after-move' },
    { type: 'caravan', caravanDefence: 5, caravanDefenceRiders: 1, caravanPrize: caravan.prize }
  );
  assert.deepEqual(migrated.turn, { kind: 'pending', action: offer, then: { kind: 'resolve' } });
  assert.throws(() => rehydrateGameState({ ...legacy, turnVersion: 99 }), /version/);
  for (const turn of [
    { kind: 'unexpected' },
    { ...moving, next: 4 },
    { ...moving, plan: { ...plan, path: [0, 9999] } },
    { kind: 'pending', action: { kind: 'fight' }, then: moving },
  ]) {
    assert.throws(() => rehydrateGameState({ ...legacy, turnVersion: 1, turn }), /checkpoint/);
  }
  const route = fixture();
  route.activePlayer.position = 13;
  route.turn = { kind: 'pending', action: offer, then: moving };
  const envelope = JSON.parse(buildEnvelope(route, { senderSeat: 0, clientId: 'test', log: [] }));
  assert.deepEqual(rehydrateGameState(envelope, { type: 'prison' }).turn, route.turn);
  assert.equal(envelope.gameOver, false);
  assert.equal(canEnd(route.turn), false);
  assert.throws(() => transition(route.turn, { kind: 'ready' }), /Invalid turn transition/);
  assert.equal(nextBotDecision(route, update), null);
  setHeadlessRun(true);
  try {
    let checkpoint;
    const capture = (board) => {
      if (board.turn.kind === 'moving' && board.turn.next === 1) checkpoint = json(board);
    };
    const rolling = restore(route);
    rolling.turn = { kind: 'rolling', plan };
    await rollAndMove(rolling, capture, plan);
    assert.equal(rolling.turn.kind, 'ready');
    assert.equal(rolling.turns, 1);
    assert.equal(rolling.activePlayer.circles, 1);
    assert.ok(checkpoint);
    const mid = rehydrateGameState(checkpoint);
    resumeTurn(mid, update);
    assert.equal(mid.turn.kind, 'ready');
    assert.equal(mid.turns, 1);
    assert.equal(mid.activePlayer.position, 1);
    assert.equal(mid.activePlayer.circles, 1);
    assert.equal(mid.activePlayer.gold, rolling.activePlayer.gold);
    resumeTurn(mid, update);
    assert.equal(mid.turns, 1);
    route.turn = { kind: 'pending', action: { kind: 'recruit', market: 'workers' }, then: moving };
    const workers = restore(route);
    resumeTurn(workers, update);
    assert.equal(workers.activePlayer.position, 1);
    assert.equal(workers.turns, 1);
    assert.equal(workers.turn.kind, 'ready');
    const met = rehydrateGameState(legacy, {
      type: 'caravan',
      caravanDefence: 99,
      caravanPrize: caravan.prize,
    });
    resumeTurn(met, update);
    assert.equal(met.turn.kind, 'roll');
  } finally {
    setHeadlessRun(false);
  }
  log('Legacy migration, online envelope, pending actions and interrupted movement passed');
  const shop = fixture();
  openMarket(shop, update, 'castle');
  const savedShop = restore(shop);
  completeAction(savedShop, update);
  assert.equal(savedShop.turn.kind, 'roll');
  const toll = fixture();
  toll.activePlayer.position = 10;
  toll.activePlayer.gold = 2000;
  toll.activeTile.owner = 2;
  toll.activeTile.garrisonMilitia = 3;
  toll.players[1].ownedTiles = [10];
  toll.turn = { kind: 'resolve' };
  const gold = toll.activePlayer.gold;
  showTileEncounterScreen(toll, update);
  assert.ok(toll.activePlayer.gold < gold);
  assert.equal(toll.turn.action.kind, 'toll');
  const paid = restore(toll);
  resumeTurn(paid, update);
  assert.deepEqual(
    paid.players.map((p) => p.gold),
    toll.players.map((p) => p.gold)
  );
  clearScreen();
  markReady(paid, update);
  const done = restore(paid);
  resumeTurn(done, update);
  assert.equal(done.turn.kind, 'ready');
  assert.deepEqual(
    done.players.map((p) => p.gold),
    toll.players.map((p) => p.gold)
  );
  for (const stage of ['announce', 'trade', 'done']) {
    done.turn = { kind: 'harvest', stage };
    assert.equal(canEnd(restore(done).turn), stage === 'done');
  }
  done.turn = { kind: 'finished' };
  assert.equal(restore(done).gameOver, true);
  assert.equal(transition(done.turn, { kind: 'roll' }).kind, 'finished');
  log('Recruiting, toll settlement, harvest and game over passed');
  const { promptReward } = await load('actions/rewardRoll.ts');
  const { setForcedRoll, closeModal } = await load('utils/diceStore.ts');
  const loot = fixture();
  loot.activePlayer.position = 10;
  loot.turn = { kind: 'ready' };
  setForcedRoll(6);
  promptReward(loot, update, 'loot');
  assert.equal(loot.turn.action.roll, 6);
  const savedLoot = restore(loot);
  closeModal();
  resumeTurn(savedLoot, update);
  assert.equal(savedLoot.turn.kind, 'ready');
  assert.ok(savedLoot.activePlayer.hasLootedThisTurn);
  const afterLoot = json(savedLoot.activePlayer);
  const settledLoot = restore(savedLoot);
  resumeTurn(settledLoot, update);
  assert.deepEqual(json(settledLoot.activePlayer), afterLoot);

  const { dispatchBattleResolution } = await load('game/battleGrid/battleResolution.ts');
  const { buildBattleSetup } = await load('game/battleGrid/battleSetup.ts');
  const claim = fixture();
  claim.activePlayer.position = 10;
  claim.turn = {
    kind: 'pending',
    action: { kind: 'fight', battle: { kind: 'tile' } },
    then: { kind: 'ready' },
  };
  const restoredClaim = restore(claim);
  const props = {
    gameState: restoredClaim,
    updateGameState: update,
    attacker: restoredClaim.activePlayer,
    tile: restoredClaim.activeTile,
  };
  dispatchBattleResolution(
    props,
    buildBattleSetup(props),
    'attacker',
    { militia: 0, riders: 0 },
    { militia: 2, riders: 0 }
  );
  assert.equal(restoredClaim.turn.action.kind, 'garrison');
  const won = restore(restoredClaim);
  resumeTurn(won, update);
  assert.equal(won.activeTile.owner, won.activePlayer.id);
  assert.equal(won.activePlayer.fame, restoredClaim.activePlayer.fame);
  completeAction(won, update);
  assert.equal(won.turn.kind, 'ready');
  clearScreen();
  log('Committed loot die and post-battle garrison passed');

  const { handleKingCastle } = await load('actions/king.tsx');
  const recruit = fixture();
  recruit.activePlayer.position = 0;
  recruit.turns = 1;
  Object.assign(recruit.activePlayer, {
    isComputer: true,
    character: 'warrior',
    gold: 1000,
    arms: 50,
    food: 50,
    units: 1,
  });
  recruit.turn = { kind: 'resolve' };
  const liveBot = restore(recruit),
    simBot = restore(recruit);
  const initialSeed = seed;
  handleKingCastle(liveBot, update);
  seed = initialSeed;
  setHeadlessRun(true);
  try {
    handleKingCastle(simBot, update);
  } finally {
    setHeadlessRun(false);
  }
  assert.deepEqual(json(liveBot.activePlayer), json(simBot.activePlayer));
  assert.equal(liveBot.turn.kind, 'ready');
  assert.equal(simBot.turn.kind, 'ready');
  assert.ok(liveBot.activePlayer.units > 1);
  log('Live and simulated bot recruitment agree');
  let total = 0;
  startOnlineSession({
    code: 'TEST',
    seat: 0,
    seats: [0],
    isHost: false,
    version: 1,
    status: 'active',
  });
  // The host alone runs this bot's handoff, even on a reload.
  const remote = fixture();
  remote.activePlayerIndex = 1;
  remote.activePlayer.turnsToSkip = 2;
  remote.turn = { kind: 'handoff', fromHarvest: false };
  resumeTurn(remote, update);
  assert.equal(remote.turn.kind, 'handoff');
  const { updateOnline } = await load('online/onlineStore.ts');
  updateOnline({ isHost: true });
  resumeTurn(remote, update);
  resumeTurn(remote, update);
  assert.equal(remote.turn.kind, 'skip');
  assert.equal(remote.activePlayer.turnsToSkip, 1);
  updateOnline({ isHost: false });
  log('Host-only bot handoff passed');
  for (let i = 0; i < 6; i++) {
    const board = create(2 + (i % 3));
    const result = await runHeadlessGame(board, update, { maxCircles: 4 });
    total += result.turnsPlayed;
    assert.ok(result.turnsPlayed > 0);
  }
  assert.equal(requests, 0);
  assert.equal(getOnline().version, 1);
  clearOnlineSession();
  log('Simulated moves', total);
} finally {
  await server.close();
}
