'use strict';
/**
 * 闲鱼自动上架（网页版 www.goofish.com/publish）
 *
 * 实测 DOM 对齐（参考 qtm-lgb/xianyu-quark，2026-10 验证）：
 *   - 没有独立标题栏，只有「宝贝描述」富文本框 contenteditable
 *     标题由描述第一行智能识别 —— 第一行必须放标题
 *   - 首图：点击「添加首图」-> input[type=file]，用 setInputFiles 直接赋值（绕开系统弹窗）
 *   - 价格：input[placeholder="0.00"]
 *   - 发布：button[type=submit]
 *
 * 用法:
 *   node src/publish.js --dry-run                    只填不发布，截图预览
 *   node src/publish.js --dry-run --price 198        填价格预览
 *   node src/publish.js --price 198                  真实发布
 *   node src/publish.js --config 商品.json           从 JSON 读取商品信息
 */
const fs = require('fs');
const path = require('path');
const { launch, newPage, sleep, log, shot, OUT_DIR, PUBLISH_URL } = require('./lib');

// ---------- 命令行参数 ----------
const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] !== undefined ? args[i + 1] : true) : def;
}
const DRY_RUN = args.includes('--dry-run');
const PRICE = arg('--price', null);
const CONFIG_FILE = arg('--config', null);

// 默认商品（务必用 --config 覆盖；不内置任何具体商品数据）
let ITEM = {
  title: '请通过 --config 指定商品配置',
  desc: '',
  images: [],
};
if (CONFIG_FILE) {
  const cfg = JSON.parse(fs.readFileSync(path.resolve(CONFIG_FILE), 'utf8'));
  ITEM = Object.assign({}, ITEM, cfg);
  ITEM.images = (cfg.images || []).map(p => path.resolve(path.dirname(path.resolve(CONFIG_FILE)), p));
}

// ---------- 工具函数 ----------
async function typeIntoRich(page, locator, text) {
  const n = await locator.count().catch(() => 0);
  if (!n) return false;
  const target = locator.first();
  await target.click({ force: true }).catch(() => {});
  await page.keyboard.press('ControlOrMeta+A').catch(() => {});
  await page.keyboard.insertText(text).catch(async () => {
    await target.fill(text).catch(() => {});
  });
  return true;
}

/** 上传图片：setInputFiles 直接赋值，绕开系统文件对话框 */
async function uploadImages(page, files) {
  const existing = files.filter(f => fs.existsSync(f));
  if (!existing.length) { log('⚠️ 没有找到可上传的图片文件'); return 0; }
  log(`准备上传 ${existing.length} 张图片…`);

  // 找 input[type=file]
  let input = page.locator('input[type="file"]').first();
  if ((await input.count().catch(() => 0)) === 0) {
    // 点击「添加首图」区域让 input 出现
    const zone = page.locator('text=添加首图').first();
    if (await zone.count().catch(() => 0)) {
      await zone.click({ force: true }).catch(() => {});
      await sleep(1000);
    }
    input = page.locator('input[type="file"]').first();
  }
  if ((await input.count().catch(() => 0)) === 0) {
    log('❌ 未找到文件上传控件 input[type=file]');
    return 0;
  }

  // multiple 支持一次传多张；否则逐张
  const multiple = await input.getAttribute('multiple').catch(() => null);
  if (multiple !== null || existing.length === 1) {
    await input.setInputFiles(existing).catch(async e => log('上传失败:', e.message));
  } else {
    for (const f of existing) {
      await input.setInputFiles(f).catch(e => log('上传失败', f, e.message));
      await sleep(600);
    }
  }
  await sleep(3500); // 等图片处理/上传完成
  return existing.length;
}

/** 填描述（第一行=标题） */
async function fillDesc(page, title, desc) {
  const full = `${title}\n\n${desc || ''}`;
  const candidates = [
    page.locator('[contenteditable="true"]'),
    page.locator('textarea[placeholder*="描述"]'),
    page.locator('textarea'),
  ];
  for (const c of candidates) {
    if (await typeIntoRich(page, c, full)) {
      log('✅ 已填标题+描述（第一行标题）');
      return true;
    }
  }
  log('⚠️ 未找到描述输入框');
  return false;
}

/** 填价格 */
async function fillPrice(page, price) {
  if (!price) { log('价格未指定，留空由你手动填写'); return false; }
  const inputs = page.locator('input[placeholder="0.00"]');
  const n = await inputs.count().catch(() => 0);
  if (!n) { log('⚠️ 未找到价格输入框'); return false; }
  await inputs.first().click({ force: true }).catch(() => {});
  await inputs.first().fill(String(price)).catch(() => {});
  log(`✅ 已填价格 ¥${price}`);
  return true;
}

// ---------- 主流程 ----------
(async () => {
  const ctx = await launch({ headless: false });
  const page = await newPage(ctx, PUBLISH_URL);
  log('已打开闲鱼发布页:', page.url());
  await sleep(2500);

  // 检查登录态
  const body = (await page.locator('body').innerText().catch(() => '')) || '';
  if (/扫码登录|登录闲鱼|请先登录/.test(body.slice(0, 300))) {
    log('❌ 未登录，请先运行: node src/login.js 扫码登录');
    await ctx.close();
    process.exit(2);
  }

  // 1) 上传图片
  const uploaded = await uploadImages(page, ITEM.images);
  log(`图片上传: ${uploaded} 张`);

  // 2) 填标题+描述
  await fillDesc(page, ITEM.title, ITEM.desc);

  // 3) 填价格
  await fillPrice(page, PRICE);

  await sleep(1000);
  const preview = await shot(page, `preview_${Date.now()}.png`);
  log('📸 预览截图:', preview);

  if (DRY_RUN) {
    log('🔒 dry-run 模式：已填好表单但未发布。请查看截图和浏览器确认。');
    log('图片目录保持打开，浏览器不关闭，方便你手动调整价格/检查。');
    return; // 不关闭浏览器
  }

  // 4) 正式发布
  log('🚀 准备正式发布…');
  const btn = page.locator('button[type="submit"]:has-text("发布"), button:has-text("发布")').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ force: true }).catch(e => log('点击发布出错:', e.message));
    await sleep(4000);
    const after = (await page.locator('body').innerText().catch(() => '')) || '';
    log(/成功|审核通过|发布成功/.test(after) ? '✅ 发布成功！' : '⚠️ 请检查页面确认发布结果');
    await shot(page, `result_${Date.now()}.png`);
  } else {
    log('❌ 未找到发布按钮，请在浏览器手动发布');
  }
  await sleep(2000);
  await ctx.close();
})().catch(e => { console.error('[闲鱼] 致命错误:', e); process.exit(1); });
