// 回归测试：人类玩家掉线/刷新后，电脑托管前应留出重连宽限，不能瞬间顶替出手。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLobby, joinLobby, fillWithAI, startGame, viewFor } from '../js/engine.js';
import { GameHost, OFFLINE_GRACE_MS } from '../js/host.js';

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function cardLobbyWithGuestFirst() {
  for (let seed = 1; seed < 5000; seed++) {
    const rng = seeded(seed);
    const state = createLobby({ mode: 'cards', maxPlayers: 3, host: { id: 'h1', name: '房主', charId: 'morris' } });
    assert.equal(joinLobby(state, { id: 'g1', name: '客人', charId: 'vera' }).ok, true);
    assert.equal(fillWithAI(state).ok, true);
    assert.equal(startGame(state, rng).ok, true);
    if (state.turnSeat === 'g1') return { state, seed };
  }
  throw new Error('找不到客人先手的种子');
}

test('掉线宽限：客人刷新时轮到自己，宽限内重连不会被电脑代打', () => {
  const { state, seed } = cardLobbyWithGuestFirst();
  let now = 100000;
  const host = new GameHost({ state, rng: seeded(seed + 1), now: () => now });
  const handBefore = viewFor(state, 'g1').cards.myHand.length;

  // 客人刷新：页面卸载 → 标记掉线
  host.setOnline('g1', false, true);
  now += 3000; // 宽限内（< OFFLINE_GRACE_MS）
  assert.equal(host.tick(now), false, '宽限内不应托管出手');
  assert.equal(state.turnSeat, 'g1');
  assert.equal(viewFor(state, 'g1').cards.myHand.length, handBefore);

  // 客人在宽限期结束前重连
  now += 300;
  host.setOnline('g1', true, true);
  now += 6000; // 远超普通 AI 延迟，但客人已在线，不应有任何托管动作
  assert.equal(host.tick(now), false);
  assert.equal(state.turnSeat, 'g1');
  assert.equal(viewFor(state, 'g1').cards.myHand.length, handBefore);
});

test('掉线宽限：超过宽限仍没回来，电脑才接管出牌', () => {
  const { state, seed } = cardLobbyWithGuestFirst();
  let now = 100000;
  const host = new GameHost({ state, rng: seeded(seed + 1), now: () => now });
  const handBefore = viewFor(state, 'g1').cards.myHand.length;
  host.setOnline('g1', false, true);

  now += OFFLINE_GRACE_MS + 100;
  assert.equal(host.tick(now), false, '刚刚超过宽限、还没到 AI 延迟时不应出手');
  now += 2000; // 超过 AI 延迟（≤1350ms）
  assert.equal(host.tick(now), true, '超过宽限后电脑应接管');
  assert.notEqual(state.turnSeat, 'g1');
  const handAfter = viewFor(state, 'g1').cards.myHand.length;
  assert.ok(handAfter < handBefore, `托管出牌后客人手牌应减少（5 → ${handAfter}）`);
});
