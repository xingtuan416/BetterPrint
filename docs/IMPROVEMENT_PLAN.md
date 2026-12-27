# BetterPrint 改进计划

> 这是一份可逐项勾选执行的路线图。做完一项勾一项 ✅。
> 排序原则：**P0 先把基础做干净、把仓库搬上 GitHub** → P1 传播物料 → P2 代码健康 → P3 打印质量攻坚。

| 主线 | 阶段 | 目标 | 当前状态 |
| --- | --- | --- | --- |
| 🚀 上线 | P0 | 仓库干净、图标齐、tag 一次自动出三平台双架构安装包 | ✅ 全部完成 |
| 📣 传播 | P1 | README / GIF / 双语 / 仓库基建 / 发帖物料 | ✅ 物料就绪 |
| 🔧 健康 | P2 | 撤销 / 内存 / 打印时序 / 键盘导航 / 更新机制 | 🔄 核心项已完成 |
| ✨ 质量 | P3 | 矢量拼版导出 + Office 精确转换 + 校准页 + 卡纸补打 | ✅ 核心能力已实现 |

---

## P0 基础与上线（✅ 已全部完成）

### - [x] P0-1 应用图标

> ✅ 已完成（2026-09-06）：`build/icon.png`（512×512 透明底）+ `build/icon.ico`（16–256 多尺寸）已就位，并经 `electron-builder` 验证嵌入 exe；标题栏同步复用 `src/renderer/public/icon.png`。

### - [x] P0-2 上线前卫生修复

> ✅ 已完成（2026-09-06）：
> - **单实例锁**：`src/main/index.ts` 已启用 `app.requestSingleInstanceLock()`，二次启动唤起已有窗口并转发命令行打开的文件路径；
> - **Blob URL 自动回收**：`src/renderer/src/stores/docStore.ts` 订阅状态变化，不再被当前页面列表与撤销/重做历史引用的位图立即 `URL.revokeObjectURL`；
> - **CI 类型检查**：`.github/workflows/release.yml` 已接入 `npm run typecheck`。

### - [x] P0-3 portable 免安装版

> ✅ 已完成（2026-09-06）：`electron-builder.yml` 已配置 `nsis` 与 `portable` 双目标，分别产出 `BetterPrint-${version}-${arch}-Setup.exe` 与 `BetterPrint-${version}-${arch}-Portable.exe`。

### - [x] P0-4 LICENSE 与仓库元信息

> ✅ 已完成（2026-09-06）：采用 **GPL-3.0**（SPDX：`GPL-3.0-or-later`），作者署名 `xingtuan`。
> 建议 GitHub About 描述：`没有双面打印机？跟着提示翻面即可双面打印。Electron 打印助手：小册子 / 书页 / 试卷版式，本地处理不上传。`
> 建议 topics：`electron` `printing` `duplex-printing` `booklet` `imposition` `windows` `pdf` `docx` `printer`

### - [x] P0-5 git 初始化与推送

> ✅ 已完成（2026-09-06）：仓库已创建并推送至 https://github.com/xingtuan416/BetterPrint 。

### - [x] P0-6 GitHub Actions 三平台双架构自动发布

> ✅ 已完成（2026-09-06）并升级为两阶段双架构发布流（commit `a957af2`）：
> - `build` 矩阵（`fail-fast: false`）：在 `windows-latest`（`x64` / `arm64`）、`macos-latest`（`arm64` / `x64`）、`ubuntu-latest`（`x64` / `arm64`）上运行 Tag 版本一致校验 → `npm ci` → `npm run typecheck` → `npm test` → `npx electron-vite build` → `npx electron-builder --publish never --${arch}`；
> - `release` 任务：汇总全部产物并通过 `softprops/action-gh-release@v2` 一次性发布，去除多余 `.blockmap`/`.yml` 文件；
> - Linux 仅构建 `AppImage`（`electron-builder` 将 `--x64` 命名为 `x86_64`）；
> - macOS 两个架构均由 `macos-latest`（Apple Silicon）直接产出（注：GitHub Actions 已退役 `macos-13` Intel runner，无需再单独配置）。
> - macOS 包未签名：macOS 15 Sequoia 及以上系统已移除「右键 → 打开」绕过方式，首次启动需在「系统设置 → 隐私与安全性」点击「仍要打开」（已在 README 注明）。

### - [x] P0-7 首个 Release（v1.0.0）

> ✅ 已发布（2026-09-06）：https://github.com/xingtuan416/BetterPrint/releases/tag/v1.0.0
> 三平台双架构共 8 个产物全部构建成功（Windows x64/arm64 Setup & Portable、macOS arm64/x64 DMG、Linux x86_64/arm64 AppImage）。
> 后续已升级 `.github/workflows/release.yml`：自动按 `docs/RELEASE_NOTES_<tag>.md` 匹配发布说明（不存在时回退 GitHub 自动生成），并补充了 `push/PR` 的 `ci.yml` 校验流。

---

## P1 GitHub 传播物料（✅ 已全部就绪）

### - [x] P1-1 README 首屏重写与演示动图

> ✅ 已完成（2026-09-06）：文案重写 + 三步截图（`docs/images/step-1~3.png`）+ 演示动图（`docs/images/demo.gif`），并已同步最新功能与核实后的打印/系统规则。

### - [x] P1-2 双语与截图

> ✅ 已完成：`README_EN.md`（完整英文版）与 `README.md` 保持结构与内容一致并互链。

### - [x] P1-3 仓库基建

> ✅ 已完成：`CHANGELOG.md`（Keep a Changelog 1.1.0 格式）、Issue 表单模板（`bug_report.yml`、`feature_request.yml`、`config.yml`）。
> 注意：`config.yml` 引用了 Discussions，需在仓库 Settings → General → Features 勾选启用 Discussions。

### - [x] P1-4 第一波发帖物料

> ✅ 发帖清单与 FAQ 预写已整理至 [PROMOTION.md](PROMOTION.md)，待实际发帖执行与收集用户反馈。

---

## P2 代码健康（每项独立，按需推进）

### - [x] P2-1 撤销栈零拷贝优化（已完成 O(1) 结构共享；命令模式按需）

- **现状**：`docStore.ts` 已明确不可变不变量，每次变更保存 `{ sources, pages }` 数组引用快照（O(1) 结构共享，不再深拷贝页面对象或位图，上限 50 步）；配合状态订阅自动回收无引用 Blob URL。
- **后续可选**：若未来出现数千页超大文档频繁编辑，再考虑进一步演进为命令模式 `Cmd { do(); undo() }`。

### - [x] P2-2 打印窗口独立化

> ✅ **已全部完成**：
> - 新增主进程 `src/main/services/print.ts` 与专用渲染入口 `src/renderer/print.html`（`printMain.ts` + `print.css`）；
> - 实体打印、校准页与灰度 PDF 导出全部在独立隐藏 `BrowserWindow`（`show: false`、`parent: mainWin`、`sandbox: true`）中渲染执行，用完立即 `destroy()`；
> - 由 `webContents.print` 真实回调驱动向导流程，精准识别取消与失败，彻底删除了主窗口 `body.printing` 隐藏 UI 方案与 `sleep`。

### - [x] P2-3 键盘导航与焦点高亮

> ✅ 已完成：`PageGrid.tsx` 已实现网格聚焦（`tabIndex={0}`）、方向键移动活动页、Shift+方向键扩展选择、`Home`/`End` 跳转首尾页、`Enter` 打开单页大图预览、`.page-card.keynav` 可见焦点高亮，以及全局 `Esc` / `Ctrl+Z` / `Ctrl+Y` / `Ctrl+A` / `Delete` 快捷键。

### - [ ] P2-4 大文档内存与自动更新（已完成基础更新检查）

- **已完成**：
  - 主进程 `services/updater.ts` 查询 GitHub Releases API 比较 SemVer 版本号，右侧栏提供「检查更新」；
  - `stores/assetGc.ts` 统一追踪并回收无引用 Blob URL 与 `pdfSourceStore` 源 PDF 字节；
  - 工具链与工程基建全面升级：Node **26 Active LTS**（`.nvmrc`）、Electron 45、electron-vite 6 / Vite 8（Rolldown）、TypeScript 7、React 19、Vitest 5（完整核心/安全/状态回归单测套件）、跨平台 PR CI（`ci.yml` 覆盖 `ubuntu-latest` + `windows-latest`）、`src/shared/` 契约层、自定义特权 `app://` 协议 + `pdfjs` 全量资产打包、`sandbox: true` + 独立极简打印 Preload + 分级 CSP + 异步白名单 I/O 与模块化 CSS。
- **待做**：
  - 大文档位图优化：PageItem 保留源信息，改为「可见窗口 LRU 缓存 + 缩略图降采样」；
  - 静默自动更新：按需接入 `electron-updater`（需配合 release 保留 `latest.yml` / `.blockmap` 并考虑代码签名）。

---

## P3 打印质量与核心体验攻坚（✅ 核心功能已全部实现）

### - [x] P3-1 PDF 矢量拼版导出（导出已完成；直接矢量打印待续）

> ✅ **矢量 PDF 导出已完成**：
> - 新增 `src/renderer/src/engine/vectorPdf.ts`（基于 `pdf-lib`）与 `loaders/pdf.ts` 中的 `pdfSourceStore` 源字节缓存；
> - 导出 PDF（彩色模式）时，PDF 来源页通过 `embedPage()` + `drawPage()` 原样矢量嵌入（文字可选中复制、清晰度对齐原生），正确处理 PDF 左下原点 Y 轴翻转、旋转锚点及源 PDF `/Rotate` 属性；Word 内置渲染页与图片页通过 `embedJpg()` 嵌入；
> - 灰度模式导出或异常时自动回退 Chromium `printToPDF` 以保留灰度效果。
> - **后续可加强**：直接发送打印机路径目前仍经 Chromium DOM 位图打印（长边上限 2200px，A4 约 190–200 DPI），后续可结合 P2-2 探索原生 PDF 直发打印机。

### - [x] P3-2 通用 Office 精确转换管线（超额完成）

> ✅ **已提前实现并扩展至跨平台 Office 全家桶**：
> - 新增 `src/main/services/convert.ts` 与 `resources/scripts/convert.ps1`（`electron-builder.yml` 仅打入 Windows 包）；
> - 支持 `.doc` / `.docx` / `.xls` / `.xlsx` / `.ppt` / `.pptx`：Windows 按「MS Office COM → WPS Office COM → LibreOffice headless」优先级自动转 PDF，macOS / Linux 支持自动探测本机 LibreOffice 转换（含 90 秒超时强杀与临时文件自动清理）；
> - `.docx` 默认保留内置快速渲染，右侧栏新增「用本机 Office/WPS 转换 Word（更精确）」开关供按需切换；
> - 同步实现「拖入即向导」（默认开启）与 Windows NSIS 安装版文件关联（双击 / 右键「打开方式」直达）。

### - [x] P3-3 出纸方向校准页

> ✅ **已完成**：新增 `src/renderer/src/engine/calibration.ts`（按当前纸型与方向以 200 DPI 动态绘制校准页 ①/②），并在 `DuplexWizard.tsx` 翻面步骤集成「打印第 1 面校准页 → 已翻面，打第 2 面」两步验证流程，配合奇数面逆序抽纸提醒大幅降低首次打错风险。

### - [x] P3-4 卡纸按张补打

> ✅ **已完成**：`DuplexWizard.tsx` 完成页支持按物理纸张序号（1 至总张数）与正/反面精准补打单面（末张反面为空白时自动禁止补打反面），复用 `PrintPreview.tsx` 的 `single` 批次渲染能力。

### - [x] P3-5 硬件扫描直连与离屏画质增强

> ✅ **已完成**：新增 `src/main/services/scanner.ts`、`resources/scripts/scan.ps1`、`src/renderer/src/engine/scanEnhance.ts`（含 Web Worker）与 `src/renderer/src/features/scan/ScanModal.tsx`，支持 Windows WIA / Linux·macOS SANE 平板与输稿器扫描（含中途取消与 PNG `pHYs` DPI 识别）及「原图 / 彩色增强 / 纯净黑白」实时对比预览。

---

## 下一阶段优先级（v1.1 发布与后续）

1. **发布 v1.1.0**：编写 `docs/RELEASE_NOTES_v1.1.0.md`、升级 `package.json` 版本号并打 `v1.1.0` tag（`release.yml` 已自动匹配按 tag 命名的发布说明）；
2. **P1-4 社区发布与真实打印机收集**：对照 [PROMOTION.md](PROMOTION.md) 发布首批介绍帖，收集不同打印机型号的真实反馈；
3. **打印上限与体验增强**：
   - 直接打印的矢量 PDF 原生输出调研；
   - 大文档 LRU 内存优化与静默自动更新（P2-4）；
   - 页面水印、加密 PDF 密码支持与代码签名。
