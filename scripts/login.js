'use strict';
/**
 * 闲鱼登录：启动浏览器 -> 打开发布页 -> 等待扫码登录 -> 登录态写入 profile_fish
 * 用法: node src/login.js
 * 检测到发布表单（添加首图/输入框）出现即视为登录成功。
 */
const { launch, newPage, log, sleep } = require('./lib');

(async () => {
  const ctx = await launch({ headless: false });
  const page = await newPage(ctx, 'https://www.goofish.com/publish');
  log('已打开闲鱼发布页');
  log('👉 请在弹出的 Chrome 窗口里扫码登录（闲鱼APP 扫一扫，或手机号登录）');
  log('登录成功后自动检测并保存登录态，最多等待 6 分钟…');

  const deadline = Date.now() + 6 * 60 * 1000;
  let ok = false;
  while (Date.now() < deadline) {
    const fileInput = await page.locator('input[type="file"]').count().catch(() => 0);
    const editable = await page.locator('[contenteditable="true"]').count().catch(() => 0);
    const addPic = await page.locator('text=添加首图').count().catch(() => 0);
    if (fileInput > 0 || editable > 0 || addPic > 0) {
      ok = true;
      break;
    }
    await sleep(2000);
  }

  if (ok) {
    log('✅ 登录成功！登录态已保存到 profile_fish，后续发布自动复用。');
    await sleep(3000); // 确保 cookie 落盘
  } else {
    log('⏰ 等待超时，未检测到登录。请重新运行 node src/login.js');
  }
  await ctx.close();
  process.exit(ok ? 0 : 1);
})();
