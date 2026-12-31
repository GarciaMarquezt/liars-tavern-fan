// 骗子酒馆 · 界面控制器
import { CHARACTERS, characterById, portraitSVG } from './characters.js';
import { CARD_META, DICE_COUNT, START_LIVES } from './engine.js';
import { LocalRoom, REVEAL_AUTO_MS } from './host.js';
import {
  HostRoom, GuestRoom, makeClientId, makeToken, makeRoomCode,
  normalizeRoomCode, isValidRoomCode, BROKERS
} from './net.js';
import { sound } from './audio.js';

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (m) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[m]));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const PROFILE_KEY = 'lt_profile_v1';
const ROOM_SAVE_PREFIX = 'lt_room_v1_';
const MODE_NAMES = { cards: '暗牌 · 吹牛皮', dice: '骰子 · 吹牛' };
const MODE_SHORT = { cards: '暗牌局', dice: '骰子局' };

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeJson(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function readProfile() {
  const p = readJson(localStorage, PROFILE_KEY);
  if (!p || typeof p !== 'object') return null;
  return {
    name: typeof p.name === 'string' ? p.name.slice(0, 10) : '',
    charId: CHARACTERS.some((c) => c.id === p.charId) ? p.charId : null
  };
}
function saveProfile(name, charId) {
  writeJson(localStorage, PROFILE_KEY, { name, charId });
}
function readRoomSession(room) {
  const p = readJson(sessionStorage, ROOM_SAVE_PREFIX + room);
  if (!p || typeof p !== 'object') return null;
  if (!p.clientId || !p.token || !p.profile) return null;
  return p;
}
function saveRoomSession(room, data) { writeJson(sessionStorage, ROOM_SAVE_PREFIX + room, data); }
function removeRoomSession(room) {
  try { sessionStorage.removeItem(ROOM_SAVE_PREFIX + room); } catch { /* ignore */ }
}
function randomGuestName() {
  return '酒客' + Math.floor(10 + Math.random() * 90);
}

// ---------------------------------------------------------------------------
// SVG 小图标
// ---------------------------------------------------------------------------

function cardIcon(type) {
  const common = 'viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
  if (type === 'crown') {
    return `<svg ${common}><path d="M3.4 18.2 L2.5 8.1 L7.6 11.6 L12 4.7 L16.4 11.6 L21.5 8.1 L20.6 18.2 Z" fill="currentColor"/><rect x="3.4" y="19.1" width="17.2" height="2.2" rx="1.1" fill="currentColor"/><circle cx="12" cy="14.2" r="1.35" fill="rgba(255,255,255,.5)"/></svg>`;
  }
  if (type === 'dagger') {
    return `<svg ${common}><path d="M19.2 2.4 L21.6 4.8 L12 14.4 L9.6 12 Z" fill="currentColor"/><path d="M7.9 10.7 L13.3 16.1" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M10.2 14.3 L5.1 19.4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="19" cy="3.8" r="1.2" fill="rgba(255,255,255,.45)"/></svg>`;
  }
  if (type === 'poison') {
    return `<svg ${common}><path d="M9.3 3.4 h5.4 M10.6 3.4 v4.3 L5.1 16.1 a2.2 2.2 0 0 0 1.9 3.3 h10 a2.2 2.2 0 0 0 1.9 -3.3 L13.4 7.7 V3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.6 15.2 h8.8 l2.2 4.3 a.8 .8 0 0 1 -.7 1.2 H6.1 a.8 .8 0 0 1 -.7 -1.2 Z" fill="currentColor"/><circle cx="10.4" cy="12.8" r="1" fill="currentColor"/><circle cx="13.6" cy="11.7" r=".7" fill="currentColor"/></svg>`;
  }
  return `<svg ${common}><path d="M12 2.1 L14.6 8.3 L21.3 8.9 L16.2 13.2 L17.8 19.8 L12 16.3 L6.2 19.8 L7.8 13.2 L2.7 8.9 L9.4 8.3 Z" fill="currentColor"/><circle cx="12" cy="11.4" r="1.7" fill="rgba(30,15,50,.45)"/></svg>`;
}

const DIE_PIPS = {
  1: [[12, 12]],
  2: [[7.2, 7.2], [16.8, 16.8]],
  3: [[6, 6], [12, 12], [18, 18]],
  4: [[7.2, 7.2], [16.8, 7.2], [7.2, 16.8], [16.8, 16.8]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7.2, 5.8], [16.8, 5.8], [7.2, 12], [16.8, 12], [7.2, 18.2], [16.8, 18.2]]
};
function dieSvg(face) {
  const pips = (DIE_PIPS[face] || DIE_PIPS[1]).map(([x, y]) => `<circle class="pip" cx="${x}" cy="${y}" r="2.1"/>`).join('');
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${pips}</svg>`;
}
function dieHTML(face, { cls = '', delay = null } = {}) {
  const red = face === 1 || face === 4 ? 'is-red' : '';
  const style = delay === null ? '' : ` style="--d:${delay}ms"`;
  return `<span class="die ${red} ${cls}" role="img" aria-label="${face} 点"${style}>${dieSvg(face)}</span>`;
}
function cardInner(type) {
  const icon = cardIcon(type);
  const meta = CARD_META[type];
  return `<div class="playing-card card-${type}"><span class="pc-corner tl">${icon}</span><span class="pc-glyph">${cardIcon(type)}</span><span class="pc-name">${meta.name}</span><span class="pc-corner br">${icon}</span></div>`;
}

// ---------------------------------------------------------------------------
// 应用状态
// ---------------------------------------------------------------------------

const app = {
  screen: 'landing',
  entryMode: 'local',
  mode: 'cards',
  count: 3,
  selectedCharId: 'morris',
  profileName: '',
  session: null,
  role: null,             // local | host | guest
  view: null,
  lastViewKey: '',
  dockScrollArmed: true,  // 窄屏：轮到玩家时把操作坞滚进视野（每次轮次只做一次）
  netStatus: 'local',     // local | connecting | online | reconnecting | offline | closed
  hostNet: 'alive',       // alive | silent | lost
  pending: false,
  pendingTimer: null,
  busy: false,
  joining: null,
  entryBrokerIndex: 0,
  inviteFromLink: false,
  selectedCards: new Set(),
  bidDraft: null,
  landingError: '',
  modal: null,
  overlayKey: '',
  revealTimers: [],
  tickerWorker: null,
  fallbackTimer: null,
  banner: null
};

// ---------------------------------------------------------------------------
// 小工具：座位 / 身份 / 表情
// ---------------------------------------------------------------------------

function seatOf(view, id) { return view?.seats?.find((s) => s.id === id) || null; }
function mySeat(view) { return view?.seats?.find((s) => s.isViewer) || seatOf(view, view?.viewerId) || null; }
function nameOf(view, id) { return seatOf(view, id)?.name || '神秘酒客'; }
function charOfSeat(view, id) { return characterById(seatOf(view, id)?.charId || 'morris'); }
function isMyTurn(view) { return Boolean(view && view.phase === 'playing' && view.viewerId && view.turnSeat === view.viewerId); }
function isController() { return app.role === 'local' || app.role === 'host'; }
function canActNow() { return !(app.role === 'guest' && (app.hostNet !== 'alive' || app.pending)); }

function seatExpression(view, seatId) {
  const seat = seatOf(view, seatId);
  if (!seat) return 'idle';
  if (view.phase === 'gameOver') return view.winnerId === seatId ? 'happy' : 'defeated';
  if (!seat.alive) return 'defeated';
  if (view.phase === 'roundOver' && view.reveal) {
    const r = view.reveal;
    if (r.loserId === seatId) {
      if (r.eliminated) return 'defeated';
      return (r.folded || r.truthful) ? 'angry' : 'shocked';
    }
    if (!r.folded) {
      const right = r.truthful ? r.claimantId : r.challengerId;
      if (right === seatId) return r.truthful ? 'smug' : 'happy';
    } else if (r.claimantId === seatId) {
      return 'smug';
    }
    return 'happy';
  }
  if (view.phase === 'playing') {
    if (seatId === view.turnSeat) return (view.mode === 'cards' && view.mustRespond) ? 'nervous' : 'idle';
    if (view.mode === 'cards' && view.lastPlayer === seatId) return 'smug';
  }
  return 'idle';
}

function livesPips(lives, max = START_LIVES) {
  let out = `<span class="life-pips" aria-label="还剩 ${lives} 条命">`;
  for (let i = 0; i < max; i++) out += `<i class="life-pip ${i < lives ? '' : 'is-lost'}"></i>`;
  return out + '</span>';
}

function seatBubble(view, seat) {
  if (view.phase === 'gameOver') return view.winnerId === seat.id ? '今晚赢家' : (!seat.alive ? '出局' : '');
  if (view.phase === 'roundOver' && view.reveal) {
    const r = view.reveal;
    if (r.loserId === seat.id) return r.eliminated ? '出局' : '罚酒一杯';
    if (!r.folded && (r.truthful ? r.claimantId : r.challengerId) === seat.id) return '逃过一劫';
    if (r.folded && r.claimantId === seat.id) return '逃过一劫';
    return '';
  }
  if (!seat.alive) return '出局';
  if (view.phase === 'playing') {
    if (seat.id === view.turnSeat) {
      if (seat.online === false) return '托管中…';
      if (seat.isViewer) return (view.mode === 'cards' && view.mustRespond) ? '信不信？' : '该你了';
      if (seat.isAI) return '琢磨中…';
      return '思考中…';
    }
    if (view.mode === 'cards' && seat.id === view.lastPlayer) return `叫 ${view.currentClaim} 张`;
    if (view.mode === 'dice' && view.bid && seat.id === view.bid.seatId) return `叫 ${view.bid.qty} 个 ${view.bid.face}`;
  }
  return '';
}

function seatCountText(view, seat) {
  if (!seat.alive) return '已出局';
  if (view.mode === 'cards') {
    const n = view.cards?.handCounts?.[seat.id] ?? 0;
    return `手牌 ${n}`;
  }
  const n = view.dice?.diceCounts?.[seat.id] ?? DICE_COUNT;
  return `骰子 ${n}`;
}

// ---------------------------------------------------------------------------
// 轻提示 / 横幅 / 启动层
// ---------------------------------------------------------------------------

function toast(text, type = 'info', duration = 2600) {
  const root = $('#toast-root');
  if (!root) return;
  const node = document.createElement('div');
  node.className = `toast ${type === 'error' ? 'is-error' : type === 'good' ? 'is-good' : ''}`;
  node.textContent = text;
  root.appendChild(node);
  while (root.children.length > 3) root.removeChild(root.firstElementChild);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 280);
  }, duration);
}

function showBanner({ text, kind = 'info', actionLabel = null, onAction = null }) {
  const root = $('#conn-banner');
  if (!root) return;
  app.banner = { kind, onAction };
  root.className = `conn-banner ${kind === 'warn' ? 'is-warn' : kind === 'good' ? 'is-good' : ''}`;
  root.innerHTML = `<span class="conn-dot"></span><span class="conn-text">${escapeHtml(text)}</span>${actionLabel ? `<button type="button" class="btn btn-ghost btn-sm" id="conn-banner-action">${escapeHtml(actionLabel)}</button>` : ''}`;
  root.hidden = false;
  const btn = $('#conn-banner-action', root);
  if (btn) btn.addEventListener('click', () => { const fn = app.banner?.onAction; if (fn) fn(); });
}
function hideBanner() {
  const root = $('#conn-banner');
  if (root) { root.hidden = true; root.innerHTML = ''; }
  app.banner = null;
}

function showBoot(text, sub = '') {
  const layer = $('#boot-layer');
  if (!layer) return;
  $('#boot-text').textContent = text;
  $('#boot-sub').textContent = sub;
  layer.hidden = false;
}
function hideBoot() {
  const layer = $('#boot-layer');
  if (layer) layer.hidden = true;
}

// ---------------------------------------------------------------------------
// 顶部栏 / 屏幕切换
// ---------------------------------------------------------------------------

const SOUND_ICON_ON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5 h3.5 L12 5.5 v13 l-4.5 -4 H4 Z" fill="currentColor"/><path d="M15.5 9 a4.2 4.2 0 0 1 0 6 M18 6.5 a7.6 7.6 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const SOUND_ICON_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5 h3.5 L12 5.5 v13 l-4.5 -4 H4 Z" fill="currentColor"/><path d="M16 9.5 l5 5 M21 9.5 l-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;

function updateSoundUI() {
  const btn = $('#btn-sound');
  const on = sound.enabled;
  btn.setAttribute('aria-pressed', String(on));
  btn.title = on ? '音效已开启，点击静音' : '音效已关闭，点击开启';
  btn.setAttribute('aria-label', on ? '音效已开启，点击关闭' : '音效已关闭，点击开启');
  $('#sound-ico').innerHTML = on ? SOUND_ICON_ON : SOUND_ICON_OFF;
  $('#sound-label').textContent = on ? '音效 开' : '音效 关';
}

function updateHeader() {
  const root = $('#app');
  root.dataset.screen = app.screen;
  const center = $('#header-center');
  const exitBtn = $('#btn-exit');
  const exitLabel = $('#exit-label');
  if (app.screen === 'landing') {
    center.innerHTML = '';
    exitBtn.hidden = true;
  } else if (app.screen === 'lobby') {
    const room = app.session?.room || '';
    center.innerHTML = `<span class="header-chip"><span class="chip-dot"></span>线上酒局 · 房间 <b>${escapeHtml(room)}</b></span>`;
    exitBtn.hidden = false;
    exitLabel.textContent = app.role === 'host' ? '解散房间' : '离开房间';
    exitBtn.title = exitLabel.textContent;
  } else if (app.screen === 'game') {
    const v = app.view;
    if (v) {
      const room = (app.role === 'host' || app.role === 'guest') ? ` · 房号 <b>${escapeHtml(app.session?.room || '')}</b>` : ' · 单人对战';
      center.innerHTML = `<span class="header-chip"><span class="chip-dot"></span>第 <b>${v.round}</b> 轮 · ${MODE_SHORT[v.mode]}${room}</span>`;
    } else {
      center.innerHTML = '';
    }
    exitBtn.hidden = false;
    exitLabel.textContent = app.role === 'local' ? '结束本局' : app.role === 'host' ? '解散牌局' : '离开牌局';
    exitBtn.title = exitLabel.textContent;
  }
  updateSoundUI();
}

function showScreen(name, { scroll = true } = {}) {
  const changed = app.screen !== name;
  app.screen = name;
  for (const id of ['landing', 'lobby', 'game']) {
    const node = $(`#screen-${id}`);
    if (node) node.hidden = id !== name;
  }
  updateHeader();
  if (changed && scroll) window.scrollTo({ top: 0, behavior: 'auto' });
}

// ---------------------------------------------------------------------------
// 首页渲染与入座
// ---------------------------------------------------------------------------

function renderHeroLineup() {
  const root = $('#hero-lineup');
  if (!root) return;
  root.innerHTML = `
    <div class="lineup-card">
      <div class="lineup-frame">${portraitSVG('vera', 'smug')}</div>
      <span class="lineup-bubble">我发誓，是真的</span>
    </div>
    <div class="lineup-card">
      <div class="lineup-frame">${portraitSVG('morris', 'idle')}</div>
      <span class="lineup-bubble">这话我听过八遍</span>
    </div>
    <div class="lineup-card">
      <div class="lineup-frame">${portraitSVG('luna', 'happy')}</div>
      <span class="lineup-bubble">信他，你就输了</span>
    </div>`;
}

function renderCharPicker() {
  const root = $('#char-picker');
  if (!root) return;
  root.innerHTML = CHARACTERS.map((c) => `
    <button type="button" class="char-option ${c.id === app.selectedCharId ? 'is-active' : ''}" data-char="${c.id}" role="radio" aria-checked="${c.id === app.selectedCharId}" title="${escapeHtml(c.title)} · ${escapeHtml(c.name)}">
      ${portraitSVG(c.id, 'idle')}
      <span class="char-opt-name">${escapeHtml(c.name)}</span>
    </button>`).join('');
  updateCharBlurb();
}

function updateCharBlurb() {
  const c = characterById(app.selectedCharId);
  const blurb = $('#char-blurb');
  if (blurb) blurb.innerHTML = `<b>${escapeHtml(c.title)} · ${escapeHtml(c.name)}</b>${escapeHtml(c.tag)}`;
  for (const btn of $$('.char-option')) {
    const active = btn.dataset.char === app.selectedCharId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  }
}

function showLandingError(text) {
  app.landingError = text || '';
  const node = $('#setup-error');
  if (!node) return;
  node.textContent = app.landingError;
  node.hidden = !app.landingError;
}

function clearLandingError() { showLandingError(''); }

function renderLanding() {
  const nameInput = $('#input-name');
  if (nameInput && document.activeElement !== nameInput) nameInput.value = app.profileName;
  const countEl = $('#name-count');
  if (countEl) countEl.textContent = `${app.profileName.length}/10`;

  for (const tab of $$('.entry-tab')) {
    const active = tab.dataset.entry === app.entryMode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  const isGuest = app.entryMode === 'guest';
  const options = $('#room-options');
  const guestField = $('#guest-room-field');
  if (options) options.hidden = isGuest;
  if (guestField) guestField.hidden = !isGuest;
  if (isGuest) {
    const roomInput = $('#input-room');
    if (roomInput && document.activeElement !== roomInput) roomInput.value = app.roomCodeInput ?? roomInput.value;
  }

  for (const btn of $$('#mode-picker .seg-btn')) {
    const active = btn.dataset.mode === app.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  }
  const countValue = $('#count-value');
  if (countValue) countValue.textContent = String(app.count);
  const countMinus = $('#count-minus');
  const countPlus = $('#count-plus');
  if (countMinus) countMinus.disabled = app.count <= 2;
  if (countPlus) countPlus.disabled = app.count >= 5;
  const countHint = $('#count-hint');
  if (countHint) countHint.textContent = app.entryMode === 'host'
    ? `${app.count} 人：你 + ${app.count - 1} 位好友（可电脑补位）`
    : `${app.count} 人：你 + ${app.count - 1} 位电脑`;

  updateCharBlurb();

  const main = $('#btn-enter-main');
  const sub = $('#btn-enter-sub');
  const foot = $('#setup-foot');
  if (app.busy) {
    main.textContent = isGuest ? '正在敲门…' : app.entryMode === 'host' ? '正在布置酒馆…' : '正在摆桌…';
    sub.textContent = '稍等片刻';
  } else if (app.entryMode === 'local') {
    main.textContent = '入座开局';
    sub.textContent = `${MODE_NAMES[app.mode]} · ${app.count - 1} 位电脑已就位`;
  } else if (app.entryMode === 'host') {
    main.textContent = '创建房间 · 邀请好友';
    sub.textContent = `${MODE_NAMES[app.mode]} · ${app.count} 人局 · 生成邀请链接`;
  } else {
    main.textContent = '加入酒局';
    sub.textContent = '输入 5 位房间码，和好友坐一桌';
  }
  const btnEnter = $('#btn-enter');
  if (btnEnter) btnEnter.disabled = app.busy;

  if (foot) {
    if (isGuest && app.inviteFromLink) {
      foot.textContent = `你收到一张酒局邀请（房间 ${app.roomCodeInput || '•••••'}）。选一个还没被占用的角色，再点「加入酒局」。`;
    } else if (app.entryMode === 'local') {
      foot.textContent = '单人局完全离线；线上酒局由房主设备托管牌局，通过公共加密通道同步，无需注册。';
    } else if (app.entryMode === 'host') {
      foot.textContent = '创建后会生成房间码与邀请链接；满员后由你开局。房主页面在牌局期间请保持打开。';
    } else {
      foot.textContent = '角色不能与其他玩家重复；如果角色被选走，回来换一个再试。';
    }
  }
  showLandingError(app.landingError);
}

function setEntryMode(mode) {
  if (!['local', 'host', 'guest'].includes(mode) || app.entryMode === mode) return;
  app.entryMode = mode;
  clearLandingError();
  if (mode === 'guest' && app.roomCodeInput) {
    const input = $('#input-room');
    if (input) input.value = app.roomCodeInput;
  }
  renderLanding();
  sound.play('select');
}

function readNameInput() {
  const input = $('#input-name');
  app.profileName = String(input?.value || '').replace(/\s+/g, ' ').trim().slice(0, 10);
  return app.profileName;
}

function validateProfile() {
  const name = readNameInput();
  if (!name) return { ok: false, error: '先留个称呼吧（最多 10 个字）。' };
  if (!CHARACTERS.some((c) => c.id === app.selectedCharId)) return { ok: false, error: '请选择一个角色。' };
  return { ok: true, name, charId: app.selectedCharId };
}

function handleSetupSubmit(event) {
  event.preventDefault();
  if (app.busy) return;
  clearLandingError();
  const profile = validateProfile();
  if (!profile.ok) { showLandingError(profile.error); toast(profile.error, 'error'); return; }

  if (app.entryMode === 'local') {
    startLocalGame(profile);
    return;
  }
  if (app.entryMode === 'host') {
    createHostRoom(profile);
    return;
  }
  const room = normalizeRoomCode($('#input-room')?.value || '');
  if (!isValidRoomCode(room)) {
    const message = '房间码是 5 位字母数字（不含 0、1、I、O），再核对一下。';
    showLandingError(message);
    toast(message, 'error');
    $('#input-room')?.focus();
    return;
  }
  saveProfile(profile.name, profile.charId);
  beginGuestJoin({ roomCode: room, brokerIndex: app.entryBrokerIndex || 0, resume: false, saved: null });
}

function startLocalGame(profile) {
  try { sound.unlock(); } catch { /* ignore */ }
  saveProfile(profile.name, profile.charId);
  let room;
  try {
    room = new LocalRoom({
      host: { id: 'me', name: profile.name, charId: profile.charId },
      mode: app.mode,
      maxPlayers: app.count,
      callbacks: { onView: handleView }
    });
  } catch (err) {
    showLandingError(err?.message || '摆桌失败了，请再试一次。');
    return;
  }
  app.session = room;
  app.role = 'local';
  app.netStatus = 'local';
  app.hostNet = 'alive';
  app.view = room.view;
  app.lastViewKey = '';
  app.selectedCards = new Set();
  app.bidDraft = null;
  app.overlayKey = '';
  clearUrlRoom();
  const res = room.startGame();
  if (!res.ok) {
    app.session = null; app.role = null; app.view = null;
    showLandingError(res.error || '开局失败');
    renderLanding();
    return;
  }
  showScreen('game');
}

// ---------------------------------------------------------------------------
// 创建 / 加入线上房间
// ---------------------------------------------------------------------------

function buildInviteLink(room, brokerIndex = 0) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', room);
  if (brokerIndex) url.searchParams.set('b', String(brokerIndex));
  return url.toString();
}

function setUrlRoom(room, brokerIndex = 0) {
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', room);
    if (brokerIndex) url.searchParams.set('b', String(brokerIndex));
    window.history.replaceState(null, '', url.toString());
  } catch { /* ignore */ }
}
function clearUrlRoom() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    url.searchParams.delete('b');
    window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
  } catch { /* ignore */ }
}

async function createHostRoom(profile) {
  if (app.busy) return;
  if (!window.mqtt || typeof window.mqtt.connect !== 'function') {
    showLandingError('联机组件没有加载成功，请刷新页面后重试。');
    return;
  }
  app.busy = true;
  clearLandingError();
  saveProfile(profile.name, profile.charId);
  renderLanding();

  const roomCode = makeRoomCode();
  const hostId = makeClientId('h');
  let room;
  try {
    room = new HostRoom({
      room: roomCode,
      brokerIndex: 0,
      host: { id: hostId, name: profile.name, charId: profile.charId },
      mode: app.mode,
      maxPlayers: app.count,
      callbacks: {
        onView: (view) => handleView(view),
        onStatus: (status) => {
          if (app.session !== room) return;
          handleHostStatus(status);
        },
        onNotice: (text) => toast(text, 'info'),
        onError: () => {}
      }
    });
  } catch (err) {
    app.busy = false;
    showLandingError(err?.message || '创建房间失败');
    renderLanding();
    return;
  }
  app.session = room;
  app.role = 'host';
  app.netStatus = 'connecting';
  app.hostNet = 'alive';
  app.view = room.view;
  app.lastViewKey = '';
  app.overlayKey = '';
  app.entryBrokerIndex = 0;
  clearUrlRoom();

  const res = await room.connect();
  if (app.session !== room) return;
  app.busy = false;
  if (!res.ok) {
    app.session = null;
    app.role = null;
    app.view = null;
    app.netStatus = 'local';
    room.endRoom(true);
    hideBanner();
    showLandingError(res.error || '联机通道暂时不可用，请稍后再试。');
    renderLanding();
    return;
  }
  app.netStatus = 'online';
  app.entryBrokerIndex = res.brokerIndex;
  hideBanner();
  showScreen('lobby');
  renderLobby(app.view);
  toast(`房间已开张：${roomCode}`, 'good');
  sound.play('join');
}

function handleHostStatus(status) {
  app.netStatus = status;
  if (status === 'online') {
    hideBanner();
    if (app.screen === 'lobby' && app.view?.phase === 'lobby') renderLobby(app.view);
  } else if (status === 'reconnecting' || status === 'offline') {
    showBanner({ text: '联机通道断开了，正在重连… 牌局进度还在这台设备上，先别关页面。', kind: 'warn' });
    if (app.screen === 'lobby' && app.view?.phase === 'lobby') renderLobby(app.view);
  }
}

function beginGuestJoin({ roomCode, brokerIndex = 0, resume = false, saved = null }) {
  if (app.busy) return;
  clearLandingError();
  const code = normalizeRoomCode(roomCode);
  if (!isValidRoomCode(code)) {
    showLandingError('房间码是 5 位字母数字（不含 0、1、I、O），再核对一下。');
    return;
  }
  let profile;
  if (resume && saved?.profile) {
    profile = { name: String(saved.profile.name || '').slice(0, 10), charId: saved.profile.charId || 'morris' };
    app.profileName = profile.name;
    app.selectedCharId = profile.charId;
  } else {
    const v = validateProfile();
    if (!v.ok) { showLandingError(v.error); toast(v.error, 'error'); return; }
    profile = { name: v.name, charId: v.charId };
  }
  if (!window.mqtt || typeof window.mqtt.connect !== 'function') {
    showLandingError('联机组件没有加载成功，请刷新页面后重试。');
    return;
  }

  app.busy = true;
  const clientId = saved?.clientId || makeClientId('g');
  const token = saved?.token || makeToken();
  const room = new GuestRoom({
    room: code,
    brokerIndex,
    profile,
    clientId,
    token,
    resume,
    callbacks: {
      onStatus: (status) => handleGuestStatus(status),
      onJoined: () => handleGuestJoined(),
      onState: (view) => handleGuestState(view),
      onReject: (info) => handleGuestReject(info),
      onError: (error) => handleGuestError(error),
      onClosed: (reason) => handleGuestClosed(reason),
      onHostStatus: (status) => handleGuestHostStatus(status)
    }
  });
  app.session = room;
  app.role = 'guest';
  app.netStatus = 'connecting';
  app.hostNet = 'alive';
  app.view = null;
  app.lastViewKey = '';
  app.overlayKey = '';
  app.joining = { room: code, resume, saved: Boolean(saved), profile, clientId, token, brokerIndex: room.brokerIndex };
  app.entryBrokerIndex = room.brokerIndex;
  renderLanding();
  showBoot(resume ? '正在回到你的座位…' : '正在推开酒馆的门…', `房间 ${code} · 通过公共加密通道连接`);
  sound.unlock();

  room.connect().then((res) => {
    if (app.session !== room) return;
    if (!res.ok) {
      app.session = null;
      app.role = null;
      app.busy = false;
      app.joining = null;
      hideBoot();
      room.leave(true);
      app.entryMode = 'guest';
      app.roomCodeInput = code;
      const input = $('#input-room'); if (input) input.value = code;
      showScreen('landing');
      renderLanding();
      showLandingError(res.error || '连不上联机通道，请检查网络后重试。');
      toast(res.error || '连不上联机通道，请检查网络后重试。', 'error', 3600);
    }
  });
}

function handleGuestStatus(status) {
  app.netStatus = status;
  if (!app.view) return;
  if (status === 'online') {
    if (app.hostNet === 'alive') hideBanner();
  } else if (status === 'reconnecting' || status === 'offline') {
    showBanner({ text: '你的连接断开了，正在重连… 重连成功会自动回到牌桌。', kind: 'warn' });
  }
}

function handleGuestJoined() {
  app.busy = false;
  const j = app.joining;
  if (j) {
    saveRoomSession(j.room, {
      clientId: j.clientId, token: j.token, brokerIndex: j.brokerIndex,
      profile: j.profile, savedAt: Date.now()
    });
    setUrlRoom(j.room, j.brokerIndex);
    app.roomCodeInput = j.room;
  }
}

function handleGuestState(view) {
  const first = !app.view;
  const wasJoining = Boolean(app.joining);
  app.busy = false;
  hideBoot();
  if (wasJoining) {
    app.joining = null;
    if (!app.view) toast(view.phase === 'lobby' ? '入座成功，等房主开局' : '回到牌桌了', 'good');
  }
  handleView(view, { first });
}

function handleGuestReject({ code, error }) {
  const j = app.joining;
  if (!j) {
    // 已经入座后（如凭证过期）收到拒绝
    toast(error || '座位已失效', 'error');
    return;
  }
  const room = j.room;
  const wasResume = j.resume || code === 'RESUME_FAILED';
  app.busy = false;
  app.joining = null;
  app.session = null;
  app.role = null;
  app.view = null;
  app.lastViewKey = '';
  app.overlayKey = '';
  app.pending = false;
  hideBoot();
  hideOverlay();
  removeRoomSession(room);
  clearUrlRoom();
  app.entryMode = 'guest';
  app.roomCodeInput = room;
  const input = $('#input-room'); if (input) input.value = room;
  let message = error || '加入失败';
  if (wasResume || code === 'RESUME_FAILED') message = '上次的房间已经散场了。可以加入新房，或自己开一桌。';
  else if (code === 'TIMEOUT') message = j.resume ? '座位已失效，房间可能已经散场了。' : '没找到这个房间。核对一下房间码，或让房主重新建房。';
  else if (code === 'GAME_STARTED') message = '牌局已经开始了，等房主开下一局吧。';
  showScreen('landing');
  renderLanding();
  showLandingError(message);
  toast(message, 'error', 4200);
  sound.play('click');
}

function handleGuestError(error) {
  app.pending = false;
  if (app.pendingTimer) { clearTimeout(app.pendingTimer); app.pendingTimer = null; }
  toast(error || '这个操作被房主拒绝了', 'error', 3200);
  if (app.view && app.screen === 'game') renderDock(app.view);
}

function handleGuestClosed(reason) {
  app.busy = false;
  app.joining = null;
  hideBoot();
  toast(reason || '房主解散了酒局', 'error', 4200);
  exitSession({ skipServer: true, skipConfirm: true, keepEntry: false });
}

function handleGuestHostStatus(status) {
  app.hostNet = status;
  if (status === 'alive') {
    if (app.netStatus === 'online') hideBanner();
    else if (!app.view) hideBanner();
    toast('房主回来了，牌桌恢复连接', 'good');
    if (app.view && app.screen === 'game') renderDock(app.view);
  } else if (status === 'silent') {
    showBanner({ text: '房主信号中断，正在等对方重连… 先别关页面。', kind: 'warn' });
    if (app.view && app.screen === 'game') renderDock(app.view);
  } else if (status === 'lost') {
    showBanner({
      text: '房主好像离开了房间，牌局暂时无法继续。',
      kind: 'warn', actionLabel: '返回首页',
      onAction: () => exitSession({ skipServer: true, skipConfirm: true, keepEntry: false })
    });
    if (app.view && app.screen === 'game') renderDock(app.view);
  }
}

// ---------------------------------------------------------------------------
// 视图到达
// ---------------------------------------------------------------------------

function detectViewSounds(prev, next) {
  if (!prev || !next) return;
  if (next.phase === 'playing') {
    const newRound = prev.phase !== 'playing' || prev.round !== next.round;
    if (newRound) {
      setTimeout(() => sound.play(next.mode === 'cards' ? 'deal' : 'diceRoll'), 120);
      return;
    }
    if (prev.phase === 'playing') {
      if (next.mode === 'cards') {
        const a = prev.cards?.table?.length || 0;
        const b = next.cards?.table?.length || 0;
        if (b > a) sound.play('place');
      } else {
        const pb = prev.dice?.bid;
        const nb = next.dice?.bid;
        if (nb && (!pb || pb.qty !== nb.qty || pb.face !== nb.face)) sound.play('bid');
      }
    }
  }
}

// 窄屏（纵向堆叠布局）下，轮到玩家时把手牌与操作按钮滚进视野，
// 避免 360×740 这类小屏上只看到牌桌、看不到自己的牌和按钮。
function maybeScrollDockIntoView(view) {
  const mine = isMyTurn(view) && view.phase === 'playing';
  if (!mine) { app.dockScrollArmed = true; return; }
  if (!app.dockScrollArmed) return;
  if (!window.matchMedia || !window.matchMedia('(max-width: 1140px)').matches) return;
  const overlay = document.querySelector('#overlay-root');
  if (overlay && !overlay.hidden) return;
  const dock = document.querySelector('#player-dock');
  if (!dock) return;
  app.dockScrollArmed = false;
  const rect = dock.getBoundingClientRect();
  const vh = window.innerHeight;
  if (rect.top >= 0 && rect.bottom <= vh) return;
  const targetY = Math.max(0, window.scrollY + rect.bottom - vh + 12);
  if (Math.abs(targetY - window.scrollY) < 24) return;
  window.scrollTo({ top: targetY, behavior: 'smooth' });
}

function handleView(view, { first = false } = {}) {
  const prev = app.view;
  detectViewSounds(prev, view);
  app.view = view;
  app.pending = false;
  if (app.pendingTimer) { clearTimeout(app.pendingTimer); app.pendingTimer = null; }
  hideBoot();

  const key = `${view.round}|${view.seq}|${view.phase}|${view.turnSeat}`;
  if (key !== app.lastViewKey) {
    app.lastViewKey = key;
    app.selectedCards = new Set();
    app.bidDraft = null;
  }

  if (view.phase === 'lobby') {
    clearRevealTimers();
    hideOverlay();
    app.overlayKey = '';
    showScreen('lobby');
    renderLobby(view);
    return;
  }
  showScreen('game');
  renderGame(view);
  renderOverlay(view);
  maybeScrollDockIntoView(view);
}

// ---------------------------------------------------------------------------
// 大厅渲染
// ---------------------------------------------------------------------------

function currentInviteLink() {
  const room = app.session?.room || '';
  const brokerIndex = app.session?.brokerIndex ?? 0;
  return room ? buildInviteLink(room, brokerIndex) : '';
}

function renderLobby(view) {
  if (!view || view.phase !== 'lobby') return;
  const room = app.session?.room || '';
  const isHost = app.role === 'host';
  const broker = BROKERS[app.session?.brokerIndex ?? 0];

  const codeEl = $('#lobby-room-code');
  if (codeEl) codeEl.textContent = room;
  const linkInput = $('#lobby-invite-link');
  if (linkInput && document.activeElement !== linkInput) linkInput.value = currentInviteLink();

  const channelDot = $('#lobby-channel-dot');
  const channelText = $('#lobby-channel-text');
  if (channelDot && channelText) {
    if (app.netStatus === 'online') {
      channelDot.classList.remove('is-warn');
      channelText.textContent = isHost ? `联机通道在线 · ${broker?.name || '公共通道'}` : '已连上房主的牌桌';
    } else if (app.netStatus === 'reconnecting' || app.netStatus === 'offline') {
      channelDot.classList.add('is-warn');
      channelText.textContent = '联机通道重连中…';
    } else {
      channelDot.classList.add('is-warn');
      channelText.textContent = '正在连接联机通道…';
    }
  }

  const full = view.seats.length >= view.maxPlayers;
  const remaining = view.maxPlayers - view.seats.length;
  const seatTitle = $('#lobby-seat-title');
  if (seatTitle) seatTitle.textContent = `${view.seats.length} / ${view.maxPlayers} 位`;
  const status = $('#lobby-status');
  if (status) status.textContent = full ? '坐满了，可以开局' : `还差 ${remaining} 位`;

  const seatsRoot = $('#lobby-seats');
  if (seatsRoot) {
    const occupied = view.seats.map((seat) => {
      const c = characterById(seat.charId);
      const tags = [];
      if (seat.id === view.hostId) tags.push('<span class="tag tag-host">房主</span>');
      if (seat.isViewer) tags.push('<span class="tag tag-me">你</span>');
      if (seat.isAI) tags.push('<span class="tag tag-ai">电脑</span>');
      if (!seat.isAI && seat.online === false) tags.push('<span class="tag tag-off">掉线</span>');
      const kick = isHost && seat.id !== view.hostId
        ? `<button type="button" class="seat-kick" data-kick="${escapeHtml(seat.id)}">${seat.isAI ? '移出' : '请出'}</button>`
        : '';
      return `<div class="lobby-seat ${seat.isViewer ? 'is-me' : ''} ${seat.online === false ? 'is-offline' : ''}">
        <div class="seat-avatar">${portraitSVG(seat.charId, 'idle')}</div>
        <div class="seat-main">
          <div class="seat-name-row">${escapeHtml(seat.name)} ${tags.join('')}</div>
          <div class="seat-char">${escapeHtml(c.title)} · ${escapeHtml(c.name)}${seat.isAI ? ' · 电脑托管' : ''}</div>
        </div>
        ${kick}
      </div>`;
    });
    const empties = [];
    for (let i = view.seats.length; i < view.maxPlayers; i++) {
      empties.push('<div class="lobby-seat is-empty"><span>空位 · 等一位有缘人</span></div>');
    }
    seatsRoot.innerHTML = occupied.join('') + empties.join('');
  }

  const hostControls = $('#lobby-host-controls');
  const guestNote = $('#lobby-guest-note');
  const startWrap = $('#lobby-start-wrap');
  if (isHost) {
    if (guestNote) { guestNote.hidden = true; guestNote.innerHTML = ''; }
    if (hostControls) {
      hostControls.hidden = false;
      hostControls.innerHTML = `
        <div class="lobby-control-row">
          <div class="lc-block">
            <span class="option-label">玩法</span>
            <div class="segmented">
              <button type="button" class="seg-btn ${view.mode === 'cards' ? 'is-active' : ''}" data-lobby-mode="cards"><b>暗牌 · 吹牛皮</b><small>扣牌叫数</small></button>
              <button type="button" class="seg-btn ${view.mode === 'dice' ? 'is-active' : ''}" data-lobby-mode="dice"><b>骰子 · 吹牛</b><small>摇盅叫点</small></button>
            </div>
          </div>
          <div class="lc-block is-count">
            <span class="option-label">人数</span>
            <div class="lc-count-line">
              <div class="count-stepper">
                <button type="button" data-lobby-count="-1" aria-label="减少一位玩家" ${view.maxPlayers <= 2 ? 'disabled' : ''}>−</button>
                <output aria-live="polite">${view.maxPlayers}</output>
                <button type="button" data-lobby-count="1" aria-label="增加一位玩家" ${view.maxPlayers >= 5 ? 'disabled' : ''}>+</button>
              </div>
              <span class="option-hint">${view.maxPlayers} 人局 · 2–5 人</span>
            </div>
          </div>
        </div>
        <div class="lobby-ai-row">
          <button type="button" class="btn btn-ghost btn-sm" data-lobby-ai="one" ${full ? 'disabled' : ''}>+ 补一位电脑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-lobby-ai="fill" ${full ? 'disabled' : ''}>补齐剩余座位</button>
        </div>`;
    }
    if (startWrap) {
      const online = app.netStatus === 'online';
      const disabled = !full || !online;
      startWrap.innerHTML = `
        <button type="button" class="btn btn-primary btn-xl btn-block" id="btn-lobby-start" ${disabled ? 'disabled' : ''}>${full ? `开始牌局 · ${MODE_NAMES[view.mode]}` : `开始牌局（还差 ${remaining} 位）`}</button>
        <p class="lobby-start-hint">${!online ? '联机通道重连中，恢复后即可开局。' : full ? '全员就位，开局后每人 3 条命。' : '还差人：把邀请链接发给朋友，或点「补齐剩余座位」让电脑入座。'}</p>`;
    }
  } else {
    if (hostControls) { hostControls.hidden = true; hostControls.innerHTML = ''; }
    if (guestNote) {
      guestNote.hidden = false;
      guestNote.innerHTML = `<b>你是客人。</b>当前是 ${MODE_NAMES[view.mode]} · ${view.maxPlayers} 人局。房主调好玩法、坐满后会开局，你这里会自动进入牌桌。也可以把邀请链接转给其他朋友。`;
    }
    if (startWrap) {
      startWrap.innerHTML = `<div class="lobby-start-hint">${full ? '座位已满，等房主点「开始牌局」…' : `还差 ${remaining} 位，等房主补人或朋友加入…`}</div>`;
    }
  }
}

// ---------------------------------------------------------------------------
// 牌桌渲染
// ---------------------------------------------------------------------------

function renderGame(view) {
  renderBrief(view);
  renderOpponents(view);
  renderCenter(view);
  renderDock(view);
  renderLog(view);
  updateHeader();
}

function turnInfo(view) {
  const mine = isMyTurn(view);
  const turnSeat = seatOf(view, view.turnSeat);
  const waitingGuest = app.role === 'guest' && app.hostNet !== 'alive';
  if (view.phase === 'roundOver') return { mine: false, text: '亮牌结算中…', sub: '' };
  if (view.phase === 'gameOver') return { mine: false, text: '牌局结束', sub: '' };
  if (mine) {
    if (waitingGuest) return { mine: true, text: '等待房主重连…', sub: '信号恢复后才能继续行动' };
    if (view.mode === 'cards' && view.mustRespond) {
      return { mine: true, text: '上家出完了！只能质疑或认栽', sub: '质疑对了上家罚酒，错了就是你喝' };
    }
    if (view.mode === 'cards') return { mine: true, text: '轮到你了：出牌或质疑', sub: '选 1–3 张扣下，或不信上家直接拍桌' };
    return { mine: true, text: '轮到你了：叫点或质疑', sub: '叫得比上一位更高，或者开盅' };
  }
  const name = turnSeat?.name || '对手';
  if (turnSeat && turnSeat.online === false) return { mine: false, text: `${name} 掉线了，电脑托管中…`, sub: '' };
  if (turnSeat?.isAI) return { mine: false, text: `${name} 正在琢磨…`, sub: '' };
  return { mine: false, text: `等 ${name} ${view.mode === 'cards' ? '出牌' : '叫点'}…`, sub: '' };
}

function renderBrief(view) {
  const root = $('#game-brief');
  if (!root) return;
  const room = app.session?.room || '';
  const info = turnInfo(view);
  const tip = view.mode === 'cards'
    ? '<b>暗牌提示：</b>每次扣 1–3 张，叫“场上共有几张目标牌”；小丑算万能牌。'
    : '<b>骰子提示：</b>1 点算万能；加注要加数量，或同数量叫更大点。';
  const roleNote = app.role === 'local'
    ? '单人对战 · 电脑不会偷看你的手牌。'
    : app.role === 'host' ? '你是房主，牌局托管在这台设备上。' : '牌局由房主托管，你只看到自己的暗牌。';
  root.innerHTML = `
    <div class="brief-top">
      <span class="pill pill-round">第 ${view.round} 轮</span>
      <span class="pill pill-mode">${MODE_SHORT[view.mode]}</span>
      ${room ? `<span class="pill pill-room">房号 ${escapeHtml(room)}</span>` : ''}
    </div>
    <div class="turn-banner ${info.mine ? 'is-mine' : ''}"><span class="tb-dot"></span><span>${escapeHtml(info.text)}</span></div>
    <p class="brief-note">${tip}<br>${roleNote}</p>`;
}

function seatCardHTML(view, seat) {
  const c = characterById(seat.charId);
  const expr = seatExpression(view, seat.id);
  const bubble = seatBubble(view, seat);
  const isTurn = view.phase === 'playing' && view.turnSeat === seat.id;
  const isLast = view.phase === 'playing' && (
    (view.mode === 'cards' && view.lastPlayer === seat.id) ||
    (view.mode === 'dice' && view.bid && view.bid.seatId === seat.id)
  );
  const dead = !seat.alive && view.phase !== 'gameOver';
  const sensor = seat.online === false && view.phase === 'playing';
  const cardsCount = view.mode === 'cards' ? (view.cards?.handCounts?.[seat.id] ?? 0) : (view.dice?.diceCounts?.[seat.id] ?? DICE_COUNT);
  const cls = [
    'seat-card', isTurn ? 'is-turn' : '', isLast ? 'is-last' : '', dead ? 'is-dead' : '',
    sensor ? 'is-offline' : '', seat.isViewer ? 'is-viewer' : ''
  ].filter(Boolean).join(' ');
  return `<div class="${cls}" data-seat="${escapeHtml(seat.id)}">
    ${bubble ? `<span class="seat-bubble">${escapeHtml(bubble)}</span>` : ''}
    <div class="seat-portrait">${portraitSVG(seat.charId, expr)}</div>
    <div class="seat-name-row"><span class="seat-name">${escapeHtml(seat.name)}</span>${seat.isViewer ? '<span class="tag tag-me">你</span>' : ''}</div>
    <div class="seat-meta">${escapeHtml(c.title)}</div>
    <div class="seat-lives-row">${livesPips(seat.lives, seat.maxLives || START_LIVES)}${seat.alive ? `<span class="seat-count-badge">${view.mode === 'cards' ? '手牌' : '骰子'} <b>${cardsCount}</b></span>` : '<span class="seat-count-badge">已出局</span>'}</div>
  </div>`;
}

function renderOpponents(view) {
  const root = $('#opponents-row');
  if (!root) return;
  const others = view.seats.filter((s) => s.id !== view.viewerId);
  root.innerHTML = others.map((s) => seatCardHTML(view, s)).join('');
  // 窄屏横向滚动时，把当前行动者滑到可见区域
  const row = root;
  if (row.scrollWidth > row.clientWidth + 4) {
    const active = $('.seat-card.is-turn', row);
    if (active) {
      const targetLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
      row.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }
}

function renderCenter(view) {
  const root = $('#table-center');
  const ribbon = $('#table-ribbon');
  if (!root) return;
  const info = turnInfo(view);
  if (ribbon) {
    ribbon.className = `table-ribbon ${info.mine && view.phase === 'playing' ? 'is-mine' : ''}`;
    ribbon.textContent = view.phase === 'playing' ? info.text : view.phase === 'roundOver' ? '亮牌验真中…' : '牌局结束';
  }
  if (view.mode === 'cards') {
    const target = view.target || view.cards?.target || 'crown';
    const meta = CARD_META[target];
    const hasClaim = view.currentClaim > 0;
    const last = view.lastPlayer ? seatOf(view, view.lastPlayer) : null;
    let pilesHTML;
    const table = view.cards?.table || [];
    if (!table.length) {
      pilesHTML = `<div class="table-piles is-empty">桌面还空着，第一手牌等你落下。</div>`;
    } else {
      const shown = table.slice(-6);
      const more = table.length - shown.length;
      pilesHTML = `<div class="table-piles">
        ${more > 0 ? `<span class="pile-more">前面还有 ${more} 手…</span>` : ''}
        ${shown.map((entry) => {
          const s = seatOf(view, entry.seatId);
          const backs = Array.from({ length: entry.count }, () => '<i></i>').join('');
          return `<div class="pile-chip" title="第 ${entry.cumulative} 张叫牌">
            <span class="pile-cards">${backs}</span>
            <span class="pile-text"><b>${escapeHtml(s?.name || '酒客')}</b><span>共叫 ${entry.cumulative} 张</span></span>
          </div>`;
        }).join('')}
      </div>`;
    }
    root.innerHTML = `
      <div class="center-grid">
        <div class="target-plaque">
          <div class="target-card-wrap">${cardInner(target)}</div>
          <div class="target-info">
            <small>本轮目标牌</small>
            <strong>${meta.name}</strong>
            <span>只有「${meta.name}」和「小丑」算真牌</span>
          </div>
        </div>
        <div class="claim-plaque ${hasClaim ? '' : 'is-empty'}">
          <span class="plaque-label">当前叫牌 · 全场暗牌合计</span>
          ${hasClaim ? `
            <div class="claim-big"><b>${view.currentClaim}</b><span class="claim-unit">张「${meta.name}」</span></div>
            <p class="claim-by">${escapeHtml(last?.name || '上家')} 叫的 · 再扣牌就继续往上加</p>` : `
            <div class="claim-big"><b>—</b><span class="claim-unit">还没人叫牌</span></div>
            <p class="claim-by">第一家先扣 1–3 张暗牌，定个调子</p>`}
        </div>
      </div>
      ${pilesHTML}
      <div class="center-chips">
        <span class="info-chip">牌堆 40 张：目标牌 <b>12</b> · 小丑 <b>4</b></span>
        <span class="info-chip">每人起手 <b>5</b> 张 · 小丑算万能</span>
      </div>`;
    return;
  }

  // 骰子局
  const bid = view.bid || view.dice?.bid || null;
  const aliveCount = view.seats.filter((s) => s.alive).length;
  const totalDice = aliveCount * DICE_COUNT;
  const bidder = bid ? seatOf(view, bid.seatId) : null;
  const bidDie = bid ? `<span class="die claim-die ${bid.face === 1 || bid.face === 4 ? 'is-red' : ''}" aria-hidden="true">${dieSvg(bid.face)}</span>` : '';
  root.innerHTML = `
    <div class="center-grid">
      <div class="target-plaque">
        <div class="mini-die-wrap">${dieHTML(1)}</div>
        <div class="target-info">
          <small>万能点</small>
          <strong>1 点</strong>
          <span>1 点可以顶替任何点数</span>
        </div>
      </div>
      <div class="claim-plaque ${bid ? '' : 'is-empty'}">
        <span class="plaque-label">当前叫点 · 全场至少有</span>
        ${bid ? `
          <div class="claim-big"><b>${bid.qty}</b><span class="claim-unit">个</span>${bidDie}<span class="claim-unit">${bid.face} 点</span></div>
          <p class="claim-by">${escapeHtml(bidder?.name || '上家')} 叫的 · 下一位得叫得更高，或者开盅质疑</p>` : `
          <div class="claim-big"><b>—</b><span class="claim-unit">还没人叫点</span></div>
          <p class="claim-by">第一家先叫至少 2 个，点数从 2–6 里选</p>`}
      </div>
    </div>
    <div class="center-chips">
      <span class="info-chip">全场共 <b>${totalDice}</b> 颗骰子</span>
      <span class="info-chip">每人 <b>${DICE_COUNT}</b> 颗 · 1 点 = 万能</span>
      <span class="info-chip">叫点只能越叫越高</span>
    </div>`;
}

function renderLog(view) {
  const root = $('#game-log');
  if (!root) return;
  const logs = view.log || [];
  root.innerHTML = logs.map((item) => `
    <li class="log-item is-${escapeHtml(item.tone || 'info')}">
      <span class="log-round">${item.round ? `R${item.round}` : '·'}</span>
      <span>${escapeHtml(item.text)}</span>
    </li>`).join('') || '<li class="log-item"><span>酒馆里静悄悄的…</span></li>';
  root.scrollTop = 0;
}

function computeBidLimits(view) {
  const bid = view?.dice?.bid || view?.bid || null;
  const totalDice = (view?.seats || []).filter((s) => s.alive).length * DICE_COUNT;
  const minQty = bid ? bid.qty : 2;
  const canRaise = !(bid && bid.qty >= totalDice && bid.face >= 6);
  return { bid, totalDice, minQty, canRaise };
}

function normalizeBidDraft(view, draft) {
  const { bid, totalDice, minQty } = computeBidLimits(view);
  let qty = Number(draft?.qty);
  let face = Number(draft?.face);
  if (!Number.isInteger(qty)) qty = bid ? Math.min(totalDice, bid.qty + 1) : 2;
  qty = clamp(qty, minQty, totalDice);
  let minFace = bid && qty === bid.qty ? bid.face + 1 : 2;
  if (minFace > 6) {
    if (qty < totalDice) { qty += 1; minFace = 2; }
    else minFace = 7;
  }
  if (!Number.isInteger(face)) {
    const myDice = view?.dice?.myDice || [];
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const v of myDice) if (v >= 2) counts[v]++;
    let best = 2;
    for (let f = 3; f <= 6; f++) if (counts[f] > counts[best]) best = f;
    face = counts[best] > 0 ? best : 2;
  }
  if (minFace <= 6) face = clamp(face, minFace, 6);
  else face = 2;
  return { qty, face };
}

function getBidDraft(view) {
  const normalized = normalizeBidDraft(view, app.bidDraft);
  if (!app.bidDraft || app.bidDraft.qty !== normalized.qty || app.bidDraft.face !== normalized.face) {
    app.bidDraft = normalized;
  }
  return normalized;
}

function handZoneHTML(view, my) {
  const alive = Boolean(my && my.alive) && view.phase === 'playing';
  if (!alive) {
    return `<div class="hand-zone">
      <div class="hand-head"><span>${view.mode === 'cards' ? '你的手牌' : '你的骰子'}</span></div>
      <div class="hand-empty">${my && !my.alive ? '你已出局，端着酒杯看戏吧。' : '本轮已结束，等下一轮重新发牌。'}</div>
    </div>`;
  }
  if (view.mode === 'cards') {
    const hand = view.cards?.myHand || [];
    const playable = isMyTurn(view) && !view.mustRespond && canActNow() && !app.pending;
    const target = view.target || view.cards?.target;
    // 清理上一轮或上家出完后残留的选择
    for (const idx of [...app.selectedCards]) if (idx >= hand.length) app.selectedCards.delete(idx);
    const selectedCount = app.selectedCards.size;
    const cards = hand.map((type, i) => {
      const selected = app.selectedCards.has(i);
      const isTrue = type === target || type === 'joker';
      const truth = selected && target
        ? `<span class="pc-truth ${isTrue ? 'is-true' : 'is-false'}">${type === 'joker' ? '万能' : isTrue ? '真牌' : '假牌'}</span>` : '';
      const aria = `${CARD_META[type].name}${selected ? '，已选中' : ''}${playable ? '，点击' + (selected ? '取消选中' : '选中') : ''}`;
      return `<button type="button" class="hand-card ${selected ? 'is-selected' : ''} ${playable ? 'is-playable' : ''}" data-card-index="${i}" aria-pressed="${selected}" aria-label="${aria}" title="${CARD_META[type].name}" ${playable ? '' : 'disabled'}>${cardInner(type)}${truth}</button>`;
    }).join('');
    return `<div class="hand-zone">
      <div class="hand-head">
        <span>你的手牌${selectedCount ? ` · 已选 ${selectedCount}/3` : ''}</span>
        <span class="hand-sub">${hand.length} 张 · 只有你能看到</span>
      </div>
      <div class="my-hand">${cards}</div>
    </div>`;
  }
  // 骰子局：自己的骰子
  const myDice = view.dice?.myDice || [];
  if (!myDice.length) {
    return `<div class="hand-zone"><div class="hand-head"><span>你的骰子</span></div><div class="hand-empty">这一轮没有骰子。</div></div>`;
  }
  const draft = getBidDraft(view);
  const active = canActNow() && !app.pending;
  const tray = myDice.map((v) => {
    const match = v === draft.face || v === 1;
    return dieHTML(v, { cls: `${match ? 'is-match' : ''} ${v === 1 ? 'is-wild' : ''}` });
  }).join('');
  void active;
  const ownMatches = myDice.filter((v) => v === draft.face || v === 1).length;
  return `<div class="hand-zone">
    <div class="hand-head"><span>你的骰子</span><span class="hand-sub">${myDice.length} 颗 · 只有你能看到</span></div>
    <div class="dice-tray">${tray}</div>
    <p class="dice-helper">按你想叫的 <b>${draft.face} 点</b> 算：你手里有 <b>${ownMatches}</b> 个（含 1 点万能）</p>
  </div>`;
}

function actionZoneHTML(view, my) {
  if (!my) return '<div class="out-box"><b>旁观中</b>等待下一轮开始。</div>';
  if (view.phase !== 'playing') {
    return `<div class="waiting-box"><span>${view.phase === 'roundOver' ? '亮牌验算中，结果马上揭晓…' : '牌局结束，等待结算…'}</span></div>`;
  }
  if (!my.alive) {
    return `<div class="out-box"><b>你出局了</b>端着酒杯看戏吧，下一局再杀回来。</div>`;
  }
  if (app.role === 'guest' && app.hostNet !== 'alive') {
    return `<div class="waiting-box is-pending"><span class="thinking-dots"><i></i><i></i><i></i></span><span>${app.hostNet === 'lost' ? '房主好像离开了，暂时无法行动。' : '房主信号中断，正在等重连…'}</span></div>`;
  }
  if (app.role === 'guest' && app.pending) {
    return `<div class="waiting-box is-pending"><span class="thinking-dots"><i></i><i></i><i></i></span><span>正在把操作递给房主…</span></div>`;
  }
  if (!isMyTurn(view)) {
    const turnSeat = seatOf(view, view.turnSeat);
    const name = escapeHtml(turnSeat?.name || '对手');
    let text;
    if (turnSeat?.online === false) text = `<b>${name}</b> 掉线了，电脑正在托管他的回合<span class="thinking-dots"><i></i><i></i><i></i></span>`;
    else if (turnSeat?.isAI) text = `<b>${name}</b> 正在琢磨怎么圆这个谎<span class="thinking-dots"><i></i><i></i><i></i></span>`;
    else text = `等 <b>${name}</b> ${view.mode === 'cards' ? '出牌或质疑' : '叫点或质疑'}<span class="thinking-dots"><i></i><i></i><i></i></span>`;
    return `<div class="waiting-box">
        <div class="wait-portrait">${portraitSVG(turnSeat?.charId || 'morris', seatExpression(view, view.turnSeat))}</div>
        <span>${text}</span>
      </div>
      <p class="prompt-box">${view.mode === 'cards' ? '先看看自己的手牌。轮到你时，选牌按钮会亮起来。' : '先看看自己的骰子。轮到你时，可以加注或开盅。'}</p>`;
  }

  if (view.mode === 'cards') {
    const target = view.target || view.cards?.target || 'crown';
    const meta = CARD_META[target];
    const hand = view.cards?.myHand || [];
    if (view.mustRespond) {
      return `
        <div class="prompt-box is-warn"><b>上家把牌出完了！</b>你只能二选一：质疑，翻开全部暗牌验真假；或者认栽，直接喝下这杯罚酒。</div>
        <div class="action-buttons">
          <button type="button" class="btn btn-danger btn-action" data-dock-action="challenge"><span>质疑！翻开全部暗牌</span></button>
          <button type="button" class="btn btn-ghost btn-action" data-dock-action="fold"><span>认栽 · 喝下这杯罚酒</span></button>
        </div>`;
    }
    const n = app.selectedCards.size;
    let trueCount = 0;
    for (const idx of app.selectedCards) {
      const t = hand[idx];
      if (t === target || t === 'joker') trueCount++;
    }
    const falseCount = n - trueCount;
    const prompt = n === 0
      ? `<b>选 1–3 张暗牌</b>扣下，然后吹“场上共有几张「${meta.name}」”。真假由翻牌决定，嘴硬没用。`
      : falseCount === 0
        ? `你选了 <b>${n}</b> 张，<b>全是真牌</b>（目标牌或小丑）。稳，但小心对手不信。`
        : `你选了 <b>${n}</b> 张：<b>${trueCount}</b> 张算真牌、<b>${falseCount}</b> 张是吹牛。被翻出来就要喝罚酒。`;
    const nextClaim = view.currentClaim + n;
    const playLabel = n > 0
      ? `扣下 ${n} 张 · 叫共 ${nextClaim} 张「${meta.name}」`
      : `先选 1–3 张暗牌`;
    const canChallenge = (view.cards?.table?.length || 0) > 0;
    const challengeLabel = view.mustRespond ? '质疑' : '质疑！翻开他的暗牌';
    return `
      <div class="prompt-box ${n > 0 && falseCount > 0 ? 'is-warn' : ''}">${prompt}</div>
      <div class="action-buttons">
        <button type="button" class="btn btn-primary btn-action" data-dock-action="play" ${n === 0 ? 'disabled' : ''}><span>${playLabel}</span></button>
        ${canChallenge ? `<button type="button" class="btn btn-outline-danger btn-action" data-dock-action="challenge"><span>${challengeLabel}</span></button>` : ''}
      </div>`;
  }

  // 骰子局
  const limits = computeBidLimits(view);
  const draft = getBidDraft(view);
  const { bid, totalDice, minQty, canRaise } = limits;
  const faceDisabled = (f) => Boolean(bid && draft.qty === bid.qty && f <= bid.face);
  const minusDisabled = draft.qty <= minQty;
  const plusDisabled = draft.qty >= totalDice;
  const faces = [2, 3, 4, 5, 6].map((f) => `
    <button type="button" class="face-btn ${draft.face === f ? 'is-active' : ''}" data-face="${f}" aria-pressed="${draft.face === f}" aria-label="叫 ${f} 点" ${faceDisabled(f) ? 'disabled' : ''}>
      ${dieHTML(f)}
      <span>${f} 点</span>
    </button>`).join('');
  const prompt = bid
    ? `<b>加注规则：</b>数量要更多，或数量相同但点数更大。1 点算万能。${canRaise ? '' : '已经叫到顶了，只能开盅质疑。'}`
    : `<b>你先叫点。</b>至少叫 2 个，点数从 2–6 里选；之后每位玩家都得叫得更高，或者开盅质疑。`;
  const bidBtnLabel = canRaise ? `叫 ${draft.qty} 个 ${draft.face} 点` : '没有更高的叫法了';
  return `
    <div class="prompt-box">${prompt}</div>
    <div class="bid-panel">
      <div class="bid-row">
        <span class="bid-label">叫点数量</span>
        <div class="bid-qty-stepper">
          <button type="button" data-dock-action="bid-minus" aria-label="减少叫点数量" ${minusDisabled ? 'disabled' : ''}>−</button>
          <output aria-live="polite">${draft.qty}</output>
          <button type="button" data-dock-action="bid-plus" aria-label="增加叫点数量" ${plusDisabled ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div>
        <span class="face-label">叫几点（至少 <b>${draft.qty}</b> 个）</span>
        <div class="face-grid">${faces}</div>
      </div>
    </div>
    <div class="action-buttons">
      <button type="button" class="btn btn-primary btn-action" data-dock-action="bid" ${canRaise ? '' : 'disabled'}><span>${bidBtnLabel}</span></button>
      ${bid ? `<button type="button" class="btn ${canRaise ? 'btn-outline-danger' : 'btn-danger'} btn-action" data-dock-action="challenge"><span>质疑！开盅验点</span></button>` : ''}
    </div>`;
}

function renderDock(view) {
  const root = $('#player-dock');
  if (!root) return;
  const my = mySeat(view);
  const char = characterById(my?.charId || 'morris');
  const expr = my ? seatExpression(view, my.id) : 'idle';
  const mineTurn = isMyTurn(view);
  const chip = !my ? '' : !my.alive
    ? '<span class="dock-turn-chip is-out">已出局</span>'
    : mineTurn ? '<span class="dock-turn-chip is-mine">该你了</span>'
      : `<span class="dock-turn-chip">${view.phase === 'playing' ? '等待中' : ''}</span>`;
  root.innerHTML = `
    <div class="dock-head">
      <div class="my-portrait">${portraitSVG(my?.charId || 'morris', expr)}</div>
      <div class="my-meta">
        <div class="my-name-row"><span class="my-name">${escapeHtml(my?.name || '旁观者')}</span>${my ? '<span class="tag tag-me">你</span>' : ''}</div>
        <div class="my-char">${escapeHtml(char.title)} · ${escapeHtml(char.name)}</div>
        <div class="my-lives">${livesPips(my?.lives ?? 0, my?.maxLives || START_LIVES)}<span>${my ? `${my.lives} 条命` : ''}</span></div>
      </div>
      ${chip}
    </div>
    ${handZoneHTML(view, my)}
    <div class="action-zone">${actionZoneHTML(view, my)}</div>`;
}

// ---------------------------------------------------------------------------
// 亮牌 / 终局遮罩
// ---------------------------------------------------------------------------

function clearRevealTimers() {
  for (const t of app.revealTimers) clearTimeout(t);
  app.revealTimers = [];
}

function hideOverlay() {
  const root = $('#overlay-root');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
  delete root.dataset.overlay;
}

function overlayProgressBar() {
  return `<div class="reveal-progress">
      <div class="reveal-progress-label"><span>${app.role === 'guest' ? '等待房主继续' : '马上进入下一轮'}</span><span>约 ${Math.round(REVEAL_AUTO_MS / 1000)} 秒后自动继续</span></div>
      <div class="progress-track"><i></i></div>
    </div>`;
}

function buildRevealHTML(view) {
  const r = view.reveal;
  if (!r) return '';
  const kind = r.folded ? 'fold' : (r.truthful ? 'truth' : 'lie');
  const kicker = r.mode === 'cards' ? `第 ${view.round} 轮 · 暗牌亮牌验真` : `第 ${view.round} 轮 · 骰盅揭晓`;
  const isControllerRole = isController();

  let stage = '';
  let cardSoundCount = 0;
  if (r.mode === 'cards') {
    let index = 0;
    const piles = r.table.map((entry) => {
      const s = seatOf(view, entry.seatId);
      const anyFake = entry.cards.some((c) => !c.good);
      const cards = entry.cards.map((card) => {
        const delay = 280 + index * 105;
        index++;
        const markClass = card.type === 'joker' ? 'is-wild' : card.good ? 'is-true' : 'is-false';
        const markText = card.type === 'joker' ? '万能' : card.good ? '真牌' : '假牌';
        return `<div class="flip-wrap"><div class="flip-card" style="--d:${delay}ms">
          <div class="flip-face flip-back"></div>
          <div class="flip-face flip-front">${cardInner(card.type)}<span class="truth-mark ${markClass}">${markText}</span></div>
        </div></div>`;
      }).join('');
      return `<div class="reveal-pile ${anyFake ? 'is-fake' : 'is-good'}">
        <div class="reveal-pile-head">
          <span class="mini-avatar">${portraitSVG(s?.charId || 'morris', 'idle')}</span>
          <b>${escapeHtml(s?.name || '酒客')}</b><span>·</span><span class="pile-claim">共叫 ${entry.cumulative} 张</span>
        </div>
        <div class="reveal-cards">${cards}</div>
      </div>`;
    }).join('');
    cardSoundCount = index;
    const op = r.truthful ? '≥' : '<';
    stage = `
      <div class="reveal-piles">${piles}</div>
      <div class="reveal-summary">
        <span class="sum-pill ${r.truthful ? 'is-ok' : 'is-bad'}">实际 <b>${r.actual}</b> 张（目标牌 + 小丑）</span>
        <span class="sum-op">${op}</span>
        <span class="sum-pill">叫了 <b>${r.claim}</b> 张</span>
      </div>`;
    void kicker;
  } else {
    let index = 0;
    const groups = view.seats.filter((s) => r.cups && r.cups[s.id]).map((s) => {
      const dice = r.cups[s.id];
      const diceHTML = dice.map((v) => {
        const delay = 260 + index * 46;
        index++;
        const match = v === r.bid.face || v === 1;
        return dieHTML(v, { cls: `die-pop ${match ? 'is-match' : 'is-muted'} ${v === 1 ? 'is-wild' : ''}`, delay });
      }).join('');
      const isBidder = s.id === r.bid.seatId;
      return `<div class="dice-group ${isBidder ? 'is-bidder' : ''}">
        <div class="dg-avatar">${portraitSVG(s.charId, seatExpression(view, s.id))}</div>
        <div class="dg-main">
          <div class="dg-name">${escapeHtml(s.name)} ${isBidder ? '<small>叫点者</small>' : s.id === r.challengerId ? '<small>质疑方</small>' : '<small>其他玩家</small>'}</div>
          <div class="dg-dice">${diceHTML}</div>
        </div>
      </div>`;
    }).join('');
    cardSoundCount = Math.min(index, 14);
    const op = r.truthful ? '≥' : '<';
    stage = `
      <div class="dice-groups">${groups}</div>
      <div class="dg-legend">
        <span><i class="legend-swatch is-match"></i>计入点数（${r.bid.face} 点或 1 点）</span>
        <span><i class="legend-swatch is-muted"></i>不计入</span>
        <span>1 点 = 万能</span>
      </div>
      <div class="reveal-summary">
        <span class="sum-pill ${r.truthful ? 'is-ok' : 'is-bad'}">实际 <b>${r.actual}</b> 个 ${r.bid.face} 点（含 1 点）</span>
        <span class="sum-op">${op}</span>
        <span class="sum-pill">叫了 <b>${r.bid.qty}</b> 个</span>
      </div>`;
  }

  let winnerId;
  if (r.mode === 'cards') winnerId = r.folded ? r.claimantId : (r.truthful ? r.claimantId : r.challengerId);
  else winnerId = r.truthful ? r.bidderId : r.challengerId;
  const loserSeat = seatOf(view, r.loserId);
  const winnerSeat = seatOf(view, winnerId);
  const winnerChar = characterById(winnerSeat?.charId || 'morris');
  const loserChar = characterById(loserSeat?.charId || 'morris');
  const loserExpr = r.eliminated ? 'defeated' : (r.folded || r.truthful ? 'angry' : 'shocked');
  const winnerExpr = r.championId === winnerId ? 'happy' : 'smug';
  const champ = r.championId ? seatOf(view, r.championId) : null;

  const nextLabel = r.championId ? '加冕今晚赢家' : '下一轮';
  const foot = isControllerRole
    ? `${overlayProgressBar()}<button type="button" class="btn btn-primary" data-overlay-action="next">${nextLabel} →</button>`
    : `${overlayProgressBar()}`;

  return `<div class="reveal-panel" data-kind="${kind}" role="dialog" aria-modal="true" aria-label="${escapeHtml(r.title)}">
    <div class="reveal-head">
      <span class="reveal-kicker">${kicker}</span>
      <h2 class="reveal-title">${escapeHtml(r.title)}</h2>
      <p class="reveal-detail">${escapeHtml(r.detail)}</p>
    </div>
    <div class="reveal-stage">${stage}</div>
    <div class="verdict-row">
      <div class="verdict-side is-winner">
        <div class="verdict-portrait">${portraitSVG(winnerChar.id, winnerExpr)}</div>
        <div class="verdict-info">
          <small>这一轮占上风</small>
          <b>${escapeHtml(winnerSeat?.name || '酒客')}</b>
          <span>${r.championId === winnerId ? '撑到了最后，今晚的赢家' : r.folded ? '没被质疑，白赚一杯' : r.truthful ? '质疑失败，但对方说的是真话' : '一眼看穿牛皮，逃过罚酒'}</span>
        </div>
      </div>
      <div class="verdict-vs">VS</div>
      <div class="verdict-side is-loser">
        <div class="verdict-portrait">${portraitSVG(loserChar.id, loserExpr)}</div>
        <div class="verdict-info">
          <small>罚酒一杯</small>
          <b>${escapeHtml(loserSeat?.name || '酒客')}</b>
          <span>${r.eliminated ? '<b>命喝光了，出局！</b>' : `扣 1 条命，还剩 <b>${r.loserLives}</b> 条`}</span>
        </div>
      </div>
    </div>
    ${champ ? `<p class="champion-note">全场只剩 ${escapeHtml(champ.name)} 还端着酒杯，准备加冕。</p>` : ''}
    <div class="reveal-foot">${foot}</div>
  </div>`;
}

function playRevealSounds(view, count) {
  clearRevealTimers();
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = view.reveal;
  if (!r) return;
  app.revealTimers.push(setTimeout(() => sound.play('challenge'), 40));
  const base = reduce ? 80 : 300;
  const step = reduce ? 0 : (r.mode === 'cards' ? 108 : 46);
  const n = Math.min(count, 15);
  for (let i = 0; i < n; i++) {
    app.revealTimers.push(setTimeout(() => sound.play(r.mode === 'cards' ? 'flip' : 'tick'), base + i * step));
  }
  const resultAt = base + n * step + 300;
  app.revealTimers.push(setTimeout(() => {
    if (r.folded) sound.play('revealTrue');
    else if (!r.truthful) sound.play('revealLiar');
    else sound.play('revealTrue');
    sound.play('loseLife');
    if (r.eliminated) app.revealTimers.push(setTimeout(() => sound.play('eliminated'), 380));
  }, resultAt));
  if (r.championId && view.viewerId === r.championId) {
    app.revealTimers.push(setTimeout(() => sound.play('win'), resultAt + 650));
  }
}

function buildGameOverHTML(view) {
  const winner = seatOf(view, view.winnerId);
  const wc = characterById(winner?.charId || 'morris');
  const wins = view.stats?.wins?.[view.winnerId] || 0;
  const challenges = view.stats?.challenges?.[view.winnerId] || 0;
  const viewerIsWinner = view.winnerId === view.viewerId;
  const roster = view.seats.map((s) => {
    const isWinner = s.id === view.winnerId;
    const c = characterById(s.charId);
    const result = isWinner ? `赢家 · 赢下 ${wins} 轮` : s.alive ? `还剩 ${s.lives} 条命` : '出局';
    return `<div class="go-seat ${isWinner ? 'is-winner' : ''}">
      <div class="go-avatar">${portraitSVG(s.charId, isWinner ? 'happy' : 'defeated')}</div>
      <span class="go-name">${escapeHtml(s.name)} <small style="color:var(--faint);font-weight:500">${escapeHtml(c.title)}${s.isViewer ? ' · 你' : ''}</small></span>
      <span class="go-result">${result}</span>
    </div>`;
  }).join('');

  let actions = '';
  if (app.role === 'host') {
    actions = `<button type="button" class="btn btn-primary" data-overlay-action="rematch">再来一局 · 原班人马</button>
      <button type="button" class="btn btn-ghost" data-overlay-action="lobby">回到大厅调玩法</button>`;
  } else if (app.role === 'local') {
    actions = `<button type="button" class="btn btn-primary" data-overlay-action="rematch">再来一局</button>
      <button type="button" class="btn btn-ghost" data-overlay-action="new-setup">换个玩法</button>`;
  } else {
    actions = `<button type="button" class="btn btn-primary" data-overlay-action="wait-host" disabled>等房主再开一局…</button>
      <button type="button" class="btn btn-ghost" data-overlay-action="leave-room">离开房间</button>`;
  }
  const sub = viewerIsWinner
    ? '嘴上全是破绽，桌上全是演技。今晚的罚酒都进了别人肚子。'
    : `${escapeHtml(wc.name)}（${escapeHtml(wc.title)}）笑到了最后。${app.role === 'guest' ? '等房主再开一局，或者先撤。' : '不服？再来一局把场子找回来。'}`;

  return `<div class="gameover-panel" role="dialog" aria-modal="true" aria-label="牌局结算">
    <div class="go-rays"><div class="go-portrait">${portraitSVG(wc.id, 'happy')}</div></div>
    <div class="go-kicker">今晚的清醒者</div>
    <h2 class="go-title"><b>${escapeHtml(winner?.name || '酒客')}</b> 赢下这一摊</h2>
    <p class="go-sub">${sub}</p>
    <div class="go-stats">
      <div class="go-stat"><b>${view.round}</b><span>对局轮数</span></div>
      <div class="go-stat"><b>${wins}</b><span>赢家拿下轮数</span></div>
      <div class="go-stat"><b>${challenges}</b><span>赢家质疑次数</span></div>
    </div>
    <div class="go-roster">${roster}</div>
    <div class="go-actions">${actions}</div>
    ${app.role === 'guest' ? '<p class="go-wait">页面会自动同步房主的下一步：再来一局或回大厅。</p>' : ''}
  </div>`;
}

function renderOverlay(view) {
  const root = $('#overlay-root');
  if (!root) return;
  let type = null;
  let key = '';
  if (view.phase === 'roundOver' && view.reveal) {
    type = 'reveal';
    key = `reveal:${view.round}:${view.reveal.loserId}:${view.reveal.claim || view.reveal.bid?.qty || 0}:${view.reveal.folded ? 'f' : 'c'}`;
  } else if (view.phase === 'gameOver') {
    type = 'gameover';
    key = `over:${view.round}:${view.winnerId}`;
  }
  if (!type) {
    if (app.overlayKey) {
      clearRevealTimers();
      app.overlayKey = '';
      hideOverlay();
    }
    return;
  }
  if (app.overlayKey === key && root.dataset.overlay === type) return;

  clearRevealTimers();
  app.overlayKey = key;
  root.dataset.overlay = type;
  root.hidden = false;
  if (type === 'reveal') {
    root.innerHTML = buildRevealHTML(view);
    const r = view.reveal;
    const count = r.mode === 'cards'
      ? r.table.reduce((n, entry) => n + entry.cards.length, 0)
      : view.seats.filter((s) => r.cups && r.cups[s.id]).length * 5;
    playRevealSounds(view, count);
  } else {
    root.innerHTML = buildGameOverHTML(view);
    const won = view.winnerId === view.viewerId;
    setTimeout(() => sound.play(won ? 'win' : 'lose'), 260);
  }
  // 把焦点交给主操作按钮，键盘用户可直接回车继续
  const primary = $('[data-overlay-action="next"], [data-overlay-action="rematch"]', root);
  if (primary) {
    try { primary.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}

function handleOverlayClick(event) {
  const btn = event.target.closest('[data-overlay-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.overlayAction;
  if (action === 'next') {
    if (!app.session) return;
    btn.disabled = true;
    const res = app.session.advance(true);
    if (res && res.ok === false) {
      btn.disabled = false;
      toast(res.error || '现在还不能继续', 'error');
    }
    return;
  }
  if (action === 'rematch') {
    if (!app.session || app.role === 'guest') return;
    btn.disabled = true;
    const res = app.session.rematch();
    if (res && res.ok === false) {
      btn.disabled = false;
      toast(res.error || '现在不能再来一局', 'error');
    }
    return;
  }
  if (action === 'lobby') {
    if (!app.session || app.role !== 'host') return;
    btn.disabled = true;
    const res = app.session.returnToLobby();
    if (res && res.ok === false) {
      btn.disabled = false;
      toast(res.error || '现在不能回大厅', 'error');
    }
    return;
  }
  if (action === 'new-setup') {
    exitSession({ skipServer: true, skipConfirm: true, keepEntry: true });
    return;
  }
  if (action === 'leave-room') {
    exitSession({ skipServer: true, skipConfirm: true, keepEntry: false });
  }
}

// ---------------------------------------------------------------------------
// 牌桌操作
// ---------------------------------------------------------------------------

function dispatchAction(action) {
  if (!app.session || !app.view) return;
  if (app.role === 'guest') {
    if (app.pending) return;
    if (app.hostNet !== 'alive') { toast('房主连接中断，先等信号恢复再操作。', 'error'); return; }
    app.pending = true;
    app.selectedCards.clear();
    const res = app.session.dispatch(action);
    if (res && res.ok === false) {
      app.pending = false;
      toast(res.error || '操作无效', 'error');
      renderDock(app.view);
      return;
    }
    if (app.pendingTimer) clearTimeout(app.pendingTimer);
    app.pendingTimer = setTimeout(() => {
      if (app.pending) {
        app.pending = false;
        app.pendingTimer = null;
        toast('房主那边还没回音，请再试一次。', 'error');
        if (app.view) renderDock(app.view);
      }
    }, 6000);
    renderDock(app.view);
    return;
  }
  const res = app.session.dispatch(action);
  if (res && res.ok === false) {
    toast(res.error || '这个操作不行', 'error');
  }
}

function toggleCard(index) {
  const view = app.view;
  if (!view || !isMyTurn(view) || view.mustRespond || !canActNow() || app.pending) return;
  const hand = view.cards?.myHand || [];
  if (!Number.isInteger(index) || index < 0 || index >= hand.length) return;
  if (app.selectedCards.has(index)) {
    app.selectedCards.delete(index);
    sound.play('click');
  } else {
    if (app.selectedCards.size >= 3) {
      toast('每次最多扣 3 张暗牌，先取消一张吧。', 'error', 2000);
      return;
    }
    app.selectedCards.add(index);
    sound.play('select');
  }
  renderDock(view);
}

function submitPlay() {
  const view = app.view;
  if (!view || !isMyTurn(view) || view.mustRespond) return;
  const n = app.selectedCards.size;
  if (n < 1) { toast('先选 1–3 张要扣下的牌。', 'error'); return; }
  if (n > 3) { toast('每次最多扣 3 张。', 'error'); return; }
  const indexes = [...app.selectedCards].sort((a, b) => a - b);
  dispatchAction({ type: 'play', indexes });
}

function submitBid() {
  const view = app.view;
  if (!view || !isMyTurn(view)) return;
  const { canRaise } = computeBidLimits(view);
  if (!canRaise) { toast('已经叫到顶了，只能质疑。', 'error'); return; }
  const draft = getBidDraft(view);
  dispatchAction({ type: 'bid', qty: draft.qty, face: draft.face });
}

function adjustBidQty(delta) {
  const view = app.view;
  if (!view || !isMyTurn(view) || !canActNow() || app.pending) return;
  const limits = computeBidLimits(view);
  const draft = getBidDraft(view);
  const qty = clamp(draft.qty + delta, limits.minQty, limits.totalDice);
  if (qty === draft.qty) return;
  app.bidDraft = normalizeBidDraft(view, { qty, face: draft.face });
  sound.play('click');
  renderDock(view);
}

function chooseBidFace(face) {
  const view = app.view;
  if (!view || !isMyTurn(view) || !canActNow() || app.pending) return;
  const limits = computeBidLimits(view);
  const draft = getBidDraft(view);
  if (limits.bid && draft.qty === limits.bid.qty && face <= limits.bid.face) return;
  app.bidDraft = normalizeBidDraft(view, { qty: draft.qty, face });
  sound.play('select');
  renderDock(view);
}

function handleDockClick(event) {
  const btn = event.target.closest('button');
  if (!btn || btn.disabled) return;
  const card = btn.closest('[data-card-index]');
  if (card) { toggleCard(Number(card.dataset.cardIndex)); return; }
  const faceBtn = btn.closest('[data-face]');
  if (faceBtn) { chooseBidFace(Number(faceBtn.dataset.face)); return; }
  const action = btn.dataset.dockAction;
  if (!action) return;
  if (action === 'play') submitPlay();
  else if (action === 'challenge') dispatchAction({ type: 'challenge' });
  else if (action === 'fold') dispatchAction({ type: 'fold' });
  else if (action === 'bid') submitBid();
  else if (action === 'bid-minus') adjustBidQty(-1);
  else if (action === 'bid-plus') adjustBidQty(1);
}

// ---------------------------------------------------------------------------
// 大厅操作
// ---------------------------------------------------------------------------

function copyText(text, okMessage) {
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { toast(okMessage, 'good'); return true; }
    } catch { /* ignore */ }
    toast('复制失败了，请手动选中文字复制。', 'error');
    return false;
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => toast(okMessage, 'good')).catch(fallback);
  } else {
    fallback();
  }
}

function handleLobbyClick(event) {
  const btn = event.target.closest('button');
  if (!btn || btn.disabled || !app.session) return;
  const view = app.view;
  if (!view) return;

  if (btn.id === 'btn-copy-invite') {
    copyText(currentInviteLink(), '邀请链接已复制，发给朋友就能入座');
    return;
  }
  if (btn.id === 'lobby-room-code') {
    copyText(app.session.room || '', `房间码已复制：${app.session.room || ''}`);
    return;
  }
  if (btn.id === 'btn-lobby-start') {
    const res = app.session.startGame();
    if (res && res.ok === false) toast(res.error || '现在还不能开局', 'error');
    return;
  }
  const kickId = btn.dataset.kick;
  if (kickId) {
    if (app.role !== 'host') return;
    const res = app.session.kick(kickId);
    if (res && res.ok === false) toast(res.error || '移出失败', 'error');
    else sound.play('click');
    return;
  }
  const mode = btn.dataset.lobbyMode;
  if (mode) {
    if (app.role !== 'host') return;
    const res = app.session.setMode(mode);
    if (res && res.ok === false) toast(res.error || '切换失败', 'error'); else sound.play('select');
    return;
  }
  const delta = Number(btn.dataset.lobbyCount || 0);
  if (delta) {
    if (app.role !== 'host') return;
    const res = app.session.setMaxPlayers(view.maxPlayers + delta);
    if (res && res.ok === false) toast(res.error || '人数改不了', 'error'); else sound.play('select');
    return;
  }
  const ai = btn.dataset.lobbyAi;
  if (ai) {
    if (app.role !== 'host') return;
    const res = ai === 'fill' ? app.session.fillAI() : app.session.addAI();
    if (res && res.ok === false) toast(res.error || '补位失败', 'error'); else sound.play('join');
  }
}

// ---------------------------------------------------------------------------
// 退出 / 清理
// ---------------------------------------------------------------------------

function exitSession({ skipServer = false, skipConfirm = false, keepEntry = true, fromServer = false } = {}) {
  const session = app.session;
  const role = app.role;
  const room = session?.room || null;
  clearRevealTimers();
  if (app.pendingTimer) { clearTimeout(app.pendingTimer); app.pendingTimer = null; }
  app.session = null;
  app.role = null;
  app.view = null;
  app.lastViewKey = '';
  app.overlayKey = '';
  app.pending = false;
  app.busy = false;
  app.joining = null;
  app.hostNet = 'alive';
  app.netStatus = 'local';
  app.selectedCards = new Set();
  app.bidDraft = null;
  hideOverlay();
  hideBanner();
  hideBoot();
  if (session && !skipServer) {
    try {
      if (role === 'host') session.endRoom();
      else if (role === 'guest') session.leave();
    } catch { /* ignore */ }
  } else if (session && role === 'guest') {
    try { session.leave(true); } catch { /* ignore */ }
  }
  void fromServer;
  if (role === 'guest' && room) removeRoomSession(room);
  clearUrlRoom();
  if (!keepEntry) app.entryMode = 'local';
  app.inviteFromLink = false;
  showScreen('landing');
  renderLanding();
  updateHeader();
}

function confirmDialog({ title, text, confirmLabel, cancelLabel = '先不退出', danger = false, onConfirm }) {
  app.modal = { type: 'confirm', title, text, confirmLabel, cancelLabel, danger, onConfirm };
  renderModal();
}

function handleExitClick() {
  if (app.screen === 'landing') return;
  const isHost = app.role === 'host';
  const isGuest = app.role === 'guest';
  const isLocal = app.role === 'local';

  if (app.screen === 'lobby') {
    if (isHost) {
      confirmDialog({
        title: '解散这个房间？',
        text: '解散后，已入座的朋友会被请出房间，线上房间无法恢复。',
        confirmLabel: '解散并返回首页', danger: true,
        onConfirm: () => exitSession({ skipServer: false, skipConfirm: true })
      });
    } else {
      confirmDialog({
        title: '离开这个房间？',
        text: '离开后座位会空出来，想再玩需要重新加入（或等房主发新链接）。',
        confirmLabel: '离开房间', danger: true,
        onConfirm: () => exitSession({ skipServer: false, skipConfirm: true, keepEntry: false })
      });
    }
    return;
  }
  if (isHost) {
    confirmDialog({
      title: '解散牌局并返回首页？',
      text: '牌局进度不会保留，房间里的朋友会被请出。',
      confirmLabel: '解散并退出', danger: true,
      onConfirm: () => exitSession({ skipServer: false, skipConfirm: true, keepEntry: false })
    });
  } else if (isGuest) {
    confirmDialog({
      title: '离开牌局？',
      text: '你的座位会交给电脑临时托管，这局就不能回到原座位了。',
      confirmLabel: '离开牌局', danger: true,
      onConfirm: () => exitSession({ skipServer: false, skipConfirm: true, keepEntry: false })
    });
  } else if (isLocal) {
    confirmDialog({
      title: '结束这一局？',
      text: '当前牌局进度不会保留。回到首页可以重新选角色、玩法和人数。',
      confirmLabel: '结束并返回首页', danger: true,
      onConfirm: () => exitSession({ skipServer: true, skipConfirm: true })
    });
  }
}

// ---------------------------------------------------------------------------
// 弹窗：规则 / 确认
// ---------------------------------------------------------------------------

const RULES_TABS = [
  { id: 'cards', label: '暗牌规则' },
  { id: 'dice', label: '骰子规则' },
  { id: 'online', label: '联机与操作' }
];

const RULES_HTML = {
  cards: `
    <h4>一句话玩法</h4>
    <p>扣下暗牌、吹出数量，不信就拍桌质疑。翻牌后谁的数字对不上，谁喝罚酒。</p>
    <div class="rule-callout"><b>牌堆：</b>40 张 = 王冠 12 · 匕首 12 · 毒药 12 · 小丑 4。每轮随机翻出一种「目标牌」，每人发 5 张；小丑是万能牌，永远算真牌。</div>
    <h4>轮到你时</h4>
    <ol>
      <li><b>扣牌：</b>选 1–3 张暗牌扣在桌上，必须把叫数往上加。例如上家叫“场上共 2 张王冠”，你扣 2 张后就叫“共 4 张王冠”。不要求你扣的牌真是目标牌——真假只看最后翻牌。</li>
      <li><b>质疑：</b>只要桌上已有牌，任何时候轮到你都可以质疑上家。把桌上<strong>全部暗牌</strong>翻开，统计「目标牌 + 小丑」的总张数。</li>
      <li>实际张数 ≥ 叫数 → <b>质疑者</b>不信真话，喝罚酒；实际张数 &lt; 叫数 → <b>叫牌者</b>吹牛被抓，喝罚酒。</li>
    </ol>
    <h4>上家出完牌了</h4>
    <p>如果上家扣完最后的手牌，你只能二选一：</p>
    <ul>
      <li><b>质疑：</b>照常翻牌验真。实际张数够，你喝；不够，上家喝。</li>
      <li><b>认栽：</b>不质疑，直接喝这杯罚酒（翻牌只作展示，不改变结果）。</li>
    </ul>
    <h4>输赢</h4>
    <p>每人 3 条命，喝一次罚酒扣 1 条命；命归零出局。最后只剩一个人时，他赢下整晚。亮牌结果会停留约 8 秒，房主 / 单人模式可以点「下一轮」提前继续。</p>
    <div class="rule-callout"><b>小例子：</b>目标牌是「毒药」。上家喊“共 3 张毒药”，你翻开看到 2 张毒药 + 1 张小丑 = 3 张真牌 → 质疑失败，你喝。若只有 2 张毒药没有小丑 → 上家喝。</div>`,
  dice: `
    <h4>一句话玩法</h4>
    <p>各自摇 5 颗骰子，只看自己的；轮流叫“全场至少有几个几点”，不信就开盅。</p>
    <div class="rule-callout"><b>骰子：</b>每人 5 颗，2–5 人局全场共 10–25 颗。<b>1 点算万能点</b>，可以顶替任何点数。叫点只能叫 2–6 点，不能把“1 点”当成普通点数叫。</div>
    <h4>叫点规则</h4>
    <ol>
      <li><b>第一家：</b>至少叫 2 个、最多叫全场骰子总数。比如“3 个 4 点”，意思是“全场至少有 3 颗骰子是 4 点（1 点可以顶）”。</li>
      <li><b>下一位：</b>要么叫得更高——<b>数量更多</b>，或<b>数量相同但点数更大</b>（如 3 个 4 点 → 3 个 5 点 / 4 个 2 点）；要么直接<b>质疑</b>，开盅验点。</li>
      <li>叫到“全场总数个 6 点”就封顶，下一位只能质疑。轮到你时如果没有更高的叫法，按钮会自动禁用加注，只留下质疑。</li>
    </ol>
    <h4>开盅结算</h4>
    <ul>
      <li>数一数全场等于所叫点数、以及所有 1 点的骰子。</li>
      <li>实际数量 ≥ 叫数 → 叫点者说的是真话，<b>质疑者</b>喝罚酒。</li>
      <li>实际数量 &lt; 叫数 → 叫点者吹牛，<b>叫点者</b>喝罚酒。</li>
    </ul>
    <h4>输赢</h4>
    <p>每人 3 条命，喝一次罚酒扣 1 条；命归零出局，最后剩一人获胜。亮牌（开盅）时，计入点数的骰子会亮起金边，1 点带虚线金边。</p>`,
  online: `
    <h4>邀请好友</h4>
    <ol>
      <li>首页选<b>「创建房间」</b>，填称呼、选角色、选玩法与人数（2–5 人），点创建。</li>
      <li>大厅里会生成 <b>5 位房间码</b>和<b>邀请链接</b>。点「复制邀请链接」发给朋友。</li>
      <li>朋友打开链接会自动填好房间码；也可以让他在首页选「加入房间」手动输入房间码。</li>
      <li>客人选一个未被占用的角色和昵称入座。房主可改玩法、改人数、补电脑、移出座位；<b>坐满后由房主开局</b>。</li>
    </ol>
    <h4>联机说明</h4>
    <ul>
      <li><b>房主权威：</b>牌局托管在房主设备上，只有房主持有全部底牌；其他玩家只会收到自己的手牌 / 骰子和公开信息。所有操作都会由房主校验后再广播。</li>
      <li><b>公共加密通道：</b>联机通过公共 MQTT over WebSocket（TLS 加密）同步，无需注册账号。房间码就是门钥匙，别公开给陌生人。</li>
      <li><b>房主请保持页面打开：</b>可以切到后台，但关闭或刷新页面会让房间散场。</li>
      <li><b>掉线与重连：</b>开局后若客人掉线，电脑会临时接管他的回合；同一标签页刷新 / 自动重连成功可回到原座位。房主网络中断时，客人会看到等待提示，恢复后自动续上。</li>
      <li><b>加入失败常见原因：</b>房间码输错或房间已散场、牌局已经开局、角色被别人先选了、昵称重复。按提示改一下再试即可。</li>
    </ul>
    <h4>操作小贴士</h4>
    <ul>
      <li>右上角的 <b>音效</b> 开关同时控制发牌、扣牌、质疑、亮牌和胜负音效，设置会保存在浏览器里。</li>
      <li>窄屏 / 手机上：对手座位可左右滑动；手牌始终在下方完整显示；行动按钮在拇指最容易够到的位置。</li>
      <li>终局后：单人 / 房主可以「再来一局」或「回大厅调玩法」；客人等房主再开一局即可自动同步。</li>
    </ul>
    <div class="rule-callout"><b>关于本作：</b>这是非官方同人网页小游戏，玩法致敬经典的“吹牛 / 骗子酒馆”聚会游戏；角色、文案、美术和音效均为原创，与任何商业游戏及原作无关，免费游玩，不涉及真实交易或酒精消费。</div>`
};

function openRules(tab = 'cards') {
  app.modal = { type: 'rules', rulesTab: RULES_TABS.some((t) => t.id === tab) ? tab : 'cards' };
  renderModal();
}

function closeModal() {
  app.modal = null;
  renderModal();
}

function renderModal() {
  const root = $('#modal-root');
  if (!root) return;
  if (!app.modal) {
    root.hidden = true;
    root.innerHTML = '';
    document.body.classList.remove('no-scroll');
    return;
  }
  document.body.classList.add('no-scroll');
  root.hidden = false;
  if (app.modal.type === 'rules') {
    const tab = app.modal.rulesTab;
    root.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="rules-title">
      <div class="modal-head">
        <div><span class="kicker">怎么玩 · 怎么联机</span><h3 id="rules-title">酒馆生存指南</h3></div>
        <button type="button" class="modal-close" data-modal-close aria-label="关闭玩法说明">×</button>
      </div>
      <div class="rules-tabs" role="tablist" aria-label="说明分类">
        ${RULES_TABS.map((t) => `<button type="button" class="rules-tab ${t.id === tab ? 'is-active' : ''}" data-rules-tab="${t.id}" role="tab" aria-selected="${t.id === tab}">${t.label}</button>`).join('')}
      </div>
      <div class="rules-body">${RULES_HTML[tab]}</div>
      <div class="confirm-actions"><button type="button" class="btn btn-primary" data-modal-close>看懂了，回酒馆</button></div>
    </div>`;
    const close = $('[data-modal-close]', root);
    if (close) { try { close.focus({ preventScroll: true }); } catch { /* ignore */ } }
  } else if (app.modal.type === 'confirm') {
    const m = app.modal;
    root.innerHTML = `<div class="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div class="confirm-icon" aria-hidden="true">!</div>
      <h3 id="confirm-title">${escapeHtml(m.title)}</h3>
      <p class="confirm-text">${escapeHtml(m.text)}</p>
      <div class="confirm-actions">
        <button type="button" class="btn btn-ghost" data-modal-act="cancel">${escapeHtml(m.cancelLabel || '再想想')}</button>
        <button type="button" class="btn ${m.danger ? 'btn-danger' : 'btn-primary'}" data-modal-act="confirm">${escapeHtml(m.confirmLabel || '确定')}</button>
      </div>
    </div>`;
    const cancel = $('[data-modal-act="cancel"]', root);
    if (cancel) { try { cancel.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }
}

function handleModalClick(event) {
  if (!app.modal) return;
  const root = $('#modal-root');
  if (event.target === root) { closeModal(); return; }
  const closeBtn = event.target.closest('[data-modal-close]');
  if (closeBtn) { closeModal(); return; }
  const tabBtn = event.target.closest('[data-rules-tab]');
  if (tabBtn && app.modal.type === 'rules') {
    app.modal.rulesTab = tabBtn.dataset.rulesTab;
    renderModal();
    sound.play('select');
    return;
  }
  const actBtn = event.target.closest('[data-modal-act]');
  if (actBtn && app.modal.type === 'confirm') {
    const action = actBtn.dataset.modalAct;
    const onConfirm = app.modal.onConfirm;
    closeModal();
    if (action === 'confirm' && typeof onConfirm === 'function') onConfirm();
  }
}

// ---------------------------------------------------------------------------
// 键盘 & 全局事件
// ---------------------------------------------------------------------------

function handleKeydown(event) {
  if (event.key === 'Escape') {
    if (app.modal) { closeModal(); return; }
    if ($('#boot-layer') && !$('#boot-layer').hidden) {
      // 加入过程中按 Esc：取消敲门
      if (app.session && app.role === 'guest' && app.joining) {
        const s = app.session;
        app.session = null; app.role = null; app.joining = null; app.busy = false;
        try { s.leave(true); } catch { /* ignore */ }
        hideBoot(); hideBanner(); showScreen('landing'); renderLanding();
      }
    }
  }
}

// 独立 Worker 计时器：后台标签页里也尽量让房主回合 / AI / 心跳准时走
function startTicker() {
  const fire = () => { if (app.session?.tick) app.session.tick(Date.now()); };
  try {
    if (typeof Worker !== 'undefined' && !app.tickerWorker) {
      app.tickerWorker = new Worker(new URL('./ticker-worker.js', import.meta.url));
      app.tickerWorker.onmessage = fire;
      app.tickerWorker.onerror = () => {
        if (app.tickerWorker) { try { app.tickerWorker.terminate(); } catch { /* ignore */ } app.tickerWorker = null; }
        if (!app.fallbackTimer) app.fallbackTimer = setInterval(fire, 300);
      };
      app.tickerWorker.postMessage({ cmd: 'start', ms: 300 });
    }
  } catch {
    if (!app.fallbackTimer) app.fallbackTimer = setInterval(fire, 300);
  }
}

// ---------------------------------------------------------------------------
// 初始化
// ---------------------------------------------------------------------------

function initProfile() {
  const saved = readProfile();
  if (saved?.name) app.profileName = saved.name;
  else app.profileName = randomGuestName();
  if (saved?.charId) app.selectedCharId = saved.charId;
  const nameInput = $('#input-name');
  if (nameInput) nameInput.value = app.profileName;
}

function bindEvents() {
  // 顶栏
  $('#btn-sound').addEventListener('click', () => {
    const next = !sound.enabled;
    sound.setEnabled(next);
    updateSoundUI();
    if (next) sound.play('select');
    toast(next ? '音效已开启' : '音效已关闭', 'info', 1600);
  });
  $('#btn-rules').addEventListener('click', () => { sound.play('click'); openRules('cards'); });
  $('#btn-exit').addEventListener('click', handleExitClick);
  $('#brand-btn').addEventListener('click', () => {
    if (app.screen === 'landing') { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    handleExitClick();
  });

  // 首页
  for (const tab of $$('.entry-tab')) tab.addEventListener('click', () => setEntryMode(tab.dataset.entry));
  $('#char-picker').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-char]');
    if (!btn) return;
    if (btn.dataset.char === app.selectedCharId) return;
    app.selectedCharId = btn.dataset.char;
    clearLandingError();
    updateCharBlurb();
    sound.play('select');
  });
  $('#mode-picker').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-mode]');
    if (!btn || btn.dataset.mode === app.mode) return;
    app.mode = btn.dataset.mode;
    clearLandingError();
    renderLanding();
    sound.play('select');
  });
  $('#count-minus').addEventListener('click', () => { app.count = clamp(app.count - 1, 2, 5); renderLanding(); sound.play('click'); });
  $('#count-plus').addEventListener('click', () => { app.count = clamp(app.count + 1, 2, 5); renderLanding(); sound.play('click'); });
  $('#input-name').addEventListener('input', (event) => {
    app.profileName = String(event.target.value || '').replace(/\s+/g, ' ').slice(0, 10);
    const countEl = $('#name-count');
    if (countEl) countEl.textContent = `${app.profileName.length}/10`;
    if (app.landingError) clearLandingError();
  });
  $('#input-room').addEventListener('input', (event) => {
    const raw = String(event.target.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    event.target.value = raw;
    app.roomCodeInput = raw;
    app.entryBrokerIndex = 0;
    if (app.landingError) clearLandingError();
  });
  $('#setup-form').addEventListener('submit', handleSetupSubmit);

  // 大厅
  $('#screen-lobby').addEventListener('click', handleLobbyClick);
  $('#lobby-invite-link').addEventListener('focus', (event) => event.target.select());

  // 牌桌
  $('#player-dock').addEventListener('click', handleDockClick);
  $('#overlay-root').addEventListener('click', handleOverlayClick);

  // 弹窗
  $('#modal-root').addEventListener('click', handleModalClick);

  // 键盘
  document.addEventListener('keydown', handleKeydown);

  // 关闭页面：尽量通知房间里的人
  window.addEventListener('beforeunload', () => {
    if (!app.session) return;
    try {
      if (app.role === 'host') app.session.endRoom(true);
      else if (app.role === 'guest') app.session.leave(true);
    } catch { /* ignore */ }
  });

  // 浏览器返回 / 切回前台时立刻补一次 tick
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && app.session?.tick) app.session.tick(Date.now());
  });

  // 点击过任意位置后解锁音频（部分浏览器要求用户手势）
  document.addEventListener('pointerdown', () => { if (sound.enabled) sound.unlock(); }, { passive: true, once: false });
}

function init() {
  initProfile();
  renderHeroLineup();
  renderCharPicker();
  bindEvents();
  updateSoundUI();
  startTicker();

  // 解析邀请链接
  let roomParam = '';
  try {
    const params = new URLSearchParams(window.location.search);
    roomParam = normalizeRoomCode(params.get('room') || '');
    const b = Number(params.get('b'));
    if (Number.isInteger(b) && b >= 0 && b < BROKERS.length) app.entryBrokerIndex = b;
  } catch { /* ignore */ }

  if (isValidRoomCode(roomParam)) {
    app.entryMode = 'guest';
    app.inviteFromLink = true;
    app.roomCodeInput = roomParam;
    const input = $('#input-room');
    if (input) input.value = roomParam;
    const saved = readRoomSession(roomParam);
    if (saved) {
      app.profileName = String(saved.profile.name || app.profileName).slice(0, 10);
      if (CHARACTERS.some((c) => c.id === saved.profile.charId)) app.selectedCharId = saved.profile.charId;
      const nameInput = $('#input-name');
      if (nameInput) nameInput.value = app.profileName;
      renderLanding();
      showScreen('landing', { scroll: false });
      beginGuestJoin({
        roomCode: roomParam,
        brokerIndex: Number.isInteger(saved.brokerIndex) ? saved.brokerIndex : app.entryBrokerIndex || 0,
        resume: true,
        saved
      });
      return;
    }
  }
  showScreen('landing', { scroll: false });
  renderLanding();
}

// 暴露给自动化测试（不影响正常游玩）
window.__liarsTavern = {
  app,
  handleSetupSubmit,
  handleView,
  getState: () => ({ screen: app.screen, role: app.role, view: app.view, busy: app.busy, pending: app.pending })
};

init();
