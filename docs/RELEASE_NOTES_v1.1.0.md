## BetterPrint v1.1.0

`v1.1.0` 是一次覆盖**硬件扫描直连、矢量 PDF 导出、全格式 Office 本地转换、独立打印架构与安全性加固**的重大功能与质量升级版本。

### 核心新功能

- **硬件扫描仪直扫与实时画质增强**：
  - 支持 Windows 原生 **WIA 1.0/2.0** 与 Linux / macOS **SANE（`scanimage`）** 直扫，覆盖平板逐页连扫与自动输稿器（ADF）批量扫描，支持扫描中止与分片读取；
  - 内置独立 **Web Worker** 离屏画质增强引擎，提供「原图 / 彩色增强（去阴影漂白纸底、保留红章彩图）/ 纯净黑白（省墨锐利字）」三种模式与按住对比原图预览。
- **矢量 PDF 拼版导出**：
  - 彩色导出 PDF 时对 PDF 来源页按 `CropBox` 采用 `pdf-lib` 无损矢量直嵌（保留可选中文字与原生清晰度）并按单元格严格裁剪；灰度导出或加密 PDF 自动安全回退 Chromium `printToPDF`。
- **Office 全格式本地转换管线**：
  - 支持直接导入 `.doc` / `.xls` / `.xlsx` / `.ppt` / `.pptx`（Windows 按 MS Office COM → WPS Office COM → LibreOffice 自动降级；macOS / Linux 支持本机 LibreOffice），支持并发独立任务目录与禁用宏安全防护；`.docx` 支持一键切换本机办公组件精准排版。
- **页码印章升级（按逻辑页 / 按整张纸切换）**：
  - 新增「按逻辑页 / 按整张纸」归属切换，在小册子、双页装订、试卷与 2/4 合 1 模式下各小页单元格独立印制页码，彻底杜绝页码重叠。
- **手动双面向导全面增强**：
  - 内置匹配当前纸张规格与方向的**出纸方向校准页**；
  - 完成页支持卡纸后**按张按面单张补打**（强制单份，不再重复打印原份数）；
  - 多份手动双面（`copies > 1`）遇奇数面时自动为每份补齐空白背面，翻面一次对齐无需抽纸；
  - 拖入即向导（首次导入自动弹出，可关闭）与跨平台文件关联（Windows NSIS / macOS / Linux）。
- **页面管理与交互效率**：
  - 支持网格方向键导航（`Shift` 扩展选择、`Home`/`End`、`Enter` 预览）、一键清空队列（支持 `Ctrl+Z` 撤销）、自定义页码范围实时校验提示与左侧文件栏真实 Office 格式徽标。

### 架构与质量改进

- **独立隐藏打印窗口与自定义同源协议**：通过 `app://` + `bp-job://` 协议分片暂存打印图像（突破大文档单条 IPC 上限），主进程显式传递 `pageSize` / `landscape` / `color` / `collate` 并防护窗口异常退出挂起。
- **关键缺陷修复**：修复 `.docx` 内置渲染横向压扁 25% 与降糊、PowerPoint COM 转换异常、WIA 2.0 输稿器误扫平板、SANE 完纸丢页、横向 2 页/面堆叠方向错误、双页装订背面装订线未镜像、并发异步导入状态覆盖、启动配置与打开文件竞态以及 macOS 菜单与原生窗口按钮适配。
- **安全与瘦身打包**：全面启用 `sandbox: true`、专用极简打印预加载、严格导航拦截与全局防误拖导航、`file:read` 交互路径授权与 UNC 路径阻断、设置文件原子写入与顶层 `ErrorBoundary`；安装包剔除 ~64 MB 冗余渲染端 `node_modules`。
- **工具链与测试**：升级至 Node 26 Active LTS / Electron 45 / Vite 8 / TypeScript 7 / React 19 / Vitest 5，新增 10 套 53 项单元测试与 PR CI 校验。

### 下载

| 文件 | 适用 |
| --- | --- |
| `BetterPrint-1.1.0-x64-Setup.exe` | Windows 10 / 11 安装版（Intel / AMD，支持文件关联与打开方式） |
| `BetterPrint-1.1.0-arm64-Setup.exe` | Windows 10 / 11 安装版（ARM，支持文件关联与打开方式） |
| `BetterPrint-1.1.0-x64-Portable.exe` | Windows 免安装版（Intel / AMD，绿色单文件） |
| `BetterPrint-1.1.0-arm64-Portable.exe` | Windows 免安装版（ARM，绿色单文件） |
| `BetterPrint-1.1.0-arm64.dmg` | macOS（Apple Silicon） |
| `BetterPrint-1.1.0-x64.dmg` | macOS（Intel） |
| `BetterPrint-1.1.0-x86_64-Linux.AppImage` | Linux x86_64 |
| `BetterPrint-1.1.0-arm64-Linux.AppImage` | Linux ARM64 |

### 反馈

遇到问题或有功能建议请提交 [issue](https://github.com/xingtuan416/BetterPrint/issues)。
