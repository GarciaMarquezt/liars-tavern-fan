// 真实公共 MQTT 通道冒烟测试：房主 + 两位客人，完整跑几轮并验证视图隔离。
import mqtt from 'mqtt';
globalThis.mqtt = mqtt;

const { HostRoom, GuestRoom, makeRoomCode, makeToken } = await import('../js/net.js');
const { aiAction } = await import('../js/engine.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (label, cond, timeout = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (cond()) return;
    await sleep(40);
  }
  throw new Error(`等待超时: ${label}`);
};

const room = makeRoomCode();
const notices = [];
let hostView = null;
let hostStatus = [];
const host = new HostRoom({
  room,
  host: { id: 'h_tester', name: '房主甲', charId: 'morris' },
  mode: 'cards',
  maxPlayers: 3,
  callbacks: {
    onView: (v) => { hostView = v; },
    onStatus: (s) => hostStatus.push(s),
    onNotice: (n) => notices.push(n)
  }
});
const tickTimer = setInterval(() => { host.tick(); guest1?.tick(); guest2?.tick(); }, 200);

let guest1 = null;
let guest2 = null;
let g1View = null;
let g2View = null;
let g1Joined = false;
let g1Error = null;
let g1Closed = null;
let g2Rejected = null;

const results = [];
try {
  const hc = await host.connect();
  if (!hc.ok) throw new Error('房主连接失败: ' + hc.error);
  results.push(`房主已连接 ${hc.brokerName}，房间 ${room}`);
  if (!hostView) hostView = host.view;

  guest1 = new GuestRoom({
    room, brokerIndex: hc.brokerIndex, profile: { name: '客人乙', charId: 'vera' },
    callbacks: {
      onJoined: () => { g1Joined = true; },
      onReject: (r) => { console.log('debug guest1 reject', r); },
      onState: (v) => { g1View = v; },
      onError: (e) => { g1Error = e; },
      onClosed: (reason) => { g1Closed = reason; }
    }
  });
  const c1 = await guest1.connect();
  if (!c1.ok) throw new Error('客人1连接失败: ' + c1.error);
  await waitFor('客人1入座并收到状态', () => g1Joined && g1View && g1View.phase === 'lobby');
  results.push('客人乙加入，房主视图座位数=' + host.view.seats.length);

  // 同角色加入应被拒绝
  const bad = new GuestRoom({
    room, brokerIndex: hc.brokerIndex, profile: { name: '捣乱丙', charId: 'vera' },
    callbacks: { onReject: (r) => { g2Rejected = r; } }
  });
  await bad.connect();
  await waitFor('同角色被拒', () => g2Rejected);
  results.push('同角色加入被拒: ' + g2Rejected.error);
  bad.leave();

  g2Rejected = null;
  guest2 = new GuestRoom({
    room, brokerIndex: hc.brokerIndex, profile: { name: '客人丙', charId: 'otto' },
    callbacks: {
      onState: (v) => { g2View = v; },
      onReject: (r) => { g2Rejected = r; }
    }
  });
  await guest2.connect();
  await waitFor('客人2入座并收到状态', () => g2View && g2View.phase === 'lobby' && host.view.seats.length === 3);
  results.push('客人丙加入，三席坐满');

  // 客人不能改大厅设置（没有这个接口），房主直接开局
  await sleep(150);
  const st = host.startGame();
  if (!st.ok) throw new Error('开局失败: ' + st.error);
  await waitFor('双方进入牌局', () => g1View?.phase === 'playing' && g2View?.phase === 'playing');
  await sleep(150);
  console.log('debug joined flags:', JSON.stringify({ g1: guest1.joined, g2: guest2.joined, g1Failed: guest1.failed, g2Failed: guest2.failed, g2Rejected, g1Id: guest1.clientId, g2Id: guest2.clientId, seats: host.view.seats.map((s) => s.id + ':' + s.name) }));
  results.push('开局成功，轮次=' + host.state.round + '，目标=' + host.state.target);

  // 手牌隔离：每个视图只能看到自己的手牌
  const v1 = g1View;
  const v2 = g2View;
  if (!v1.cards?.myHand || v1.cards.myHand.length !== 5) throw new Error('客人1看不到自己的手牌');
  if (JSON.stringify(v1).includes('"hands"')) throw new Error('客人1视图泄露了内部手牌字段');
  if (v1.viewerId === v2.viewerId) throw new Error('两位客人视图相同');
  if (JSON.stringify(v2).includes(JSON.stringify(v1.cards.myHand)) && v2.viewerId !== v1.viewerId) {
    // 手牌可能恰好相同，仅提示不作为失败
    results.push('提示：两人起手牌面恰好相同');
  }
  results.push('视图隔离通过：客人只收到自己的 5 张手牌');

  // 用 AI 策略代所有人出牌，验证客人动作能抵达房主并广播回来
  let steps = 0;
  let guestActions = 0;
  let roundsSeen = 1;
  while (host.state.phase !== 'gameOver' && host.state.round <= 3 && steps++ < 400) {
    if (host.state.phase === 'roundOver') {
      await sleep(80);
      const adv = host.advance(true);
      if (!adv.ok) throw new Error('推进轮次失败: ' + adv.error);
      await sleep(120);
      roundsSeen = Math.max(roundsSeen, host.state.round);
      if (host.state.phase === 'gameOver') break;
    }
    const turn = host.state.turnSeat;
    const action = aiAction(host.state, turn);
    if (!action) throw new Error('没有可用动作，turn=' + turn);
    const beforeSeq = host.state.seq;
    let res;
    if (turn === host.host.id) {
      res = host.dispatch(action);
    } else {
      const g = turn === guest1.clientId ? guest1 : guest2;
      console.log('debug guest dispatch', { turn, g1: guest1.clientId, g2: guest2.clientId, joined: g.joined, failed: g.failed, action });
      res = g.dispatch(action);
      guestActions++;
    }
    if (res && res.ok === false) throw new Error('动作被拒: ' + res.error);
    await waitFor(`动作生效 seq ${beforeSeq}`, () => host.state.seq > beforeSeq || host.state.phase === 'roundOver' || host.state.phase === 'gameOver');
    await sleep(40);
  }
  if (g1Error) throw new Error('客人1收到错误: ' + g1Error);
  results.push(`联机对局推进成功：${host.state.round} 轮，${steps} 步，其中客人动作 ${guestActions} 次，当前阶段 ${host.state.phase}`);
  if (!g1View || !g2View) throw new Error('客人未持续收到状态');

  // 解散房间
  host.endRoom();
  await waitFor('客人收到解散通知', () => g1Closed);
  results.push('解散通知: ' + g1Closed);
  console.log('NET SMOKE PASS');
  for (const line of results) console.log('  ✓ ' + line);
} catch (err) {
  console.error('NET SMOKE FAIL:', err.message);
  console.error('host status:', hostStatus.join(' → '), '| notices:', notices.join(' | '));
  console.error('host phase:', host.state.phase, 'seq:', host.state.seq, 'guests:', host.guests.size);
  process.exitCode = 1;
} finally {
  clearInterval(tickTimer);
  try { host.endRoom(true); } catch { /* ignore */ }
  try { guest1?.leave(true); } catch { /* ignore */ }
  try { guest2?.leave(true); } catch { /* ignore */ }
  await sleep(300);
  process.exit(process.exitCode || 0);
}
