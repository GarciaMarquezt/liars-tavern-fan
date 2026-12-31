import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errors = [];

async function newPage(width, height, opts = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...opts });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`[console ${width}x${height}] ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`[pageerror ${width}x${height}] ${err.message}`));
  return { context, page };
}

async function shot(page, name) {
  await page.screenshot({ path: resolve(outDir, name), fullPage: false });
  console.log('shot', name);
}

// 1) 桌面首页
{
  const { context, page } = await newPage(1440, 900);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await shot(page, '01-landing-1440.png');
  const metrics = await page.evaluate(() => ({
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    title: document.title
  }));
  console.log('landing metrics', metrics);
  // 切到骰子 + 人数 5 + 角色薇拉
  await page.click('[data-char="vera"]');
  await page.click('[data-mode="dice"]');
  await page.click('#count-plus'); await page.click('#count-plus');
  await page.fill('#input-name', '夜行客');
  await shot(page, '02-landing-dice-1440.png');
  await context.close();
}

// 2) 手机首页
for (const [w, h, name] of [[390, 844, '03-landing-390.png'], [360, 740, '04-landing-360.png']]) {
  const { context, page } = await newPage(w, h, { isMobile: true, hasTouch: true });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  await shot(page, name);
  const metrics = await page.evaluate(() => ({ scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight, overflowX: document.documentElement.scrollWidth - window.innerWidth }));
  console.log('mobile landing', w, metrics);
  await context.close();
}

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
