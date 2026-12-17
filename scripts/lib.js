'use strict';
/** 公共库：浏览器启动、登录态复用、工具函数 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PROFILE_DIR = path.join(ROOT, 'profile_fish'); // 持久化登录态
const OUT_DIR = path.join(ROOT, 'out');
const DATA_DIR = path.join(ROOT, 'data');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const PUBLISH_URL = 'https://www.goofish.com/publish';

function ensureDirs() {
  [PROFILE_DIR, OUT_DIR, DATA_DIR].forEach(d => fs.mkdirSync(d, { recursive: true }));
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
function log(...a) { console.log('[闲鱼]', ...a); }

/** 启动持久化 Chrome（登录态保存在 profile_fish，扫码一次后长期复用） */
async function launch({ headless = false } = {}) {
  ensureDirs();
  const opts = {
    channel: 'chrome',
    headless,
    userAgent: UA,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-default-browser-check',
      '--no-first-run',
    ],
  };
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, opts);
  ctx.setDefaultTimeout(30000);
  ctx.setDefaultNavigationTimeout(45000);
  return ctx;
}

async function newPage(ctx, url) {
  const page = await ctx.newPage();
  if (url) await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
  return page;
}

function shot(page, name) {
  const p = path.join(OUT_DIR, name);
  return page.screenshot({ path: p, fullPage: true }).then(() => p);
}

module.exports = {
  ROOT, PROFILE_DIR, OUT_DIR, DATA_DIR, PUBLISH_URL,
  ensureDirs, launch, newPage, sleep, log, shot,
};
