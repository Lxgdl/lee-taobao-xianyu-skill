# lee-taobao-xianyu-skill

> 淘宝/天猫/1688 商品链接 → 闲鱼网页版自动上架。用户级技能，跨工作区可用。

## 它能做什么

把商品链接变成闲鱼在售商品，自动化这三件事：

- **自动填标题**：标题放在描述第一行，闲鱼系统自动识别。
- **自动上传图片**：用 Playwright `setInputFiles` 直接给上传控件赋值，绕开 macOS 系统文件对话框。
- **自动填描述**：品牌、型号、成色等系统自动识别。

**价格留空给你自己定**——这是刻意设计，不擅自定价。正式发布前必须先 dry-run 预览、你确认无误后才提交。

## 触发词

「上闲鱼」「搬到闲鱼」「闲鱼上架」「自动上架」「taobao一键闲鱼」，或直接点名 `lee-taobao-xianyu-skill`。

## 文件结构

```
lee-taobao-xianyu-skill/
├── SKILL.md                    # 技能说明（触发词、流程、边界）
├── README.md                   # 本文件
├── scripts/
│   ├── lib.js                  # 浏览器启动、登录态、工具函数
│   ├── run.js                  # 一体化脚本（登录→传图→填表→发布）★推荐
│   ├── publish.js              # 独立发布脚本
│   └── login.js                # 独立登录脚本
├── data/
│   └── example.json            # 商品配置示例
├── references/
│   └── pipeline_details.md     # 实现细节与排错
└── .gitignore                  # 排除登录态/截图/依赖
```

## 快速开始

```bash
cd ~/.workbuddy/skills/lee-taobao-xianyu-skill
npm install
node scripts/run.js --config data/你的商品.json --dry-run   # 先预览
node scripts/run.js --config data/你的商品.json --price 198 # 确认后带价发布
```

首次运行会弹出 Chrome 窗口，需要你用闲鱼 APP 扫码 + 刷脸登录（必须本人操作）。

## 关键技术点

Playwright `input.setInputFiles()` 绕开系统原生文件对话框——这是它比 browser-skill / GUI 自动化可靠的原因（后者会卡在 macOS 文件选择器，系统脚本权限、视觉模型、CDP 都不可用）。

闲鱼登录 cookie 是**会话级**的，关浏览器就失效，所以登录和发布必须在同一个浏览器会话完成（`run.js` 就是为此设计）。

## 来源

基于 GitHub 已验证项目 `qtm-lgb/xianyu-quark` 的 DOM 方案，结合本地实战踩坑固化。

GitHub: https://github.com/Lxgdl/lee-taobao-xianyu-skill
