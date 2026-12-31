// 双浏览器端到端：创建房间 → 好友通过邀请链接加入 → 补电脑开局 → 暗牌/骰子对局 → 客人刷新重连 → 终局 → 回大厅改玩法 → 再来一局 → 解散。
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errors = [];
const logs = [];

function watch(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label}] console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[${label}] pageerror: ${err.message}`));
}

async function makePage(label, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  watch(page, label);
  return { context, page };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) {
  await page.screenshot({ path: resolve(outDir, name), fullPage: false });
  console.log('shot', name);
}
async function getState(page) {
  return page.evaluate(() => {
    const api = window.__liarsTavern;
    if (!api) return null;
    const s = api.getState();
    return {
      screen: s.screen, role: s.role, busy: s.busy, pending: s.pending,
      view: s.view ? {
        phase: s.view.phase, mode: s.view.mode, round: s.view.round, turnSeat: s.view.turnSeat,
        viewerId: s.view.viewerId, mustRespond: s.view.mustRespond, currentClaim: s.view.currentClaim,
        tableLen: s.view.cards?.table?.length ?? 0, myHand: s.view.cards?.myHand?.length ?? null,
        myDice: s.view.dice?.myDice?.length ?? null, bid: s.view.bid, winnerId: s.view.winnerId,
        seats: s.view.seats.map((x) => ({ id: x.id, name: x.name, lives: x.lives, alive: x.alive, online: x.online, isAI: x.isAI }))
      } : null,
      overlay: !document.querySelector('#overlay-root').hidden,
      room: s.view ? undefined : undefined
    };
  });
}
async function clickDockAction(page, action) {
  const sel = `[data-dock-action="${action}"]`;
  await page.waitForSelector(sel, { state: 'visible', timeout: 6000 });
  if (!(await page.locator(sel).isEnabled())) throw new Error(`按钮不可用: ${action}`);
  await page.click(sel);
}
async function actOnTurn(page, label) {
  const st = await getState(page);
  const v = st.view;
  if (!v || v.phase !== 'playing') return;
  if (v.mode === 'cards') {
    if (v.mustRespond || v.tableLen > 0) {
      await clickDockAction(page, 'challenge');
      logs.push(`${label}: 质疑 (叫 ${v.currentClaim})`);
    } else {
      const card = page.locator('.hand-card:not([disabled])').first();
      await card.click();
      await clickDockAction(page, 'play');
      logs.push(`${label}: 扣牌`);
    }
  } else {
    if (v.bid) {
      await clickDockAction(page, 'challenge');
      logs.push(`${label}: 开盅质疑 (${v.bid.qty}个${v.bid.face})`);
    } else {
      await clickDockAction(page, 'bid');
      logs.push(`${label}: 首个叫点`);
    }
  }
}

// 把全员的命压到 1，缩短端到端对局；只用于测试（房主本地 state）
async function setAllLivesOne(hostPage) {
  await hostPage.evaluate(() => {
    const s = window.__liarsTavern.app.session.game.state;
    for (const seat of s.seats) seat.lives = 1;
  });
}

async function playToGameOver(hostPage, guestPage, maxRounds = 12) {
  const start = Date.now();
  let lastPhaseKey = '';
  while (Date.now() - start < 75000) {
    const hs = await getState(hostPage);
    const gs = await getState(guestPage);
    if (!hs?.view) { await sleep(120); continue; }
    const hv = hs.view;
    if (hv.phase === 'gameOver') {
      await sleep(500);
      return true;
    }
    if (hv.phase === 'roundOver') {
      if (hs.overlay) {
        const btn = hostPage.locator('[data-overlay-action="next"]');
        if (await btn.count() && await btn.isVisible() && await btn.isEnabled()) {
          await btn.click();
          await sleep(350);
        }
      }
      continue;
    }
    if (hv.phase !== 'playing') { await sleep(120); continue; }
    const turn = hv.turnSeat;
    if (turn === hv.viewerId) {
      await actOnTurn(hostPage, '房主');
      await sleep(220);
    } else if (gs?.view && !gs.pending && gs.view.phase === 'playing' && gs.view.turnSeat === gs.view.viewerId && turn === gs.view.viewerId) {
      await actOnTurn(guestPage, '客人');
      await sleep(320);
    } else {
      await sleep(180);
    }
    const keyNow = `${hv.phase}:${hv.round}:${hv.turnSeat}`;
    if (keyNow !== lastPhaseKey) { lastPhaseKey = keyNow; }
  }
  throw new Error('playToGameOver 超时');
}

try {
  // ---------- 房主创建房间 ----------
  const host = await makePage('host', 1440, 900);
  await host.page.goto(BASE, { waitUntil: 'networkidle' });
  await host.page.fill('#input-name', '房主阿甲');
  await host.page.click('[data-char="morris"]');
  await host.page.click('[data-entry="host"]');
  // 默认 3 人局：房主 + 客人 + 1 位电脑
  await host.page.click('#btn-enter');
  await host.page.waitForFunction(() => window.__liarsTavern?.getState().screen === 'lobby', null, { timeout: 20000 });
  await sleep(400);
  const invite = await host.page.inputValue('#lobby-invite-link');
  const room = await host.page.textContent('#lobby-room-code');
  console.log('房间已创建:', room.trim(), invite);
  logs.push(`房间 ${room.trim()} · ${invite}`);
  await shot(host.page, '40-lobby-host.png');

  // ---------- 客人通过邀请链接加入 ----------
  const guest = await makePage('guest', 1280, 800);
  await guest.page.goto(invite, { waitUntil: 'networkidle' });
  await guest.page.waitForTimeout(300);
  const prefill = await guest.page.inputValue('#input-room');
  const entryMode = await guest.page.getAttribute('.entry-tab.is-active', 'data-entry');
  if (prefill !== room.trim() || entryMode !== 'guest') throw new Error(`邀请链接未正确预填: ${prefill}/${entryMode}`);
  await guest.page.fill('#input-name', '客人小乙');
  await guest.page.click('[data-char="vera"]');
  await guest.page.click('#btn-enter');
  await guest.page.waitForFunction(() => window.__liarsTavern?.getState().screen === 'lobby', null, { timeout: 20000 });
  await sleep(500);
  console.log('客人已通过邀请链接入座');
  await shot(guest.page, '41-lobby-guest.png');

  // 房主看到 2/3，补一位电脑
  await host.page.waitForFunction(() => window.__liarsTavern.getState().view?.seats.length === 2, null, { timeout: 8000 });
  await host.page.click('[data-lobby-ai="fill"]');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().view?.seats.length === 3, null, { timeout: 5000 });
  await sleep(300);
  await shot(host.page, '42-lobby-full-host.png');
  await host.page.click('#btn-lobby-start');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'game' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 10000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'game' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 10000 });
  await sleep(500);
  const hs1 = await getState(host.page);
  const gs1 = await getState(guest.page);
  console.log('开局:', { hostHand: hs1.view.myHand, guestHand: gs1.view.myHand, round: hs1.view.round, mode: hs1.view.mode });
  if (gs1.view.myHand !== 5) throw new Error('客人没有看到自己的 5 张手牌');
  await shot(host.page, '43-online-cards-host.png');
  await shot(guest.page, '44-online-cards-guest.png');

  // ---------- 客人刷新页面：自动回到原座位 ----------
  await guest.page.reload({ waitUntil: 'domcontentloaded' });
  await guest.page.waitForFunction(() => window.__liarsTavern?.getState().screen === 'game' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 20000 });
  await sleep(400);
  const gs2 = await getState(guest.page);
  if (gs2.view.myHand !== 5) throw new Error('客人刷新后没有恢复牌局');
  console.log('客人刷新后自动回到原座位 ✓', { hand: gs2.view.myHand, seats: gs2.view.seats.map((s) => `${s.name}:${s.online ? '在线' : '离线'}`) });
  await shot(guest.page, '45-online-guest-resumed.png');

  // ---------- 暗牌局打到终局 ----------
  await setAllLivesOne(host.page);
  await playToGameOver(host.page, guest.page);
  await sleep(500);
  await shot(host.page, '46-gameover-host.png');
  await shot(guest.page, '47-gameover-guest.png');
  const overHost = await getState(host.page);
  const overGuest = await getState(guest.page);
  console.log('暗牌终局:', { hostPhase: overHost.view.phase, winner: overHost.view.winnerId, guestPhase: overGuest.view.phase, overlay: overHost.overlay });
  if (overHost.view.phase !== 'gameOver' || overGuest.view.phase !== 'gameOver') throw new Error('未进入终局');
  logs.push(`暗牌终局，赢家 ${overHost.view.seats.find((s) => s.id === overHost.view.winnerId)?.name}`);

  // 客人不能点再来一局；房主回大厅改玩法
  if (await guest.page.locator('[data-overlay-action="rematch"]').count()) throw new Error('客人界面不应有再来一局按钮');
  await host.page.click('[data-overlay-action="lobby"]');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'lobby', null, { timeout: 8000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'lobby', null, { timeout: 8000 });
  await sleep(300);
  await host.page.click('[data-lobby-mode="dice"]');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 5000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 5000 });
  await sleep(250);
  await shot(host.page, '48-lobby-dice-host.png');
  await host.page.click('#btn-lobby-start');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'game' && window.__liarsTavern.getState().view?.phase === 'playing' && window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 10000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'game' && window.__liarsTavern.getState().view?.phase === 'playing' && window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 10000 });
  await sleep(400);
  const hsDice = await getState(host.page);
  const gsDice = await getState(guest.page);
  if (gsDice.view.myDice !== 5 || hsDice.view.myDice !== 5) throw new Error('骰子局手牌数量异常');
  await shot(host.page, '49-online-dice-host.png');
  logs.push('大厅切到骰子局并开局 ✓');

  // ---------- 骰子局打到终局 ----------
  await setAllLivesOne(host.page);
  await playToGameOver(host.page, guest.page);
  await sleep(500);
  const overDice = await getState(host.page);
  console.log('骰子终局:', { phase: overDice.view.phase, winner: overDice.view.winnerId });
  await shot(host.page, '50-gameover-dice-host.png');
  logs.push(`骰子终局，赢家 ${overDice.view.seats.find((s) => s.id === overDice.view.winnerId)?.name}`);

  // ---------- 再来一局（原班人马） ----------
  await host.page.click('[data-overlay-action="rematch"]');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().view?.phase === 'playing' && window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 8000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().view?.phase === 'playing' && window.__liarsTavern.getState().view?.mode === 'dice', null, { timeout: 8000 });
  await sleep(400);
  const again = await getState(guest.page);
  if (again.overlay) throw new Error('再来一局后结算遮罩没有关闭');
  console.log('再来一局成功，客人骰子数:', again.view.myDice);
  logs.push('终局 -> 再来一局 ✓');

  // ---------- 房主解散房间 ----------
  await host.page.click('#btn-exit');
  await host.page.waitForSelector('[data-modal-act="confirm"]', { state: 'visible', timeout: 3000 });
  await shot(host.page, '51-exit-confirm.png');
  await host.page.click('[data-modal-act="confirm"]');
  await host.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'landing', null, { timeout: 8000 });
  await guest.page.waitForFunction(() => window.__liarsTavern.getState().screen === 'landing', null, { timeout: 8000 });
  await sleep(350);
  await shot(guest.page, '52-guest-after-closed.png');
  console.log('房主解散后双方回到首页 ✓');

  console.log('\nONLINE UI FLOW PASS');
  for (const line of logs) console.log('  · ' + line);
  console.log('errors:', errors.length ? errors : 'none');
  if (errors.length) process.exitCode = 1;
  await host.context.close();
  await guest.context.close();
} catch (err) {
  console.error('ONLINE UI FLOW FAIL:', err.message);
  console.error('logs tail:', logs.slice(-8));
  console.error('errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
