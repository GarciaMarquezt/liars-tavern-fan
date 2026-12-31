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
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`[console ${width}x${height}] ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`[pageerror ${width}x${height}] ${err.message}`));
  return { context, page };
}

// 5 人局 + 360 宽 + 暗牌 / 骰子 两种玩法
for (const [mode, label] of [['cards', 'cards'], ['dice', 'dice']]) {
  const { context, page } = await newPage(360, 740);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.fill('#input-name', '窄窗客');
  await page.click('[data-char="otto"]');
  if (mode === 'dice') await page.click('[data-mode="dice"]');
  for (let i = 0; i < 4; i++) { if (await page.isEnabled('#count-plus')) await page.click('#count-plus'); } // 3 -> 5
  const players = await page.evaluate(() => document.querySelector('#count-value')?.textContent ?? document.querySelector('[data-count-value]')?.textContent ?? 'n/a');
  console.log(mode, 'players label:', players);
  await page.click('#btn-enter');
  await page.waitForTimeout(900);
  await page.waitForFunction(() => window.__liarsTavern?.getState().view?.turnSeat === 'me' && window.__liarsTavern.getState().view?.phase === 'playing', null, { timeout: 20000 });
  await page.waitForTimeout(900); // 等自动滚动到操作坞
  await page.screenshot({ path: resolve(outDir, `60-5p-${label}-360.png`) });

  const metrics = await page.evaluate(() => {
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
    const cards = [...document.querySelectorAll('.hand-card')].map((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), inViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight }; });
    const btns = [...document.querySelectorAll('.action-zone button')].filter((el) => el.offsetParent !== null).map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent.trim().slice(0, 14), h: Math.round(r.height), w: Math.round(r.width), inViewport: r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight && r.top >= 0 }; });
    const seats = [...document.querySelectorAll('.seat-card')].filter((el) => el.offsetParent !== null).map((el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), inViewport: r.left >= -1 && r.right <= window.innerWidth + 1 }; });
    return {
      viewport: [window.innerWidth, window.innerHeight],
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      dock: rect('#player-dock'),
      hand: rect('.my-hand'),
      cards,
      btns,
      seats,
      seatRailScrollable: (() => { const row = document.querySelector('.opponents-row'); return row ? { scrollW: row.scrollWidth, clientW: row.clientWidth, overflowX: getComputedStyle(row).overflowX } : null; })(),
      dockInViewport: (() => { const d = document.querySelector('#player-dock')?.getBoundingClientRect(); return d ? d.top >= 0 && d.bottom <= window.innerHeight + 1 && d.left >= -1 && d.right <= window.innerWidth + 1 : null; })(),
      scrollY: Math.round(window.scrollY),
    };
  });
  console.log(mode, '5p@360 metrics:', JSON.stringify(metrics));

  // 校验
  const issues = [];
  if (metrics.scrollW > metrics.viewport[0] + 1) issues.push('横向溢出 scrollW=' + metrics.scrollW);
  if (metrics.cards.some((c) => !c.inViewport)) issues.push('有手牌不在视口内');
  if (metrics.cards.some((c) => c.left < 0 || c.right > metrics.viewport[0])) issues.push('有手牌超出左右边界');
  if (metrics.btns.some((b) => b.h < 40)) issues.push('存在高度 < 40 的操作按钮: ' + JSON.stringify(metrics.btns.filter((b) => b.h < 40)));
  if (metrics.btns.some((b) => !b.inViewport)) issues.push('有操作按钮不在视口内: ' + JSON.stringify(metrics.btns.filter((b) => !b.inViewport)));
  if (metrics.dockInViewport === false) issues.push('操作坞不在视口内');
  console.log(mode, '5p@360 seatRail:', JSON.stringify(metrics.seatRailScrollable), 'scrollY:', metrics.scrollY);
  console.log(mode, '5p@360 issues:', issues.length ? issues : 'none');
  await context.close();
}

// 320 极窄：看是否还能点到操作按钮
{
  const { context, page } = await newPage(320, 640);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.screenshot({ path: resolve(outDir, '61-landing-320.png') });
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, sh: document.documentElement.scrollHeight, h: window.innerHeight }));
  console.log('320 landing:', m);
  await context.close();
}

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
