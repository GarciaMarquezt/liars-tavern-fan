import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errors = [];
async function newPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`[console ${width}x${height}] ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`[pageerror ${width}x${height}] ${err.message}`));
  return { context, page };
}
async function shot(page, name) {
  await page.screenshot({ path: resolve(outDir, name), fullPage: false });
  console.log('shot', name);
}

// 桌面：本地暗牌局
{
  const { context, page } = await newPage(1440, 900);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.fill('#input-name', '夜行客');
  await page.click('[data-char="morris"]');
  await page.click('#btn-enter');
  await page.waitForTimeout(1000);
  // 等轮到玩家（AI 先手可能先行动）
  await page.waitForFunction(() => window.__liarsTavern?.getState().view?.turnSeat === 'me' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot(page, '10-game-cards-desktop.png');
  // 选两张牌
  const cards = page.locator('.hand-card:not([disabled])');
  console.log('playable hand cards:', await cards.count());
  await cards.nth(0).click();
  await cards.nth(1).click();
  await page.waitForTimeout(250);
  await shot(page, '11-game-cards-selected.png');
  // 扣牌
  await page.click('[data-dock-action="play"]');
  await page.waitForTimeout(300);
  await shot(page, '12-game-cards-after-play.png');
  // 等 AI 行动回到我们或进入结算
  await page.waitForFunction(() => {
    const v = window.__liarsTavern?.getState().view;
    return v && (v.phase === 'roundOver' || v.turnSeat === 'me');
  }, null, { timeout: 15000 });
  const view1 = await page.evaluate(() => { const v = window.__liarsTavern.getState().view; return { phase: v.phase, turnSeat: v.turnSeat, mustRespond: v.mustRespond, claim: v.currentClaim, table: v.cards?.table?.length }; });
  console.log('after AI turn', view1);
  if (view1.phase === 'playing' && view1.turnSeat === 'me' && view1.mustRespond) {
    await page.click('[data-dock-action="challenge"]');
  } else if (view1.phase === 'playing' && view1.turnSeat === 'me') {
    await page.click('[data-dock-action="challenge"]');
  }
  await page.waitForTimeout(1300);
  const v2 = await page.evaluate(() => { const v = window.__liarsTavern.getState().view; return { phase: v.phase, reveal: !!v.reveal, overlay: !document.querySelector('#overlay-root').hidden }; });
  console.log('after challenge', v2);
  if (v2.phase === 'roundOver') await shot(page, '13-game-reveal-desktop.png');
  await page.waitForTimeout(1800);
  await shot(page, '14-game-reveal-late.png');
  await context.close();
}

// 桌面：本地骰子局
{
  const { context, page } = await newPage(1440, 900);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.fill('#input-name', '骰子客');
  await page.click('[data-char="vera"]');
  await page.click('[data-mode="dice"]');
  await page.click('#count-plus'); // 4 人
  await page.click('#btn-enter');
  await page.waitForTimeout(800);
  await page.waitForFunction(() => window.__liarsTavern?.getState().view?.turnSeat === 'me' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot(page, '20-game-dice-desktop.png');
  // 切换点数 5 点并加数量，然后叫点
  const face5 = page.locator('[data-face="5"]');
  if (await face5.isEnabled()) await face5.click();
  await page.click('[data-dock-action="bid-plus"]');
  await page.waitForTimeout(200);
  await shot(page, '21-game-dice-bid-draft.png');
  await page.click('[data-dock-action="bid"]');
  await page.waitForTimeout(400);
  await page.waitForFunction(() => {
    const v = window.__liarsTavern?.getState().view;
    return v && (v.phase === 'roundOver' || v.turnSeat === 'me');
  }, null, { timeout: 20000 });
  const st = await page.evaluate(() => { const v = window.__liarsTavern.getState().view; return { phase: v.phase, turnSeat: v.turnSeat, bid: v.bid }; });
  console.log('dice after AI turns', st);
  if (st.phase === 'playing' && st.turnSeat === 'me') {
    await page.click('[data-dock-action="challenge"]');
    await page.waitForTimeout(1500);
    await shot(page, '22-game-dice-reveal.png');
  }
  await context.close();
}

// 手机：本地暗牌局
{
  const { context, page } = await newPage(390, 844);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.fill('#input-name', '手机客');
  await page.click('[data-char="luna"]');
  await page.click('#btn-enter');
  await page.waitForTimeout(900);
  await page.waitForFunction(() => window.__liarsTavern?.getState().view?.turnSeat === 'me' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot(page, '30-game-cards-mobile-390.png');
  const metrics = await page.evaluate(() => {
    const dock = document.querySelector('#player-dock').getBoundingClientRect();
    const hand = document.querySelector('.my-hand').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.hand-card')].map((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) }; });
    const btns = [...document.querySelectorAll('.action-zone button')].map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent.trim().slice(0, 16), h: Math.round(r.height), w: Math.round(r.width) }; });
    return { innerW: window.innerWidth, innerH: window.innerHeight, scrollW: document.documentElement.scrollWidth, dock: { top: Math.round(dock.top), bottom: Math.round(dock.bottom), width: Math.round(dock.width) }, hand: { left: Math.round(hand.left), right: Math.round(hand.right), width: Math.round(hand.width) }, cards, btns };
  });
  console.log('mobile game metrics', JSON.stringify(metrics, null, 1));
  // 点第一张牌 + 扣牌
  await page.locator('.hand-card:not([disabled])').first().click();
  await page.waitForTimeout(200);
  await page.locator('[data-dock-action="play"]').scrollIntoViewIfNeeded();
  await shot(page, '31-game-cards-mobile-selected.png');
  await context.close();
}

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
