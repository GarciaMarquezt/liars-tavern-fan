// 骗子酒馆 · 纯规则引擎（不依赖 DOM，可在浏览器与 Node 中运行）
// 房主持有一份完整 state；发给玩家的永远是 viewFor(state, viewerId) 裁剪后的视图。

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const START_LIVES = 3;
export const HAND_SIZE = 5;
export const DICE_COUNT = 5;

export const CHARACTER_IDS = ['morris', 'vera', 'otto', 'luna', 'afu', 'joe'];
export const AI_PERSONA = {
  morris: '老莫',
  vera: '红姐',
  otto: '老钟',
  luna: '小夜',
  afu: '阿福',
  joe: '老乔'
};

export const CARD_META = {
  crown: { name: '王冠', glyph: '♛', color: '#e8b34b', ink: '#3b2408' },
  dagger: { name: '匕首', glyph: '🗡', color: '#d95b4a', ink: '#fff3e4' },
  poison: { name: '毒药', glyph: '☠', color: '#6fb36b', ink: '#10230f' },
  joker: { name: '小丑', glyph: '★', color: '#a480e6', ink: '#20112f' }
};
export const TARGET_TYPES = ['crown', 'dagger', 'poison'];
export const DECK_RECIPE = { crown: 12, dagger: 12, poison: 12, joker: 4 };
export const MIN_BID_QTY = 2;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const int = (n) => Number.isInteger(n);

function shuffle(list, rng) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeDeck(rng) {
  const deck = [];
  for (const type of TARGET_TYPES) {
    for (let i = 0; i < DECK_RECIPE[type]; i++) deck.push(type);
  }
  for (let i = 0; i < DECK_RECIPE.joker; i++) deck.push('joker');
  return shuffle(deck, rng);
}

function cleanName(name, fallback = '无名酒客') {
  const s = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 10);
  return s || fallback;
}

function normalizeMaxPlayers(n) {
  const v = Number(n);
  if (!int(v)) return 3;
  return clamp(v, MIN_PLAYERS, MAX_PLAYERS);
}

function log(state, text, tone = 'info') {
  state.logSeq = (state.logSeq || 0) + 1;
  state.log.unshift({ id: state.logSeq, text, tone, round: state.round || 0 });
  if (state.log.length > 36) state.log.length = 36;
}

function freshStats() {
  return { plays: {}, challenges: {}, wins: {} };
}

export function addLog(state, text, tone = 'system') {
  log(state, text, tone);
  state.seq++;
}

export function aliveSeats(state) {
  return state.seats.filter((s) => s.alive);
}

export function seatById(state, seatId) {
  return state.seats.find((s) => s.id === seatId) || null;
}

function seatIndex(state, seatId) {
  return state.seats.findIndex((s) => s.id === seatId);
}

function nextAliveIndex(state, fromIndex, step = 1) {
  const n = state.seats.length;
  for (let k = 1; k <= n; k++) {
    const idx = (fromIndex + step * k + n * k) % n;
    if (state.seats[idx].alive) return idx;
  }
  return fromIndex;
}

function advanceTurn(state, fromSeatId) {
  const idx = seatIndex(state, fromSeatId);
  state.turnSeat = state.seats[nextAliveIndex(state, idx)].id;
}

// ---------------------------------------------------------------------------
// 大厅
// ---------------------------------------------------------------------------

export function createLobby({ mode = 'cards', maxPlayers = 3, host }) {
  if (!host || !host.id) throw new Error('缺少房主信息');
  const charId = CHARACTER_IDS.includes(host.charId) ? host.charId : 'morris';
  const state = {
    version: 1,
    seq: 0,
    phase: 'lobby',
    mode: mode === 'dice' ? 'dice' : 'cards',
    maxPlayers: normalizeMaxPlayers(maxPlayers),
    hostId: host.id,
    round: 0,
    seats: [
      {
        id: host.id,
        name: cleanName(host.name, '房主'),
        charId,
        isAI: false,
        online: true,
        lives: START_LIVES,
        alive: true
      }
    ],
    turnSeat: null,
    startSeat: null,
    winnerId: null,
    hands: null,
    cups: null,
    table: [],
    currentClaim: 0,
    lastPlayer: null,
    mustRespond: false,
    target: null,
    bid: null,
    reveal: null,
    roundOver: null,
    stats: freshStats(),
    log: [],
    logSeq: 0,
    nextAI: 0,
    nextStarterId: null
  };
  log(state, '酒馆刚开门，等客人入座。', 'system');
  return state;
}

function lobbyGuard(state) {
  if (state.phase !== 'lobby') return { ok: false, error: '牌局已经开始，不能再改大厅设置' };
  return { ok: true };
}

export function setMaxPlayers(state, n) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  const v = Number(n);
  if (!int(v) || v < MIN_PLAYERS || v > MAX_PLAYERS) return { ok: false, error: '人数只能是 2–5 人' };
  if (v < state.seats.length) return { ok: false, error: `已经入座 ${state.seats.length} 人，不能再少` };
  state.maxPlayers = v;
  state.seq++;
  return { ok: true };
}

export function setMode(state, mode) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  if (mode !== 'cards' && mode !== 'dice') return { ok: false, error: '未知玩法' };
  state.mode = mode;
  state.seq++;
  return { ok: true };
}

export function joinLobby(state, { id, name, charId }) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  if (!id) return { ok: false, error: '缺少玩家标识' };
  if (state.seats.some((s) => s.id === id)) return { ok: false, error: '你已经在房间里了' };
  if (state.seats.length >= state.maxPlayers) return { ok: false, error: '房间已经坐满了' };
  if (!CHARACTER_IDS.includes(charId)) return { ok: false, error: '请选择一个角色' };
  const taken = state.seats.find((s) => s.charId === charId);
  if (taken) return { ok: false, code: 'CHAR_TAKEN', takenName: taken.name, error: '这个角色已经被选走了' };
  const nameClean = cleanName(name, '神秘酒客');
  if (state.seats.some((s) => s.name === nameClean && !s.isAI)) return { ok: false, error: '这个昵称已经有人用了，换一个吧' };
  state.seats.push({
    id,
    name: nameClean,
    charId,
    isAI: false,
    online: true,
    lives: START_LIVES,
    alive: true
  });
  state.seq++;
  log(state, `${nameClean} 推门走进了酒馆。`, 'system');
  return { ok: true };
}

export function addAI(state) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  if (state.seats.length >= state.maxPlayers) return { ok: false, error: '座位已经满了' };
  const usedChars = new Set(state.seats.map((s) => s.charId));
  const charId = CHARACTER_IDS.find((c) => !usedChars.has(c));
  if (!charId) return { ok: false, error: '没有空余角色了' };
  let n = state.nextAI || 0;
  let id = `ai_${n}`;
  while (seatById(state, id)) id = `ai_${++n}`;
  state.nextAI = n + 1;
  state.seats.push({
    id,
    name: AI_PERSONA[charId],
    charId,
    isAI: true,
    online: true,
    lives: START_LIVES,
    alive: true
  });
  state.seq++;
  log(state, `${AI_PERSONA[charId]}（电脑）坐到了空位上。`, 'system');
  return { ok: true, seatId: id };
}

export function fillWithAI(state) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  let added = 0;
  while (state.seats.length < state.maxPlayers) {
    const r = addAI(state);
    if (!r.ok) break;
    added++;
  }
  return { ok: true, added };
}

export function removeSeat(state, seatId) {
  const g = lobbyGuard(state);
  if (!g.ok) return g;
  const seat = seatById(state, seatId);
  if (!seat) return { ok: false, error: '座位上没有人' };
  if (seat.id === state.hostId) return { ok: false, error: '房主不能移除自己' };
  state.seats = state.seats.filter((s) => s.id !== seatId);
  state.seq++;
  log(state, `${seat.name} 离开了座位。`, 'system');
  return { ok: true };
}

function resetTable(state) {
  state.round = 0;
  state.winnerId = null;
  state.nextStarterId = null;
  state.stats = freshStats();
  state.log = [];
  state.logSeq = 0;
  state.reveal = null;
  state.roundOver = null;
  state.turnSeat = null;
  state.startSeat = null;
  state.hands = null;
  state.cups = null;
  state.table = [];
  state.currentClaim = 0;
  state.lastPlayer = null;
  state.mustRespond = false;
  state.target = null;
  state.bid = null;
  for (const s of state.seats) {
    s.lives = START_LIVES;
    s.alive = true;
  }
}

export function startGame(state, rng = Math.random) {
  if (state.phase !== 'lobby') return { ok: false, error: '牌局已经开始了' };
  if (state.seats.length !== state.maxPlayers) {
    return { ok: false, error: `还差 ${state.maxPlayers - state.seats.length} 位客人，先把座位坐满` };
  }
  if (state.seats.length < MIN_PLAYERS) return { ok: false, error: '至少需要 2 位玩家' };
  resetTable(state);
  log(state, `开局！${state.mode === 'cards' ? '暗牌局' : '骰子局'}，每人 ${START_LIVES} 条命。`, 'system');
  state.round = 1;
  beginRound(state, state.seats[Math.floor(rng() * state.seats.length)].id, rng);
  state.seq++;
  return { ok: true };
}

export function rematch(state, rng = Math.random) {
  if (state.phase !== 'gameOver') return { ok: false, error: '当前不能再来一局' };
  resetTable(state);
  log(state, `第二摊开张！还是${state.mode === 'cards' ? '暗牌局' : '骰子局'}，每人 ${START_LIVES} 条命。`, 'system');
  state.round = 1;
  beginRound(state, state.seats[Math.floor(rng() * state.seats.length)].id, rng);
  state.seq++;
  return { ok: true };
}

export function returnToLobby(state) {
  if (state.phase !== 'gameOver') return { ok: false, error: '只有牌局结束后才能回大厅' };
  resetTable(state);
  state.phase = 'lobby';
  log(state, '回到大厅，重新调一下玩法吧。', 'system');
  state.seq++;
  return { ok: true };
}

function beginRound(state, starterId, rng) {
  const alive = aliveSeats(state);
  const starter = alive.find((s) => s.id === starterId) || alive[0];
  state.phase = 'playing';
  state.turnSeat = starter.id;
  state.startSeat = starter.id;
  state.reveal = null;
  state.roundOver = null;
  state.currentClaim = 0;
  state.lastPlayer = null;
  state.mustRespond = false;
  state.table = [];
  state.hands = null;
  state.cups = null;
  state.bid = null;
  state.target = null;

  if (state.mode === 'cards') {
    const deck = makeDeck(rng);
    const target = TARGET_TYPES[Math.floor(rng() * TARGET_TYPES.length)];
    const hands = {};
    let cursor = 0;
    for (const seat of alive) {
      hands[seat.id] = deck.slice(cursor, cursor + HAND_SIZE);
      cursor += HAND_SIZE;
    }
    state.target = target;
    state.hands = hands;
    log(
      state,
      `第 ${state.round} 轮 · 目标牌「${CARD_META[target].name}」 · ${starter.name} 先手`,
      'round'
    );
  } else {
    const cups = {};
    for (const seat of alive) {
      cups[seat.id] = Array.from({ length: DICE_COUNT }, () => 1 + Math.floor(rng() * 6));
    }
    state.cups = cups;
    log(state, `第 ${state.round} 轮 · 骰盅已扣好（1 点为万能）· ${starter.name} 先叫`, 'round');
  }
}

// ---------------------------------------------------------------------------
// 玩家动作
// ---------------------------------------------------------------------------

function guardTurn(state, seatId) {
  if (state.phase !== 'playing') return { ok: false, error: '现在不能行动' };
  const seat = seatById(state, seatId);
  if (!seat) return { ok: false, error: '你没有坐在牌桌上' };
  if (!seat.alive) return { ok: false, error: '你已经出局了，安心看戏吧' };
  if (state.turnSeat !== seatId) return { ok: false, error: '还没轮到你' };
  return { ok: true, seat };
}

export function applyAction(state, seatId, action, rng = Math.random) {
  const g = guardTurn(state, seatId);
  if (!g.ok) return g;
  if (!action || !action.type) return { ok: false, error: '无效操作' };

  let result;
  if (state.mode === 'cards') {
    if (action.type === 'play') result = playCards(state, g.seat, action);
    else if (action.type === 'challenge') result = resolveCards(state, g.seat, false);
    else if (action.type === 'fold') result = resolveCards(state, g.seat, true);
    else result = { ok: false, error: '暗牌局不能这么做' };
  } else {
    if (action.type === 'bid') result = placeBid(state, g.seat, action);
    else if (action.type === 'challenge') result = resolveDice(state, g.seat);
    else result = { ok: false, error: '骰子局只能叫点或质疑' };
  }
  if (result.ok) state.seq++;
  return result;
}

function playCards(state, seat, action) {
  if (state.mustRespond) return { ok: false, error: '上一位已经出完牌，只能质疑或认栽' };
  const hand = state.hands[seat.id];
  const indexes = Array.isArray(action.indexes) ? action.indexes : [];
  if (indexes.length < 1 || indexes.length > 3) return { ok: false, error: '每次请选出 1–3 张牌' };
  if (!indexes.every((i) => int(i) && i >= 0 && i < hand.length)) return { ok: false, error: '手牌选择有误' };
  if (new Set(indexes).size !== indexes.length) return { ok: false, error: '手牌选择有误' };

  const picked = indexes.map((i) => hand[i]);
  const sorted = [...indexes].sort((a, b) => b - a);
  for (const i of sorted) hand.splice(i, 1);

  const prev = state.currentClaim;
  const cumulative = prev + picked.length;
  state.table.push({ seatId: seat.id, cards: picked, count: picked.length, cumulative });
  state.currentClaim = cumulative;
  state.lastPlayer = seat.id;
  state.mustRespond = hand.length === 0;
  state.stats.plays[seat.id] = (state.stats.plays[seat.id] || 0) + 1;

  const targetName = CARD_META[state.target].name;
  log(
    state,
    `${seat.name} 扣下 ${picked.length} 张暗牌，叫场上共有 ${cumulative} 张「${targetName}」${hand.length === 0 ? ' · 手牌出完！' : ''}`,
    'action'
  );
  advanceTurn(state, seat.id);
  return { ok: true };
}

function resolveCards(state, challenger, folded) {
  if (state.table.length === 0 || !state.lastPlayer) {
    return { ok: false, error: folded ? '还没有人出牌' : '还没有人可以质疑，先出牌吧' };
  }
  if (folded && !state.mustRespond) return { ok: false, error: '上一位还没出完牌，不能认栽' };

  const target = state.target;
  const meta = CARD_META[target];
  let actual = 0;
  const table = state.table.map((entry) => ({
    seatId: entry.seatId,
    count: entry.count,
    cumulative: entry.cumulative,
    cards: entry.cards.map((type) => {
      const good = type === target || type === 'joker';
      if (good) actual++;
      return { type, good };
    })
  }));
  const claim = state.currentClaim;
  const truthful = actual >= claim;
  const claimant = seatById(state, state.lastPlayer);
  const loserId = folded ? challenger.id : truthful ? challenger.id : claimant.id;

  if (!folded) state.stats.challenges[challenger.id] = (state.stats.challenges[challenger.id] || 0) + 1;

  const detail = `全场 ${state.table.reduce((n, e) => n + e.count, 0)} 张暗牌里，实际有 ${actual} 张「${meta.name} / 小丑」（小丑算万能），${claimant.name} 叫了 ${claim} 张。`;
  let title;
  if (folded) title = '没敢质疑，认栽罚酒';
  else if (truthful) title = `${challenger.name}质疑失败！`;
  else title = `${claimant.name}的牛皮吹破了！`;

  const reveal = {
    mode: 'cards',
    target,
    table,
    actual,
    claim,
    truthful,
    folded,
    challengerId: challenger.id,
    claimantId: claimant.id,
    loserId,
    title,
    detail
  };
  completeRound(state, loserId, reveal);
  return { ok: true };
}

function placeBid(state, seat, action) {
  const totalDice = aliveSeats(state).length * DICE_COUNT;
  const qty = Number(action.qty);
  const face = Number(action.face);
  if (!int(qty) || qty < MIN_BID_QTY || qty > totalDice) {
    return { ok: false, error: `叫点数量要在 ${MIN_BID_QTY}–${totalDice} 之间` };
  }
  if (!int(face) || face < 2 || face > 6) return { ok: false, error: '只能从 2–6 点里叫，1 点是万能点' };

  const prev = state.bid;
  if (prev) {
    const higher = qty > prev.qty || (qty === prev.qty && face > prev.face);
    if (!higher) {
      return {
        ok: false,
        error: prev.face === 6 && qty === prev.qty
          ? '同数量必须叫更大的点数，这里只能加数量'
          : '叫点必须比上一位更高：加数量，或同数量叫更大点数'
      };
    }
  }
  state.bid = { seatId: seat.id, qty, face };
  log(state, `${seat.name} 叫了 ${qty} 个 ${face} 点。`, 'action');
  advanceTurn(state, seat.id);
  return { ok: true };
}

function resolveDice(state, challenger) {
  if (!state.bid) return { ok: false, error: '还没有人叫点，先叫点吧' };
  const bid = state.bid;
  const bidder = seatById(state, bid.seatId);
  let actual = 0;
  const cups = {};
  for (const seat of aliveSeats(state)) {
    cups[seat.id] = [...state.cups[seat.id]];
    actual += cups[seat.id].filter((v) => v === bid.face || v === 1).length;
  }
  const truthful = actual >= bid.qty;
  const loserId = truthful ? challenger.id : bidder.id;
  const detail = `全场共有 ${actual} 个 ${bid.face} 点（1 点算万能），${bidder.name} 叫了 ${bid.qty} 个。`;
  const reveal = {
    mode: 'dice',
    cups,
    actual,
    bid: { ...bid },
    truthful,
    challengerId: challenger.id,
    bidderId: bid.seatId,
    loserId,
    title: truthful ? `${challenger.name}质疑失败！` : `${bidder.name}吹牛被抓！`,
    detail
  };
  state.stats.challenges[challenger.id] = (state.stats.challenges[challenger.id] || 0) + 1;
  completeRound(state, loserId, reveal);
  return { ok: true };
}

function completeRound(state, loserId, reveal) {
  const loser = seatById(state, loserId);
  if (!loser) return;
  loser.lives = Math.max(0, loser.lives - 1);
  if (loser.lives === 0) loser.alive = false;

  const idx = seatIndex(state, loser.id);
  const remaining = aliveSeats(state);
  const next = remaining.length > 1
    ? state.seats[nextAliveIndex(state, idx)].id
    : remaining[0]?.id || null;

  reveal.loserLives = loser.lives;
  reveal.eliminated = !loser.alive;
  reveal.championId = remaining.length === 1 ? remaining[0].id : null;

  state.phase = 'roundOver';
  state.reveal = reveal;
  state.roundOver = {
    loserId,
    eliminated: !loser.alive,
    nextStarterId: next,
    championId: reveal.championId
  };
  state.mustRespond = false;
  if (!reveal.folded) {
    // 质疑正确的一方记一次胜场（用于结算展示）
    const winnerId = reveal.truthful ? reveal.claimantId : reveal.challengerId;
    state.stats.wins[winnerId] = (state.stats.wins[winnerId] || 0) + 1;
  } else {
    state.stats.wins[reveal.claimantId] = (state.stats.wins[reveal.claimantId] || 0) + 1;
  }

  const tone = !reveal.folded && !reveal.truthful ? 'good' : 'bad';
  log(
    state,
    `${reveal.title} ${loser.name} 喝下罚酒，还剩 ${loser.lives} 条命${loser.alive ? '' : '，出局！'}`,
    tone
  );
}

export function advanceRound(state, rng = Math.random) {
  if (state.phase !== 'roundOver') return { ok: false, error: '这一轮还没结束' };
  const remaining = aliveSeats(state);
  if (remaining.length <= 1) {
    state.phase = 'gameOver';
    state.winnerId = remaining[0]?.id || null;
    state.turnSeat = null;
    if (state.winnerId) {
      const w = seatById(state, state.winnerId);
      state.stats.wins[w.id] = state.stats.wins[w.id] || 0;
      log(state, `🏆 ${w.name} 是今晚最后的清醒者！`, 'champion');
    }
    state.seq++;
    return { ok: true, gameOver: true };
  }
  state.round++;
  const starter = state.roundOver?.nextStarterId || remaining[0].id;
  beginRound(state, starter, rng);
  state.seq++;
  return { ok: true, gameOver: false };
}

// ---------------------------------------------------------------------------
// AI：只读取公开信息 + 自己的暗牌 / 骰子，不偷看别人底牌
// ---------------------------------------------------------------------------

function estimateCardTruth(state, seat) {
  // 自己打出的牌是已知的；别人的暗牌按“目标牌或小丑约占 38%”估算（略低于 40%，因为大家会藏好牌）
  let ownGood = 0;
  let ownCards = 0;
  for (const entry of state.table) {
    if (entry.seatId === seat.id) {
      ownCards += entry.cards.length;
      ownGood += entry.cards.filter((c) => c === state.target || c === 'joker').length;
    }
  }
  const unknown = state.currentClaim - ownCards;
  return ownGood + unknown * 0.38;
}

function aiCards(state, seat, rng) {
  const hand = state.hands[seat.id];
  const hasTable = state.table.length > 0;
  const target = state.target;

  if (hasTable) {
    const expected = estimateCardTruth(state, seat);
    const gap = state.currentClaim - expected;
    const claimant = seatById(state, state.lastPlayer);
    const claimantCards = state.hands[claimant.id]?.length ?? 0;
    let challengeChance = 0;
    if (state.mustRespond) {
      // 对方已经出完牌：质疑错了只是罚酒，放过了也是罚酒；只要有一点可疑就搏一把
      challengeChance = gap >= 0.45 ? 0.92 : gap >= -0.15 ? 0.5 : 0.16;
    } else {
      if (gap >= 1.35) challengeChance = 0.86;
      else if (gap >= 0.8) challengeChance = 0.56;
      else if (gap >= 0.35) challengeChance = 0.24;
      else challengeChance = 0.05;
      // 对手只剩一两张牌却把数叫得很高，可疑度上升
      if (claimantCards <= 2 && state.currentClaim > expected + 0.3) challengeChance += 0.16;
      // 自己手里目标牌很少时，更不信别人能凑出这么多
      const goods = hand.filter((c) => c === target || c === 'joker').length;
      if (goods === 0 && state.currentClaim >= 3) challengeChance += 0.12;
    }
    if (rng() < challengeChance) return { type: 'challenge' };
    if (state.mustRespond) return { type: 'fold' };
  } else if (state.mustRespond) {
    // 不可能发生（自己刚出完轮到下家），兜底
    return { type: 'challenge' };
  }

  // 出牌：优先把目标牌 / 小丑当“真牌”打；不够时夹带假牌，尽量快出完
  const goods = [];
  const bads = [];
  hand.forEach((c, i) => (c === target || c === 'joker' ? goods : bads).push(i));
  const n = hand.length;
  let count;
  if (n <= 2) count = n;
  else if (n === 3) count = rng() < 0.58 ? 3 : 2;
  else if (n === 4) count = goods.length >= 2 ? 2 : 1 + (rng() < 0.45 ? 1 : 0);
  else count = goods.length >= 2 ? 2 : 1;

  // 如果手牌已经很少，而且当前叫数不算离谱，就一口气出完逼对方做选择
  if (state.currentClaim > 0 && estimateCardTruth(state, seat) - state.currentClaim > 1.8) {
    count = n; // 前面吹得太离谱，赶紧把牌脱手，别接盘
  }

  const pool = [];
  if (bads.length > 0 && (rng() < 0.2 || goods.length < count)) {
    // 保证优先拿够真牌，数量不足时用假牌补齐
  }
  const goodTake = Math.min(goods.length, count);
  pool.push(...shuffle(goods, rng).slice(0, goodTake));
  if (pool.length < count) pool.push(...shuffle(bads, rng).slice(0, count - pool.length));
  // 偶尔故意把一张真牌换成假牌，避免被会算牌的人摸透
  if (pool.length > 1 && goodTake > 0 && bads.length > goodTake && rng() < 0.18) {
    const removeAt = pool.findIndex((i) => goods.includes(i));
    const unusedBad = bads.find((i) => !pool.includes(i));
    if (removeAt >= 0 && unusedBad !== undefined) pool[removeAt] = unusedBad;
  }
  return { type: 'play', indexes: pool.slice(0, count) };
}

function aiDice(state, seat, rng) {
  const alive = aliveSeats(state);
  const totalDice = alive.length * DICE_COUNT;
  const own = state.cups[seat.id];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of own) counts[v]++;
  const bestFace = (excludeBelow = 2) => {
    let best = 2;
    for (let f = 3; f <= 6; f++) {
      if (f >= excludeBelow && counts[f] > counts[best]) best = f;
    }
    return best;
  };
  const ownMatch = (face) => counts[face] + counts[1];
  const bid = state.bid;

  if (!bid) {
    const face = bestFace(2);
    let qty = 2;
    // 手里这门点够多时，直接叫 3 个施加压力
    if (ownMatch(face) >= 2) qty = 3;
    else if (ownMatch(face) === 0 && counts[1] === 0) {
      // 手里完全没有这门，改叫自己有的点，避免一上来就吹
      let alt = 2;
      for (let f = 2; f <= 6; f++) if (ownMatch(f) > ownMatch(alt)) alt = f;
      return { type: 'bid', qty: 2, face: alt };
    }
    return { type: 'bid', qty: Math.min(totalDice, qty), face };
  }

  const unknown = (alive.length - 1) * DICE_COUNT;
  const expected = ownMatch(bid.face) + unknown * 0.33;
  const gap = bid.qty - expected;
  const biddersLeft = state.cups[bid.seatId]?.length ?? DICE_COUNT;
  let challengeChance = 0;
  if (gap >= 1.5) challengeChance = 0.9;
  else if (gap >= 0.9) challengeChance = 0.62;
  else if (gap >= 0.4) challengeChance = 0.28;
  else challengeChance = 0.06;
  if (bid.qty >= totalDice * 0.62 && gap >= 0.2) challengeChance += 0.18;
  if (biddersLeft <= 2 && gap >= 0.2) challengeChance += 0.1;
  if (rng() < challengeChance) return { type: 'challenge' };

  // 加注：优先叫自己手里多的点数
  let face = bid.face;
  let qty = bid.qty;
  const candidates = [];
  for (let f = 2; f <= 6; f++) {
    const needQty = f > bid.face ? bid.qty : bid.qty + 1;
    if (needQty <= totalDice) candidates.push({ f, needQty, support: ownMatch(f) });
  }
  if (candidates.length === 0) return { type: 'challenge' };
  candidates.sort((a, b) => (b.support - a.support) || (a.needQty - b.needQty) || (a.f - b.f));
  const top = candidates.filter((c) => c.support === candidates[0].support);
  const pick = top[Math.floor(rng() * top.length)];
  face = pick.f;
  qty = pick.needQty;
  // 自己支持很强时再抬一手，但别超过总骰子数
  if (pick.support >= 3 && qty + 1 <= totalDice && rng() < 0.45) qty++;
  return { type: 'bid', qty, face };
}

export function aiAction(state, seatId, rng = Math.random) {
  if (state.phase !== 'playing' || state.turnSeat !== seatId) return null;
  const seat = seatById(state, seatId);
  if (!seat || !seat.alive) return null;
  if (state.mode === 'cards') return aiCards(state, seat, rng);
  return aiDice(state, seat, rng);
}

// ---------------------------------------------------------------------------
// 视图裁剪
// ---------------------------------------------------------------------------

export function viewFor(state, viewerId) {
  const seats = state.seats.map((s) => ({
    id: s.id,
    name: s.name,
    charId: s.charId,
    isAI: s.isAI,
    online: s.online !== false,
    lives: s.lives,
    maxLives: START_LIVES,
    alive: s.alive,
    isHost: s.id === state.hostId,
    isViewer: s.id === viewerId
  }));

  const playing = state.phase === 'playing';
  const view = {
    version: state.version,
    seq: state.seq,
    phase: state.phase,
    mode: state.mode,
    maxPlayers: state.maxPlayers,
    hostId: state.hostId,
    viewerId,
    round: state.round,
    seats,
    turnSeat: state.turnSeat,
    startSeat: state.startSeat,
    winnerId: state.winnerId,
    target: state.target,
    currentClaim: state.currentClaim,
    lastPlayer: state.lastPlayer,
    mustRespond: state.mustRespond,
    bid: state.bid ? { ...state.bid } : null,
    reveal: state.reveal,
    roundOver: state.roundOver,
    stats: state.stats,
    log: state.log.slice(0, 24),
    cards: null,
    dice: null
  };

  if (state.mode === 'cards' && state.hands) {
    const handCounts = {};
    for (const [id, hand] of Object.entries(state.hands)) handCounts[id] = hand.length;
    view.cards = {
      target: state.target,
      handCounts,
      myHand: playing && viewerId && state.hands[viewerId] ? [...state.hands[viewerId]] : null,
      table: state.table.map((t) => ({
        seatId: t.seatId,
        count: t.count,
        cumulative: t.cumulative
      })),
      targetCount: Object.values(DECK_RECIPE).reduce((a, b) => a + b, 0)
    };
  }

  if (state.mode === 'dice' && state.cups) {
    const diceCounts = {};
    for (const [id, dice] of Object.entries(state.cups)) diceCounts[id] = dice.length;
    view.dice = {
      diceCounts,
      myDice: playing && viewerId && state.cups[viewerId] ? [...state.cups[viewerId]] : null
    };
  }

  return view;
}

// 根据当前公开叫点，给出 UI 可用的合法加注范围
export function legalBidRange(state, { qty, face }) {
  const totalDice = aliveSeats(state).length * DICE_COUNT;
  const bid = state.mode === 'dice' ? state.bid : null;
  const result = { totalDice, minQty: MIN_BID_QTY, maxQty: totalDice, minFaceForQty: 2, canRaise: true };
  if (bid) {
    result.minQty = bid.qty;
    result.maxQty = totalDice;
  }
  if (qty !== undefined) {
    result.minFaceForQty = bid && qty === bid.qty ? bid.face + 1 : 2;
    if (result.minFaceForQty > 6) result.minFaceForQty = 7;
  }
  if (bid && bid.qty >= totalDice) {
    result.canRaise = bid.face < 6;
    result.minQty = totalDice;
  }
  return result;
}
