'use strict';
/**
 * 一体化流程：启动浏览器 → （如未登录）等扫码 → 自动填表传图 → dry-run 或发布
 * 关键：闲鱼登录 cookie 是会话级，必须在同一浏览器会话里完成登录+发布。
 *
 * 用法:
 *   node scripts/run.js --config data/你的商品.json --dry-run
 *   node scripts/run.js --config data/你的商品.json --price 198
 */
const fs = require('fs');
const path = require('path');
const { launch, newPage, sleep, log, shot, PUBLISH_URL } = require('./lib');

const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : true) : def;
}
const DRY_RUN = args.includes('--dry-run');
const PRICE = arg('--price', null);
const CONFIG_FILE = arg('--config', path.resolve(__dirname, '../data/example.json'));

let ITEM = {
  title: '',
  desc: '',
  images: [],
};
if (CONFIG_FILE) {
  const cfgPath = path.resolve(CONFIG_FILE);
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ITEM = Object.assign({}, ITEM, cfg);
  ITEM.images = (cfg.images || []).map(p => path.resolve(path.dirname(cfgPath), p));
}
ITEM.images = ITEM.images.filter(f => fs.existsSync(f));

// ---------- 检测登录 ----------
async function isLoggedIn(page) {
  const fileInput = await page.locator('input[type="file"]').count().catch(() => 0);
  const editable = await page.locator('[contenteditable="true"]').count().catch(() => 0);
  const addPic = await page.locator('text=添加首图').count().catch(() => 0);
  return fileInput > 0 || editable > 0 || addPic > 0;
}

async function waitLogin(page) {
  if (await isLoggedIn(page)) { log('✅ 已有登录态，直接发布'); return true; }
  log('👉 请在弹出的 Chrome 窗口扫码登录（闲鱼APP 扫一扫 + 刷脸核验）');
  log('   登录成功后自动继续…');
  const deadline = Date.now() + 6 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    if (await isLoggedIn(page)) { log('✅ 检测到登录成功'); await sleep(1500); return true; }
  }
  return false;
}

// ---------- 表单填充 ----------
async function uploadImages(page, files) {
  if (!files.length) { log('⚠️ 无图片'); return 0; }
  log(`上传 ${files.length} 张图片…`);
  let input = page.locator('input[type="file"]').first();
  if ((await input.count().catch(() => 0)) === 0) {
    const zone = page.locator('text=添加首图').first();
    if (await zone.count().catch(() => 0)) { await zone.click({ force: true }).catch(() => {}); await sleep(1000); }
    input = page.locator('input[type="file"]').first();
  }
  if ((await input.count().catch(() => 0)) === 0) { log('❌ 未找到上传控件'); return 0; }
  const multiple = await input.getAttribute('multiple').catch(() => null);
  if (multiple !== null || files.length === 1) {
    await input.setInputFiles(files).catch(e => log('上传失败:', e.message));
  } else {
    for (const f of files) { await input.setInputFiles(f).catch(e => log('上传失败', e.message)); await sleep(600); }
  }
  await sleep(4000);
  // 确认「添加首图」是否已消失（图传上去了）
  const body = (await page.locator('body').innerText().catch(() => '')) || '';
  log(/添加首图/.test(body) ? '⚠️ 仍显示添加首图，可能未传成功' : '✅ 图片已上传');
  return files.length;
}

async function fillDesc(page, title, desc) {
  const full = `${title}\n\n${desc || ''}`;
  const ed = page.locator('[contenteditable="true"]').first();
  if (await ed.count().catch(() => 0)) {
    await ed.click({ force: true }).catch(() => {});
    await page.keyboard.press('ControlOrMeta+A').catch(() => {});
    await page.keyboard.insertText(full).catch(async () => { await ed.fill(full).catch(() => {}); });
    log('✅ 已填标题+描述');
    return true;
  }
  const ta = page.locator('textarea').first();
  if (await ta.count().catch(() => 0)) { await ta.fill(full).catch(() => {}); log('✅ 已填标题+描述'); return true; }
  log('⚠️ 未找到描述框');
  return false;
}

async function fillPrice(page, price) {
  if (!price) { log('价格留空，由你手动填'); return false; }
  const inputs = page.locator('input[placeholder="0.00"]');
  if (await inputs.count().catch(() => 0)) {
    await inputs.first().click({ force: true }).catch(() => {});
    await inputs.first().fill(String(price)).catch(() => {});
    log(`✅ 已填价格 ¥${price}`);
    return true;
  }
  log('⚠️ 未找到价格框');
  return false;
}

// ---------- 主流程 ----------
(async () => {
  const ctx = await launch({ headless: false });
  const page = await newPage(ctx, PUBLISH_URL);
  log('已打开闲鱼发布页');
  await sleep(3000);

  const logged = await waitLogin(page);
  if (!logged) { log('⏰ 等待登录超时'); await ctx.close(); process.exit(2); }

  await uploadImages(page, ITEM.images);
  await fillDesc(page, ITEM.title, ITEM.desc);
  await fillPrice(page, PRICE);
  await sleep(1500);

  const preview = await shot(page, `preview_${Date.now()}.png`);
  log('📸 预览截图:', preview);

  if (DRY_RUN) {
    log('🔒 dry-run：已填好表单，未发布。浏览器保持打开，你可直接检查/调价格。');
    log('   检查完若要发布，在浏览器点「发布」即可；或告诉我价格我重跑。');
    return; // 保持浏览器打开
  }

  log('🚀 正式发布…');
  const btn = page.locator('button[type="submit"]:has-text("发布"), button:has-text("发布")').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ force: true }).catch(e => log('点击出错:', e.message));
    await sleep(5000);
    const after = (await page.locator('body').innerText().catch(() => '')) || '';
    log(/成功|审核通过|立即可见/.test(after) ? '✅ 发布成功！' : '⚠️ 请检查页面确认发布结果');
    await shot(page, `result_${Date.now()}.png`);
  } else {
    log('❌ 未找到发布按钮，请在浏览器手动发布');
  }
  await sleep(3000);
  await ctx.close();
})().catch(e => { console.error('[闲鱼] 致命错误:', e); process.exit(1); });
