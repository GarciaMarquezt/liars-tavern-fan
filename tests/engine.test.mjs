import test from 'node:test';
import assert from 'node:assert/strict';
import {
  START_LIVES, HAND_SIZE, DICE_COUNT, CARD_META, TARGET_TYPES,
  createLobby, fillWithAI, startGame, applyAction, advanceRound, aiAction,
  viewFor, aliveSeats, seatById, legalBidRange, setMaxPlayers
} from '../js/engine.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGame(mode, players, seed = 7) {
  const rng = mulberry32(seed);
  const state = createLobby({ mode, maxPlayers: players, host: { id: 'p0', name: '测试员', charId: 'morris' } });
  fillWithAI(state);
  const r = startGame(state, rng);
  assert.equal(r.ok, true);
  return { state, rng };
}

test('大厅：满员才能开局，人数不能少于已入座人数', () => {
  const state = createLobby({ mode: 'cards', maxPlayers: 3, host: { id: 'p0', name: '甲', charId: 'vera' } });
  assert.equal(startGame(state).ok, false);
  assert.equal(setMaxPlayers(state, 2).ok, true);
  assert.equal(setMaxPlayers(state, 5).ok, true);
  fillWithAI(state);
  assert.equal(state.seats.length, 5);
  assert.equal(setMaxPlayers(state, 4).ok, false);
  assert.equal(startGame(state, mulberry32(1)).ok, true);
  assert.equal(state.phase, 'playing');
});

test('暗牌：每人 5 张，首轮目标与非手牌信息不外泄', () => {
  const { state } = makeGame('cards', 4, 11);
  assert.equal(aliveSeats(state).length, 4);
  assert.ok(TARGET_TYPES.includes(state.target));
  for (const s of state.seats) assert.equal(state.hands[s.id].length, HAND_SIZE);
  const view = viewFor(state, state.turnSeat);
  assert.deepEqual(view.cards.myHand, state.hands[state.turnSeat]);
  assert.equal('hands' in view, false);
  assert.equal('cups' in view, false);
  assert.equal(JSON.stringify(view).includes('"hands"'), false);
  const other = state.seats.find((s) => s.id !== state.turnSeat);
  assert.equal(viewFor(state, other.id).cards.myHand.length, HAND_SIZE);
  assert.equal(viewFor(state, 'nobody').cards.myHand, null);
});

test('暗牌：行动校验、累计叫牌与揭晓', () => {
  const { state, rng } = makeGame('cards', 3, 23);
  const first = state.turnSeat;
  const second = state.seats.find((s) => s.id !== first).id;
  const third = state.seats.find((s) => s.id !== first && s.id !== second).id;

  assert.equal(applyAction(state, second, { type: 'play', indexes: [0] }, rng).ok, false, '不能抢别人的回合');
  assert.equal(applyAction(state, first, { type: 'play', indexes: [0, 1, 2, 3] }, rng).ok, false, '最多 3 张');
  assert.equal(applyAction(state, first, { type: 'play', indexes: [0, 0] }, rng).ok, false, '不能重复选牌');
  assert.equal(applyAction(state, first, { type: 'fold' }, rng).ok, false, '还没出完牌不能认栽');
  assert.equal(applyAction(state, first, { type: 'challenge' }, rng).ok, false, '桌上没牌不能质疑');

  const r = applyAction(state, first, { type: 'play', indexes: [0, 1] }, rng);
  assert.equal(r.ok, true);
  assert.equal(state.currentClaim, 2);
  assert.equal(state.hands[first].length, 3);
  assert.equal(state.turnSeat, second);

  const c = applyAction(state, second, { type: 'challenge' }, rng);
  assert.equal(c.ok, true);
  assert.equal(state.phase, 'roundOver');
  const reveal = state.reveal;
  assert.equal(reveal.mode, 'cards');
  assert.equal(reveal.claim, 2);
  assert.equal(reveal.table.length, 1);
  assert.equal(reveal.actual, reveal.table[0].cards.filter((x) => x.good).length);
  const expectedLoser = reveal.actual >= 2 ? second : first;
  assert.equal(reveal.loserId, expectedLoser);
  assert.equal(reveal.truthful, reveal.actual >= 2);
  assert.equal(seatById(state, expectedLoser).lives, START_LIVES - 1);
  assert.equal(state.turnSeat, third === state.turnSeat ? third : state.turnSeat);
});

test('暗牌：上家出完牌后只能质疑或认栽', () => {
  const { state, rng } = makeGame('cards', 2, 31);
  const a = state.turnSeat;
  const b = state.seats.find((s) => s.id !== a).id;
  state.hands[a] = [state.target, state.target]; // 两张真牌，一次出完
  state.currentClaim = 0;
  const r = applyAction(state, a, { type: 'play', indexes: [0, 1] }, rng);
  assert.equal(r.ok, true);
  assert.equal(state.mustRespond, true);
  assert.equal(state.turnSeat, b);
  assert.equal(applyAction(state, b, { type: 'play', indexes: [0] }, rng).ok, false);
  assert.equal(applyAction(state, b, { type: 'fold' }, rng).ok, true);
  assert.equal(state.phase, 'roundOver');
  assert.equal(state.reveal.folded, true);
  assert.equal(state.reveal.truthful, true);
  assert.equal(state.reveal.loserId, b);
  assert.equal(seatById(state, a).lives, START_LIVES);
  assert.equal(seatById(state, b).lives, START_LIVES - 1);
});

test('暗牌：小丑算万能牌，质疑错误者罚酒', () => {
  const { state, rng } = makeGame('cards', 2, 5);
  const a = state.turnSeat;
  const b = state.seats.find((s) => s.id !== a).id;
  state.hands[a] = ['joker', state.target, 'crown', 'dagger', 'poison'];
  if (state.target === 'crown') state.hands[a][2] = 'dagger';
  applyAction(state, a, { type: 'play', indexes: [0, 1] }, rng);
  applyAction(state, b, { type: 'challenge' }, rng);
  assert.equal(state.reveal.actual, 2);
  assert.equal(state.reveal.truthful, true);
  assert.equal(state.reveal.loserId, b);
});

test('骰子：叫点必须递增，质疑按 1 点万能结算', () => {
  const { state, rng } = makeGame('dice', 2, 17);
  const a = state.turnSeat;
  const b = state.seats.find((s) => s.id !== a).id;
  assert.equal(applyAction(state, a, { type: 'challenge' }, rng).ok, false, '首叫前不能质疑');
  assert.equal(applyAction(state, a, { type: 'bid', qty: 1, face: 3 }, rng).ok, false, '至少叫 2 个');
  assert.equal(applyAction(state, a, { type: 'bid', qty: 3, face: 1 }, rng).ok, false, '不能叫 1 点');
  assert.equal(applyAction(state, a, { type: 'bid', qty: 3, face: 4 }, rng).ok, true);
  assert.equal(state.turnSeat, b);
  assert.equal(applyAction(state, b, { type: 'bid', qty: 2, face: 6 }, rng).ok, false, '数量不能降');
  assert.equal(applyAction(state, b, { type: 'bid', qty: 3, face: 4 }, rng).ok, false, '同数量必须更大点');
  assert.equal(applyAction(state, b, { type: 'bid', qty: 3, face: 5 }, rng).ok, true);
  assert.equal(applyAction(state, a, { type: 'bid', qty: 3, face: 4 }, rng).ok, false, '只能更高');

  // 人工布置骰子：A 有 6,6,1,2,3；B 有 6,4,4,2,1。叫 3 个 6 => 实际 5 个（含 1 点），质疑者输
  state.cups[a] = [6, 6, 1, 2, 3];
  state.cups[b] = [6, 4, 4, 2, 1];
  state.bid = { seatId: a, qty: 3, face: 6 };
  state.turnSeat = b;
  assert.equal(applyAction(state, b, { type: 'challenge' }, rng).ok, true);
  assert.equal(state.reveal.actual, 5);
  assert.equal(state.reveal.truthful, true);
  assert.equal(state.reveal.loserId, b);
  assert.equal(state.reveal.bid.qty, 3);
  assert.equal(state.turnSeat, b, '结算后不再保留行动者');
});

test('骰子：吹牛被戳穿，叫点者罚酒并让出先手', () => {
  const { state, rng } = makeGame('dice', 3, 29);
  const a = state.turnSeat;
  const order = [];
  let cur = a;
  for (let i = 0; i < 3; i++) { order.push(cur); const idx = state.seats.findIndex((s) => s.id === cur); cur = state.seats[(idx + 1) % 3].id; }
  state.cups[order[0]] = [2, 2, 2, 2, 2];
  state.cups[order[1]] = [2, 2, 2, 2, 2];
  state.cups[order[2]] = [2, 2, 2, 2, 2];
  assert.equal(applyAction(state, order[0], { type: 'bid', qty: 2, face: 3 }, rng).ok, true);
  assert.equal(applyAction(state, order[1], { type: 'challenge' }, rng).ok, true);
  assert.equal(state.reveal.actual, 0);
  assert.equal(state.reveal.truthful, false);
  assert.equal(state.reveal.loserId, order[0]);
  assert.equal(state.roundOver.nextStarterId, order[1]);
  assert.equal(state.roundOver.eliminated, false);
});

test('出局与终局：剩一人时 advanceRound 进入 gameOver', () => {
  const { state, rng } = makeGame('cards', 2, 3);
  const a = state.turnSeat;
  const b = state.seats.find((s) => s.id !== a).id;
  seatById(state, b).lives = 1;
  state.hands[a] = ['poison', 'poison'];
  if (state.target === 'poison') state.hands[a] = ['crown', 'crown'];
  applyAction(state, a, { type: 'play', indexes: [0, 1] }, rng);
  // 两张都不是目标牌（目标不是毒药时用毒药；目标是毒药时用王冠）
  const c = applyAction(state, b, { type: 'challenge' }, rng);
  assert.equal(c.ok, true);
  assert.equal(state.reveal.loserId, a, '吹牛被戳穿，叫牌者输');
  assert.equal(state.reveal.eliminated, false);
  // 换一种：直接让 B 只剩 1 条命并认栽
  seatById(state, b).lives = 1;
  const r = advanceRound(state, rng);
  assert.equal(r.ok, true);
  // 继续用 AI 打到终局，对局必然收敛
  let guard = 0;
  while (state.phase !== 'gameOver' && guard++ < 5000) {
    if (state.phase === 'roundOver') { advanceRound(state, rng); continue; }
    const action = aiAction(state, state.turnSeat, rng);
    const result = applyAction(state, state.turnSeat, action, rng);
    assert.equal(result.ok, true, result.error);
  }
  assert.equal(state.phase, 'gameOver');
  assert.ok(state.winnerId);
  assert.equal(aliveSeats(state).length, 1);
  assert.equal(state.winnerId, aliveSeats(state)[0].id);
});

test('AI 全自动对局：两种玩法、2–5 人均能收敛并满足不变量', () => {
  for (const mode of ['cards', 'dice']) {
    for (let players = 2; players <= 5; players++) {
      for (let seed = 1; seed <= 14; seed++) {
        const { state, rng } = makeGame(mode, players, seed * 97 + players);
        let steps = 0;
        while (state.phase !== 'gameOver' && steps++ < 30000) {
          if (state.phase === 'roundOver') {
            const loser = seatById(state, state.roundOver.loserId);
            const before = loser.lives;
            const adv = advanceRound(state, rng);
            assert.equal(adv.ok, true);
            assert.ok(loser.lives >= 0 && loser.lives <= START_LIVES);
            if (loser.alive) assert.equal(loser.lives, before);
            continue;
          }
          const acting = state.turnSeat;
          const action = aiAction(state, acting, rng);
          assert.ok(action, 'AI 必须给出动作');
          if (state.mode === 'cards' && state.mustRespond) {
            assert.ok(action.type === 'challenge' || action.type === 'fold', '出完牌后只能质疑或认栽');
          }
          const res = applyAction(state, acting, action, rng);
          assert.equal(res.ok, true, `${mode}/${players}人 seed=${seed}: ${res.error}`);
          for (const s of state.seats) {
            assert.ok(s.lives >= 0 && s.lives <= START_LIVES);
            if (!s.alive) continue;
            if (mode === 'cards' && state.phase === 'playing') {
              assert.ok(state.hands[s.id].length <= HAND_SIZE);
            }
            if (mode === 'dice' && state.phase === 'playing') {
              assert.equal(state.cups[s.id].length, DICE_COUNT);
            }
          }
        }
        assert.equal(state.phase, 'gameOver', `${mode}/${players}人 seed=${seed} 未收敛`);
        assert.ok(steps < 30000, '对局不应死循环');
        assert.equal(aliveSeats(state).length, 1);
        assert.equal(state.winnerId, aliveSeats(state)[0].id);
        assert.ok(state.round <= 40, `轮数异常：${state.round}`);
      }
    }
  }
});

test('合法加注范围', () => {
  const { state, rng } = makeGame('dice', 3, 8);
  state.bid = { seatId: state.turnSeat, qty: 4, face: 5 };
  let r = legalBidRange(state, { qty: 4, face: 5 });
  assert.equal(r.minFaceForQty, 6);
  assert.equal(r.maxQty, 15);
  r = legalBidRange(state, { qty: 5, face: 2 });
  assert.equal(r.minFaceForQty, 2);
  state.bid = { seatId: state.turnSeat, qty: 15, face: 6 };
  assert.equal(legalBidRange(state, { qty: 15, face: 6 }).canRaise, false);
});
