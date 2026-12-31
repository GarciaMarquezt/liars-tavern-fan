// 权威牌局控制器：本地模式与联机房主共用同一套节奏/AI/视图逻辑。
import {
  joinLobby, createLobby, fillWithAI, addAI, removeSeat, setMode, setMaxPlayers, startGame,
  rematch, returnToLobby, applyAction, advanceRound, aiAction, viewFor, seatById, addLog
} from './engine.js';

export const REVEAL_AUTO_MS = 8200;
export const REVEAL_SKIP_MS = 1600;
const BOT_DELAY_MIN = 850;
// 人类玩家掉线后，轮到他时先等这么久再让电脑接管行动（避免刷新页面/短暂断线就被顶替出手）
export const OFFLINE_GRACE_MS = 4000;

export class GameHost {
  constructor({ state, rng = Math.random, onChange = () => {}, now = () => Date.now() }) {
    this.state = state;
    this.rng = rng;
    this.onChange = onChange;
    this.now = now;
    this.botDueAt = 0;
    this.botKey = '';
    this.advanceDueAt = 0;
    this.revealAt = 0;
    this.advanceKey = '';
    this.offlineSince = new Map();
    this._schedule();
  }

  _schedule() {
    const s = this.state;
    const now = this.now();
    // 记录人类玩家掉线的起点：轮到他时据此计算还剩多少重连宽限
    for (const seat of s.seats) {
      if (!seat.isAI && seat.online === false) {
        if (!this.offlineSince.has(seat.id)) this.offlineSince.set(seat.id, now);
      } else {
        this.offlineSince.delete(seat.id);
      }
    }
    if (s.phase === 'playing') {
      const seat = seatById(s, s.turnSeat);
      const isBot = seat && (seat.isAI || seat.online === false);
      const key = `${s.round}|${s.seq}|${s.turnSeat}`;
      if (isBot) {
        if (this.botKey !== key) {
          this.botKey = key;
          let delay = BOT_DELAY_MIN + Math.floor(this.rng() * 500);
          if (seat && !seat.isAI && seat.online === false) {
            const since = this.offlineSince.get(seat.id) ?? now;
            delay += Math.max(0, OFFLINE_GRACE_MS - (now - since));
          }
          this.botDueAt = now + delay;
        }
      } else {
        this.botKey = '';
        this.botDueAt = 0;
      }
      this.advanceDueAt = 0;
      this.advanceKey = '';
    } else if (s.phase === 'roundOver') {
      const key = `${s.round}|${s.roundOver?.loserId}`;
      if (this.advanceKey !== key) {
        this.advanceKey = key;
        this.revealAt = now;
        this.advanceDueAt = now + REVEAL_AUTO_MS;
      }
      this.botKey = '';
      this.botDueAt = 0;
    } else {
      this.botKey = '';
      this.botDueAt = 0;
      this.advanceKey = '';
      this.advanceDueAt = 0;
    }
  }

  _changed() {
    this._schedule();
    this.onChange(this.state);
  }

  view(viewerId) {
    return viewFor(this.state, viewerId);
  }

  tick(now = this.now()) {
    const s = this.state;
    if (s.phase === 'playing' && this.botDueAt && now >= this.botDueAt) {
      this.botDueAt = 0;
      const seatId = s.turnSeat;
      const seat = seatById(s, seatId);
      if (!seat || !(seat.isAI || seat.online === false)) return false;
      // 防止连点/网络抖动导致同一回合重复行动
      if (s.phase !== 'playing') return false;
      const action = aiAction(s, seatId, this.rng);
      if (!action) return false;
      const res = applyAction(s, seatId, action, this.rng);
      if (res.ok) {
        this._changed();
      } else {
        // 理论上不会发生；若 AI 动作被拒，直接推进回合避免卡死
        addLog(s, `电脑犹豫了一下（${res.error}），跳过本次行动。`, 'system');
        this._changed();
      }
      return true;
    }
    if (s.phase === 'roundOver' && this.advanceDueAt && now >= this.advanceDueAt) {
      this.advanceDueAt = 0;
      const res = advanceRound(s, this.rng);
      if (res.ok) {
        this._changed();
        return true;
      }
    }
    return false;
  }

  // ---- 房主 / 本地操作 ----
  _hostOp(fn) {
    const res = fn();
    if (res && res.ok) this._changed();
    return res || { ok: true };
  }

  setMode(mode) { return this._hostOp(() => setMode(this.state, mode)); }
  setMaxPlayers(n) { return this._hostOp(() => setMaxPlayers(this.state, n)); }
  addAI() { return this._hostOp(() => addAI(this.state)); }
  fillAI() { return this._hostOp(() => fillWithAI(this.state)); }
  kick(seatId) { return this._hostOp(() => removeSeat(this.state, seatId)); }
  startGame() { return this._hostOp(() => startGame(this.state, this.rng)); }
  rematch() { return this._hostOp(() => rematch(this.state, this.rng)); }
  returnToLobby() { return this._hostOp(() => returnToLobby(this.state)); }

  dispatch(seatId, action) {
    const res = applyAction(this.state, seatId, action, this.rng);
    if (res.ok) this._changed();
    return res;
  }

  advance(force = false) {
    if (this.state.phase !== 'roundOver') return { ok: false, error: '这一轮还没结束' };
    if (!force && this.now() - this.revealAt < REVEAL_SKIP_MS) return { ok: false, error: '先看一眼亮牌结果' };
    const res = advanceRound(this.state, this.rng);
    if (res.ok) this._changed();
    return res;
  }

  // ---- 联机席位管理 ----
  joinGuest({ id, name, charId }) {
    const res = joinLobby(this.state, { id, name, charId });
    if (res.ok) this._changed();
    return res;
  }

  setOnline(seatId, online, announce = true) {
    const seat = seatById(this.state, seatId);
    if (!seat || seat.isAI) return { ok: false, error: '没有这个玩家' };
    if (seat.online === online) return { ok: true };
    seat.online = online;
    this.state.seq++;
    if (announce) {
      if (online) addLog(this.state, `${seat.name} 重新连上了牌桌。`, 'system');
      else if (this.state.phase === 'playing') addLog(this.state, `${seat.name} 掉线了，由电脑临时托管。`, 'system');
      else addLog(this.state, `${seat.name} 掉线了。`, 'system');
    }
    this._changed();
    return { ok: true };
  }

  note(text, tone = 'system') {
    addLog(this.state, text, tone);
    this._changed();
  }
}

// 本地单人模式：同一套 GameHost，只是没有网络广播。
export class LocalRoom {
  constructor({ host, mode = 'cards', maxPlayers = 3, callbacks = {}, rng = Math.random, now = () => Date.now() }) {
    this.host = { id: host.id, name: host.name, charId: host.charId };
    this.callbacks = callbacks;
    this.room = null;
    this.brokerIndex = 0;
    const state = createLobby({ mode, maxPlayers, host: this.host });
    const filled = fillWithAI(state);
    if (!filled.ok) throw new Error(filled.error || '无法补齐电脑玩家');
    this.game = new GameHost({
      state,
      rng,
      now,
      onChange: () => this.callbacks.onView?.(this.view)
    });
  }

  get view() { return this.game.view(this.host.id); }
  get state() { return this.game.state; }

  dispatch(action) { return this.game.dispatch(this.host.id, action); }
  startGame() { return this.game.startGame(); }
  advance(force = false) { return this.game.advance(force); }
  rematch() { return this.game.rematch(); }
  tick(now = Date.now()) { return this.game.tick(now); }
  endRoom() { /* 本地没有远端需要清理 */ }
}
