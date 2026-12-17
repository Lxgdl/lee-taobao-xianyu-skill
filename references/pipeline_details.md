# 实现细节与排错

## 1. 技术选型过程

最初尝试 browser-skill / computer-use 模拟点击「添加首图」，弹出 macOS 原生文件对话框后卡死：

- `osascript` 发按键 → 系统脚本权限被拒；
- 视觉子模型 `get_next_action` → 持续超时；
- CDP 端口 → 未启用；
- 后台按键 → 发到 Chrome 主窗口触发「查找」，而非文件对话框子窗口；
- `app._target` 指定 window_id → AX scope 仍锁主窗口。

结论：**原生文件对话框无法可靠自动控制**。改用 Playwright `setInputFiles()` 直接给 `input[type=file]` 赋值，彻底绕开弹窗。参考 GitHub `qtm-lgb/xianyu-quark`（2026-10 实测发布成功）。

## 2. 闲鱼发布页 DOM 映射

| 元素 | 选择器 | 操作 |
|---|---|---|
| 图片上传 | `input[type="file"]` | `setInputFiles(files)`；找不到时点「添加首图」 |
| 标题+描述 | `[contenteditable="true"]` | `keyboard.insertText('标题\n\n描述')` |
| 价格 | `input[placeholder="0.00"]` | `fill(price)` |
| 发布 | `button:has-text("发布")` | `click()` |
| 登录标志 | `input[type=file]` / `[contenteditable=true]` / 「添加首图」 | 任一出现即已登录 |

注意：闲鱼发布页**没有独立标题栏**，标题由描述第一行智能识别。所以 `title` 必须放在描述最前面。

## 3. 会话级 cookie（最关键的坑）

检查 `profile_fish/Default/Cookies`：

```python
# Chrome epoch = 1601-01-01；expires_utc=0 且 is_persistent=0 即会话级
select name, host_key, expires_utc, is_persistent from cookies
where host_key like '%goofish%'
```

`_tb_token_`、`cookie2`、`_samesite_flag_` 都是会话级，浏览器关闭即失效。所以：

- `login.js` 单独登录后关窗，`publish.js` 重开可能显示未登录；
- `run.js` 在**同一浏览器会话**里完成「等扫码 → 填表 → 发布」，是推荐入口；
- 实战中 profile 里会话 cookie 有时效窗口（几分钟内重开仍有效），但不稳定，别依赖。

## 4. 抓图与图片处理

抓图脚本：`~/WorkBuddy/2026-12-15-17-36-25/ae_pipeline_v2/fetch_taobao.js`

```bash
node fetch_taobao.js probe "https://item.taobao.com/item.htm?id=<ID>"  # 探测
```

- 必须传完整 URL（脚本解析 id）；天猫直接 curl 会返回验证页。
- 阿里 CDN 图片常是 WebP 内容、`.jpg` 扩展名 → `sips -s format jpeg` 转标准 JPG。
- 配置里图片路径用绝对路径最稳；相对路径按**配置文件所在目录**解析（`path.resolve(path.dirname(cfgPath), p)`）。

## 5. 命令速查

```bash
cd ~/.workbuddy/skills/lee-taobao-xianyu-skill
npm install
node scripts/login.js                                     # 首次扫码（可选，run.js 会自己等）
node scripts/run.js --config data/x.json --dry-run        # 预览，浏览器保持打开
node scripts/run.js --config data/x.json --price 198      # 带价正式发布
```

## 6. 发布规则（用户拍板）

- 价格默认留空，用户自己填；除非显式 `--price`。
- 正式发布前必须 dry-run 预览并经用户确认。
- 登录/扫码/刷脸必须用户本人完成。
- 发布是对外动作，不擅自提交。
