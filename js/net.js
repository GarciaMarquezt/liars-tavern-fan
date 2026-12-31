// 联机层：公共 MQTT over WebSocket 通道 + 房主权威房间。
// 房主只把“裁剪后的视图”点对点发给每位玩家，其他玩家的手牌/骰子不会离开房主设备。
import { GameHost } from './host.js';
import { createLobby, seatById } from './engine.js';

export const BROKERS = [
  { id: 'emqx', name: 'EMQX 公共通道', url: 'wss://broker.emqx.io:8084/mqtt' },
  { id: 'hivemq', name: 'HiveMQ 公共通道', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { id: 'mosquitto', name: 'Mosquitto 公共通道', url: 'wss://test.mosquitto.org:8081/mqtt' }
];

const TOPIC_PREFIX = 'liars-tavern/v1';
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ONLINE_HEARTBEAT_MS = 2400;
export const GUEST_TIMEOUT_MS = 13500;
export const HOST_SILENT_MS = 11000;
export const HOST_LOST_MS = 26000;

function nowMs() { return Date.now(); }

export function normalizeRoomCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

export function isValidRoomCode(code) {
  return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/.test(code);
}

export function makeRoomCode(rng = Math.random) {
  let out = '';
  for (let i = 0; i < 5; i++) out += ROOM_ALPHABET[Math.floor(rng() * ROOM_ALPHABET.length)];
  return out;
}

export function makeClientId(prefix = 'p', rng = Math.random) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i++) s += chars[Math.floor(rng() * chars.length)];
  return `${prefix}_${s}`;
}

export function makeToken(rng = Math.random) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < 28; i++) s += chars[Math.floor(rng() * chars.length)];
  return s;
}

function c2sTopic(room) { return `${TOPIC_PREFIX}/${room}/c2s`; }
function s2cTopic(room, clientId) { return `${TOPIC_PREFIX}/${room}/s2c/${clientId}`; }

function getMqttLib() {
  const lib = globalThis.mqtt;
  if (!lib || typeof lib.connect !== 'function') throw new Error('联机组件尚未加载，请刷新页面重试');
  return lib;
}

function safeParse(payload) {
  try {
    const text = typeof payload === 'string' ? payload : payload.toString();
    if (text.length > 60000) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 轻量 MQTT 连接封装
// ---------------------------------------------------------------------------

class MqttLink {
  constructor({ url, clientId, topics = [], handlers = {} }) {
    this.url = url;
    this.handlers = handlers;
    this.topics = new Set(topics);
    this.connected = false;
    this.ended = false;
    this._firstSettled = false;

    this.firstConnect = new Promise((resolve, reject) => {
      this._resolveFirst = resolve;
      this._rejectFirst = reject;
    });

    const lib = getMqttLib();
    this.client = lib.connect(url, {
      clientId,
      clean: true,
      reconnectPeriod: 2500,
      connectTimeout: 9000,
      keepalive: 25,
      resubscribe: false
    });

    this.client.on('connect', () => {
      if (this.ended) return;
      this.connected = true;
      for (const topic of this.topics) {
        this.client.subscribe(topic, { qos: 0 }, () => {});
      }
      if (!this._firstSettled) {
        this._firstSettled = true;
        this._resolveFirst?.();
      }
      this.handlers.onConnect?.();
    });

    this.client.on('message', (topic, payload) => {
      if (this.ended) return;
      const msg = safeParse(payload);
      if (!msg || typeof msg !== 'object') return;
      this.handlers.onMessage?.(topic, msg);
    });

    this.client.on('reconnect', () => {
      if (!this.ended) this.handlers.onStatus?.('reconnecting');
    });

    this.client.on('close', () => {
      if (this.ended) return;
      const wasConnected = this.connected;
      this.connected = false;
      if (!this._firstSettled) {
        this._firstSettled = true;
        this._rejectFirst?.(new Error('连接被关闭'));
        return;
      }
      if (wasConnected) this.handlers.onClose?.();
    });

    this.client.on('offline', () => {
      if (!this.ended) this.handlers.onStatus?.('offline');
    });

    this.client.on('error', (err) => {
      if (this.ended) return;
      if (!this._firstSettled) {
        this._firstSettled = true;
        this._rejectFirst?.(err || new Error('连接失败'));
        return;
      }
      this.handlers.onError?.(err);
    });
  }

  subscribe(topic) {
    this.topics.add(topic);
    if (this.connected && !this.ended) this.client.subscribe(topic, { qos: 0 }, () => {});
  }

  publish(topic, payload) {
    if (!this.connected || this.ended) return false;
    try {
      this.client.publish(topic, payload, { qos: 0, retain: false });
      return true;
    } catch {
      return false;
    }
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.connected = false;
    try { this.client.end(true); } catch { /* ignore */ }
  }
}

function openLink({ url, clientId, topics = [], handlers = {}, timeoutMs = 12000 }) {
  return new Promise((resolve, reject) => {
    let link;
    try {
      link = new MqttLink({ url, clientId, topics, handlers });
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      link.end();
      reject(new Error('连接超时'));
    }, timeoutMs);
    link.firstConnect.then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(link);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        link.end();
        reject(err);
      }
    );
  });
}

function safeBrokerIndex(index) {
  const n = Number(index);
  if (!Number.isInteger(n) || n < 0 || n >= BROKERS.length) return 0;
  return n;
}

// ---------------------------------------------------------------------------
// 房主房间
// ---------------------------------------------------------------------------

export class HostRoom {
  constructor({
    room, brokerIndex = 0, host, mode = 'cards', maxPlayers = 3,
    callbacks = {}, rng = Math.random, now = nowMs
  }) {
    this.room = normalizeRoomCode(room);
    if (!isValidRoomCode(this.room)) throw new Error('房间码格式不正确');
    this.brokerIndex = safeBrokerIndex(brokerIndex);
    this.host = { id: host.id, name: host.name, charId: host.charId };
    this.callbacks = callbacks;
    this.now = now;
    this.rng = rng;
    this.link = null;
    this.closed = false;
    this.ready = false;
    this.guests = new Map();
    this.lastHeartbeatAt = 0;
    this.lastPresenceAt = 0;

    const state = createLobby({ mode, maxPlayers, host: this.host });
    this.game = new GameHost({
      state,
      rng,
      now,
      onChange: () => {
        if (this.closed) return;
        this._broadcast();
        this.callbacks.onView?.(this.view);
      }
    });
  }

  get view() {
    return this.game.view(this.host.id);
  }

  get state() {
    return this.game.state;
  }

  get topic() { return c2sTopic(this.room); }

  getGuestCount() {
    return this.guests.size;
  }

  async connect() {
    if (this.closed) return { ok: false, error: '房间已关闭' };
    this.callbacks.onStatus?.('connecting');
    let lastError = null;
    for (let i = this.brokerIndex; i < BROKERS.length; i++) {
      const broker = BROKERS[i];
      try {
        const link = await openLink({
          url: broker.url,
          clientId: `lt_h_${this.room}_${makeClientId('', this.rng).slice(1, 7)}`,
          topics: [this.topic],
          timeoutMs: 11000,
          handlers: {
            onConnect: () => { if (this.link) this._onLinkUp(true); },
            onMessage: (topic, msg) => { if (topic === this.topic) this._handleMessage(msg); },
            onStatus: (status) => {
              if (!this.closed) this.callbacks.onStatus?.(status === 'reconnecting' ? 'reconnecting' : 'offline');
            },
            onClose: () => { if (!this.closed) this.callbacks.onStatus?.('reconnecting'); },
            onError: () => { /* 连接错误由状态变化呈现，避免刷屏 */ }
          }
        });
        if (this.closed) { link.end(); return { ok: false, error: '房间已关闭' }; }
        this.link = link;
        this.brokerIndex = i;
        this.ready = true;
        this._onLinkUp(false);
        return { ok: true, room: this.room, brokerIndex: i, brokerName: broker.name };
      } catch (err) {
        lastError = err;
      }
    }
    this.ready = false;
    this.callbacks.onStatus?.('offline');
    return { ok: false, error: '连不上联机通道，请检查网络后重试' + (lastError ? '' : '') };
  }

  _onLinkUp(reconnected) {
    if (this.closed) return;
    this.ready = true;
    this.callbacks.onStatus?.('online');
    this._sendHeartbeat();
    // 重连后把每个人的视图重发一遍，丢包 / 断线期间的状态一次性补齐
    this._broadcast();
    this.callbacks.onView?.(this.view);
    if (reconnected) this.callbacks.onNotice?.('联机通道已恢复');
  }

  _sendTo(clientId, obj) {
    if (!this.link || this.closed) return false;
    return this.link.publish(s2cTopic(this.room, clientId), JSON.stringify(obj));
  }

  _sendHeartbeat() {
    this.lastHeartbeatAt = this.now();
    for (const clientId of this.guests.keys()) {
      this._sendTo(clientId, { type: 'hb', ts: this.lastHeartbeatAt });
    }
  }

  _broadcast() {
    for (const clientId of this.guests.keys()) {
      if (!seatById(this.game.state, clientId)) continue;
      this._sendTo(clientId, { type: 'state', view: this.game.view(clientId) });
    }
  }

  _reject(clientId, code, error) {
    this._sendTo(clientId, { type: 'reject', code, error });
  }

  _handleMessage(msg) {
    if (this.closed || !msg || typeof msg !== 'object') return;
    const from = typeof msg.from === 'string' ? msg.from : '';
    const type = typeof msg.type === 'string' ? msg.type : '';
    if (!from || from.length > 40) return;
    const now = this.now();
    const known = this.guests.get(from);

    if (type === 'join') {
      const token = typeof msg.token === 'string' && msg.token.length >= 8 && msg.token.length <= 80 ? msg.token : '';
      if (!token) { this._reject(from, 'BAD_REQUEST', '加入请求无效'); return; }
      if (known) {
        if (known.token === token) { this._resumeGuest(from, known, now); return; }
        this._reject(from, 'ALREADY_JOINED', '这个连接已经在房间里了');
        return;
      }
      const res = this.game.joinGuest({ id: from, name: msg.name, charId: msg.charId });
      if (!res.ok) {
        if (this.game.state.phase !== 'lobby') {
          this._reject(from, 'GAME_STARTED', '牌局已经开始了，等房主开下一局吧');
        } else if (res.code === 'CHAR_TAKEN') {
          this._reject(from, 'JOIN_REJECTED', `「${res.takenName}」已经选了这个角色，换一个吧`);
        } else {
          this._reject(from, 'JOIN_REJECTED', res.error || '加入失败');
        }
        return;
      }
      this.guests.set(from, { token, lastSeen: now, offlineSince: 0 });
      this._sendTo(from, { type: 'joined', room: this.room, hostId: this.host.id, token });
      this._sendTo(from, { type: 'state', view: this.game.view(from) });
      return;
    }

    if (!known) {
      if (type !== 'ping') this._reject(from, 'NOT_IN_ROOM', '你还没有加入这个房间');
      return;
    }
    if (msg.token !== known.token) {
      if (type !== 'ping') this._reject(from, 'BAD_TOKEN', '座位凭证无效，请重新加入');
      return;
    }
    known.lastSeen = now;
    known.offlineSince = 0;

    if (type === 'ping') {
      const seat = seatById(this.game.state, from);
      if (seat && seat.online === false) this.game.setOnline(from, true, true);
      return;
    }

    if (type === 'resume') {
      this._resumeGuest(from, known, now);
      return;
    }

    if (type === 'action') {
      const seat = seatById(this.game.state, from);
      if (!seat) return;
      if (!msg.action || typeof msg.action !== 'object') return;
      const res = this.game.dispatch(from, msg.action);
      if (!res.ok) this._sendTo(from, { type: 'error', code: 'ACTION_REJECTED', error: res.error || '操作无效' });
      return;
    }

    if (type === 'leave') {
      const seat = seatById(this.game.state, from);
      const phase = this.game.state.phase;
      if (phase === 'lobby' || phase === 'gameOver') {
        this.game.kick(from);
        this.guests.delete(from);
        if (seat) this.callbacks.onNotice?.(`${seat.name} 离开了酒馆`);
      } else {
        known.offlineSince = now;
        this.game.setOnline(from, false, true);
      }
    }
  }

  _resumeGuest(from, known, now) {
    known.lastSeen = now;
    known.offlineSince = 0;
    const seat = seatById(this.game.state, from);
    if (!seat) {
      this.guests.delete(from);
      this._reject(from, 'RESUME_FAILED', '座位已失效或房间已关闭');
      return;
    }
    if (seat.online === false) this.game.setOnline(from, true, true);
    this._sendTo(from, { type: 'resumed', room: this.room, hostId: this.host.id, token: known.token });
    this._sendTo(from, { type: 'state', view: this.game.view(from) });
  }

  // ---- 给 UI 调用的房主操作 ----
  dispatch(action) { return this.game.dispatch(this.host.id, action); }
  setMode(mode) { return this.game.setMode(mode); }
  setMaxPlayers(n) { return this.game.setMaxPlayers(n); }
  addAI() { return this.game.addAI(); }
  fillAI() { return this.game.fillAI(); }
  kick(seatId) { return this.game.kick(seatId); }
  startGame() { return this.game.startGame(); }
  rematch() { return this.game.rematch(); }
  returnToLobby() { return this.game.returnToLobby(); }
  advance(force = false) {
    const res = this.game.advance(force);
    return res;
  }

  note(text, tone = 'system') { this.game.note(text, tone); }

  tick(now = this.now()) {
    if (this.closed) return;
    this.game.tick(now);
    if (!this.ready) return;
    if (now - this.lastHeartbeatAt >= ONLINE_HEARTBEAT_MS) this._sendHeartbeat();
    if (now - this.lastPresenceAt < 1000) return;
    this.lastPresenceAt = now;
    const phase = this.game.state.phase;
    for (const [clientId, guest] of [...this.guests.entries()]) {
      const seat = seatById(this.game.state, clientId);
      if (!seat) { this.guests.delete(clientId); continue; }
      if (now - guest.lastSeen <= GUEST_TIMEOUT_MS) continue;
      if (seat.online !== false) {
        guest.offlineSince = now;
        this.game.setOnline(clientId, false, true);
      } else if (!guest.offlineSince) {
        guest.offlineSince = now;
      } else if ((phase === 'lobby' || phase === 'gameOver') && now - guest.offlineSince > 18000) {
        this.game.kick(clientId);
        this.guests.delete(clientId);
        this.callbacks.onNotice?.(`${seat.name} 掉线太久，已离开座位`);
      }
    }
  }

  endRoom(silent = false) {
    if (this.closed) return;
    for (const clientId of this.guests.keys()) {
      this._sendTo(clientId, { type: 'closed', reason: '房主解散了酒局' });
    }
    this.closed = true;
    this.ready = false;
    const link = this.link;
    this.link = null;
    setTimeout(() => link?.end(), silenceDelay(silent));
    if (!silent) this.callbacks.onStatus?.('closed');
  }
}

function silenceDelay(silent) { return silent ? 0 : 140; }

// ---------------------------------------------------------------------------
// 客人房间
// ---------------------------------------------------------------------------

export class GuestRoom {
  constructor({
    room, brokerIndex = 0, profile, clientId, token, resume = false,
    callbacks = {}, rng = Math.random, now = nowMs
  }) {
    this.room = normalizeRoomCode(room);
    if (!isValidRoomCode(this.room)) throw new Error('房间码格式不正确');
    this.brokerIndex = safeBrokerIndex(brokerIndex);
    this.profile = { name: profile?.name || '', charId: profile?.charId || '' };
    this.clientId = clientId || makeClientId('g', rng);
    this.token = token || makeToken(rng);
    this.wantResume = Boolean(resume);
    this.callbacks = callbacks;
    this.now = now;
    this.rng = rng;
    this.link = null;
    this.joined = false;
    this.failed = false;
    this.closedByUser = false;
    this.lastHostAt = now();
    this.lastPingAt = 0;
    this.joinStartedAt = now();
    this.hostState = 'alive';
    this.everJoined = false;
  }

  get topic() { return c2sTopic(this.room); }
  get s2c() { return s2cTopic(this.room, this.clientId); }
  get brokerName() { return BROKERS[this.brokerIndex]?.name || BROKERS[0].name; }

  async connect() {
    if (this.link) return { ok: true };
    this.callbacks.onStatus?.('connecting');
    this.joinStartedAt = this.now();
    this.lastHostAt = this.now();
    let link;
    try {
      link = await openLink({
        url: BROKERS[this.brokerIndex].url,
        clientId: `lt_g_${this.clientId}_${makeClientId('', this.rng).slice(1, 6)}`,
        topics: [this.s2c],
        timeoutMs: 11000,
        handlers: {
          onConnect: () => { if (this.link) this._onLinkUp(true); },
          onMessage: (topic, msg) => { if (topic === this.s2c) this._handleMessage(msg); },
          onStatus: (status) => {
            if (!this.closedByUser && this.link) this.callbacks.onStatus?.(status === 'reconnecting' ? 'reconnecting' : 'offline');
          },
          onClose: () => { if (!this.closedByUser) this.callbacks.onStatus?.('reconnecting'); },
          onError: () => {}
        }
      });
    } catch (err) {
      this.callbacks.onStatus?.('offline');
      return { ok: false, error: '连不上联机通道，请检查网络后重试' };
    }
    if (this.closedByUser) { link.end(); return { ok: false, error: '已取消' }; }
    this.link = link;
    this._onLinkUp(false);
    return { ok: true };
  }

  _onLinkUp() {
    this.callbacks.onStatus?.('online');
    this.lastHostAt = this.now();
    if (this.joined) {
      this._send({ type: 'resume' });
    } else if (this.wantResume && !this.failed) {
      this._send({ type: 'resume' });
    } else if (!this.failed) {
      this._send({ type: 'join', token: this.token, name: this.profile.name, charId: this.profile.charId });
    }
    if (this.joined) this._send({ type: 'ping' });
    this.lastPingAt = this.now();
  }

  _send(obj) {
    if (!this.link) return false;
    return this.link.publish(this.topic, JSON.stringify({ ...obj, from: this.clientId, token: this.token }));
  }

  _handleMessage(msg) {
    if (this.closedByUser || !msg || typeof msg !== 'object') return;
    const now = this.now();
    if (msg.type === 'state') {
      this._markHostAlive(now);
      if (msg.view && typeof msg.view === 'object') {
        this.hostId = msg.view.hostId;
        this.callbacks.onState?.(msg.view);
      }
      return;
    }
    if (msg.type === 'hb') {
      this._markHostAlive(now);
      return;
    }
    if (msg.type === 'joined' || msg.type === 'resumed') {
      this.joined = true;
      this.failed = false;
      this.wantResume = true;
      this.everJoined = true;
      this.hostId = msg.hostId || this.hostId;
      this._markHostAlive(now);
      this.callbacks.onJoined?.({ resumed: msg.type === 'resumed' });
      return;
    }
    if (msg.type === 'reject') {
      this.failed = true;
      this.joined = false;
      this.callbacks.onReject?.({ code: msg.code || 'REJECTED', error: msg.error || '加入失败' });
      return;
    }
    if (msg.type === 'error') {
      this.callbacks.onError?.(msg.error || '操作无效');
      return;
    }
    if (msg.type === 'closed') {
      this.failed = true;
      this.joined = false;
      this.callbacks.onClosed?.(msg.reason || '房主解散了酒局');
    }
  }

  _markHostAlive(now) {
    this.lastHostAt = now;
    if (this.hostState !== 'alive') {
      this.hostState = 'alive';
      this.callbacks.onHostStatus?.('alive');
    }
  }

  dispatch(action) {
    if (!this.joined) return { ok: false, error: '还没连上房间' };
    this._send({ type: 'action', action });
    return { ok: true };
  }

  tick(now = this.now()) {
    if (this.closedByUser) return;
    if (!this.joined && !this.failed && now - this.joinStartedAt > 9000) {
      this.failed = true;
      this.callbacks.onReject?.({ code: 'TIMEOUT', error: '没有找到这个房间。核对一下房间码，或让房主重新建房。' });
      return;
    }
    if (this.joined && this.link) {
      if (now - this.lastPingAt >= ONLINE_HEARTBEAT_MS) {
        this.lastPingAt = now;
        this._send({ type: 'ping' });
      }
      const silentFor = now - this.lastHostAt;
      if (silentFor > HOST_LOST_MS && this.hostState !== 'lost') {
        this.hostState = 'lost';
        this.callbacks.onHostStatus?.('lost');
      } else if (silentFor > HOST_SILENT_MS && this.hostState === 'alive') {
        this.hostState = 'silent';
        this.callbacks.onHostStatus?.('silent');
      }
    }
  }

  leave(silent = false) {
    if (this.closedByUser) return;
    this.closedByUser = true;
    if (this.link) {
      if (this.joined) this._send({ type: 'leave' });
      const link = this.link;
      this.link = null;
      setTimeout(() => link.end(), silent ? 0 : 60);
    }
    this.joined = false;
  }
}
