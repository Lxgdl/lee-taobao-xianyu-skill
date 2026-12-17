---
name: lee-taobao-xianyu-skill
description: 淘宝/天猫/1688 商品链接一键搬到闲鱼网页版自动上架。自动抓主图、自动填标题与描述、自动上传图片，价格留空由用户自定。当用户给出淘宝/天猫/1688 商品链接并说「上闲鱼」「搬到闲鱼」「发到闲鱼」「闲鱼上架」「自动上架」「taobao一键闲鱼」，或点名 lee-taobao-xianyu-skill 时使用。覆盖：抓原图 → 生成商品配置 → Playwright 自动填表传图 → dry-run 预览 → 用户定价格并确认 → 正式发布。核心用 setInputFiles 绕开 macOS 系统文件对话框，解决 browser-skill/GUI 自动化卡死的问题。
agent_created: true
---

# 淘宝/天猫链接 → 闲鱼自动上架

## 一、定位与硬边界

把一条淘宝 / 天猫 / 1688 商品链接变成闲鱼在售商品。核心能力是**自动填标题、自动传图、自动填描述**，价格交给用户自己定。

**不可越界的规则：**

- **价格永远留空**（除非用户在命令里显式给 `--price`），由用户在浏览器里自己填或明确告知数字。这是用户拍板的规则。
- **提交发布前必须让用户过目确认**：先跑 `--dry-run` 出预览截图，用户确认无误后才正式发布。上架是对外动作，不擅自提交。
- **登录必须用户本人扫码 + 刷脸**，助手不代扫、不代填验证码。
- 只走闲鱼网页版 `https://www.goofish.com/publish`，不碰 `seller.goofish.com` 卖家工作台（发布页结构不同）。
- 流程终点是「表单已填好、浏览器保持打开、用户自己点发布」或「用户确认后脚本点发布」。

## 二、为什么用 Playwright（关键决策）

之前用 browser-skill / GUI 模拟点击会卡死在 macOS 原生文件对话框：

- 系统脚本权限被拒（`osascript` 无法发按键）；
- 视觉子模型持续超时；
- CDP 端口未启用；
- 后台按键发错窗口（触发 Chrome 查找而非文件对话框）。

**正解**：Playwright 的 `input.setInputFiles()` 直接给上传控件赋值，完全绕开系统弹窗。参考了 GitHub 已实测验证的项目 `qtm-lgb/xianyu-quark`（2026-10 真实发布成功），DOM 方案与当前闲鱼发布页一致。

## 三、固定路径

| 项 | 路径 |
|---|---|
| 技能根目录 | `~/.workbuddy/skills/lee-taobao-xianyu-skill/` |
| 核心脚本 | `scripts/run.js`（一体化，推荐）、`scripts/publish.js`、`scripts/login.js`、`scripts/lib.js` |
| 商品配置 | `data/*.json`（一商品一配置，`--config` 指定） |
| 登录态 | `<技能根>/profile_fish/`（**含会话 cookie，绝不提交到 GitHub**） |
| 预览截图 | `<技能根>/out/` |
| 发布页 | `https://www.goofish.com/publish` |

依赖：`npm install`（playwright ^1.66.0）+ 本机 Chrome（`channel: 'chrome'`）。

## 四、触发方式

用户给出淘宝/天猫/1688 商品链接并说「上闲鱼」「搬到闲鱼」「闲鱼上架」「自动上架」「taobao一键闲鱼」，或点名 `lee-taobao-xianyu-skill` 时，直接进入流程，不再追问是否开始。

## 五、完整流程

### 1. 抓商品数据

用已验证的淘宝抓图脚本（来自 `ae-image-pipeline` 流水线）：

```bash
cd ~/WorkBuddy/2026-12-15-17-36-25/ae_pipeline_v2
node fetch_taobao.js probe "<商品链接>"     # 探测标题+主图清单
```

- 链接要传完整 URL（脚本要解析 id），可先用纯净链接 `https://item.taobao.com/item.htm?id=<ID>`。
- 天猫页面直接 `curl` 拿不到主图（返回验证页），走 probe。
- 下载主图后注意：阿里 CDN 常返回 **WebP 内容但扩展名是 .jpg**，用 `sips -s format jpeg` 转成标准 JPG 再上传。

### 2. 写商品配置

复制 `data/example.json`，一商品一份。图片路径支持绝对路径或相对配置文件所在目录的相对路径。

```json
{
  "title": "商品标题（会放描述第一行，被闲鱼识别为标题）",
  "desc": "补充描述文案",
  "images": ["图片1绝对路径", "图片2绝对路径"]
}
```

### 3. 登录（首次）

```bash
cd ~/.workbuddy/skills/lee-taobao-xianyu-skill
node scripts/login.js
```

弹出 Chrome 窗口 → 用户用闲鱼 APP 扫码 + 刷脸。检测到发布表单出现即登录成功。

⚠️ **会话级 cookie 坑**：闲鱼关键登录 cookie（`_tb_token_`、`cookie2`、`_samesite_flag_` 等）是会话级（`is_persistent=0`），浏览器一关就失效。**因此登录和发布必须在同一个浏览器会话完成**——优先用 `run.js`（它会在同一会话里等扫码→填表→发布）。单独 `login.js` 登录后再关窗重开，登录态可能已失效。

### 4. dry-run 预览（必做）

```bash
node scripts/run.js --config data/<商品>.json --dry-run
```

- 脚本自动检测登录态（未登录会等扫码），自动传图、填标题描述，价格留空。
- 产出 `out/preview_<时间戳>.png`，用 present_files 呈现给用户确认。
- dry-run 时浏览器保持打开，用户可直接填价格、检查内容。

### 5. 正式发布（用户确认后）

两种方式：
- 用户在打开的浏览器里自己填价格、点「发布」（最稳）；
- 或用户给价格后：`node scripts/run.js --config data/<商品>.json --price 198`（脚本会重开浏览器、复用登录态、带价发布）。

## 六、闲鱼发布页 DOM 映射（实测）

| 字段 | 定位方式 |
|---|---|
| 图片上传 | `input[type="file"]`，用 `setInputFiles(files)`；找不到时先点「添加首图」让 input 出现 |
| 标题+描述 | `[contenteditable="true"]` 富文本框，第一行放标题（系统智能识别），用 `keyboard.insertText` |
| 价格 | `input[placeholder="0.00"]` |
| 发布按钮 | `button[type="submit"]` 或 `button:has-text("发布")` |
| 登录成功标志 | `input[type=file]` 或 `[contenteditable=true]` 或「添加首图」出现 |

## 七、关键踩坑

1. **系统文件对话框不可控** → 用 `setInputFiles`，别再尝试 cmd+shift+G / osascript / 视觉子模型。
2. **会话级 cookie** → 登录+发布必须同会话（`run.js` 一体化）。
3. **图片路径** → 配置里用绝对路径最稳；相对路径按配置文件所在目录解析。
4. **WebP 伪装 JPG** → 下载后 `sips -s format jpeg` 转换。
5. **headless 会触发风控/登录失效** → 用 `headless: false`。
6. **profile_fish 含会话 cookie** → 已加入 `.gitignore`，绝不提交。

## 八、命令速查

```bash
cd ~/.workbuddy/skills/lee-taobao-xianyu-skill
npm install                                              # 首次
node scripts/login.js                                    # 首次扫码
node scripts/run.js --config data/<商品>.json --dry-run  # 预览（必做）
node scripts/run.js --config data/<商品>.json --price 198 # 带价发布
```

详细实现与排错见 `references/pipeline_details.md`。
