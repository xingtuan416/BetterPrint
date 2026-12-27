# BetterPrint 技术架构文档

## 1. 总体架构

```
┌─────────────────────────────────────────────────────────────────────────┐
│                            Electron 45 应用                              │
│                                                                         │
│                     ┌─────────────────────────────┐                     │
│                     │  src/shared (共享契约层)      │                     │
│                     │  · ipc.ts    (通道与类型)    │                     │
│                     │  · formats.ts (扩展名白名单) │                     │
│                     └──────────┬────────┬─────────┘                     │
│                                │        │                               │
│  ┌───────────────────────┐     │ IPC    │     ┌──────────────────────┐  │
│  │       主进程           │ ◄───┴────────┴───► │      主渲染进程       │  │
│  │    src/main/          │   contextBridge    │  src/renderer/src/   │  │
│  │                       │     window.api     │     (React 19)       │  │
│  │ · index.ts  (生命周期) │                    │ · features/workspace │  │
│  │ · security.ts (CSP)   │                    │ · features/pages     │  │
│  │ · openQueue.ts (队列) │                    │ · features/print     │  │
│  │ · ipc/index.ts (路由) │                    │ · features/scan      │  │
│  │ · services/           │                    │ · hooks/useAppEffects│  │
│  │   · convert / scanner │   ┌─────────────┐  │ · stores/ (Zustand)  │  │
│  │   · settings / updater│   │ 隐藏打印窗口 │  │ · engine/ (纯引擎)    │  │
│  │   · print ────────────┼─► │ (print.html)│  └──────────────────────┘  │
│  └──────┬──────────┬─────┘   └─────────────┘                            │
└─────────┼──────────┼────────────────────────────────────────────────────┘
          │          │
   ┌──────▼──────┐   ├────────────────────┐
   │ 系统文件系统 │   │ 系统打印服务        │
   └─────────────┘   ├────────────────────┤
                     │ 硬件扫描仪          │ (Win WIA / Linux·macOS SANE)
                     ├────────────────────┤
                     │ 本机 Office / WPS  │ (Windows COM)
                     │ / LibreOffice      │ (Win / macOS / Linux CLI)
                     └────────────────────┘
```

**分层职责**

| 层 / 进程 | 目录 | 职责 |
| --- | --- | --- |
| 共享契约层 | `src/shared/` | 全应用唯一事实源：IPC 通道常量与完整请求/响应/API 类型（`ipc.ts`）、文档支持扩展名与正则/过滤器（`formats.ts`） |
| 主进程 | `src/main/` | 窗口生命周期、单实例锁与 macOS 菜单适配（`index.ts`）、分级 CSP / 导航锁定 / 交互路径授权（`security.ts`）、文件打开队列（`openQueue.ts`）、薄 IPC 路由与入参校验（`ipc/index.ts`）以及 5 个领域服务（`services/{convert,print,scanner,settings,updater}.ts`） |
| 预加载 | `src/preload/` | 在 `sandbox: true` 下实现 `AppApi` 契约，通过 `contextBridge` 暴露白名单 API 与 `webUtils.getPathForFile`（自动登记拖拽文件授权） |
| 主渲染进程 | `src/renderer/src/` | 按业务域切分的 UI 与客户端引擎：`features/workspace`、`features/pages`（拆出卡片、菜单与 3 个交互 Hook）、`features/print`（拆出 `printRules.ts` 纯逻辑、向导视图与面板区块）、`features/scan`（硬件扫描与实时增强工作台）、`stores/`（串行导入队列、状态、资源 GC）与纯算法 `engine/`（含扫描增强 Web Worker） |
| 隐藏打印窗口 | `src/renderer/print.html` | 按需创建的轻量无 React 渲染面（`printMain.ts` + `print.css`），专职承载 `webContents.print` 与灰度 `printToPDF`，按单元格裁剪并逐页应用灰度滤镜，用完立即销毁 |

## 2. 技术选型（2026 Active LTS 现代工具链）

| 选型 | 版本（package.json） | 用途与理由 |
| --- | --- | --- |
| Node.js | **26 Active LTS** (`.nvmrc`) | 最新长期支持版（Active LTS 至 2027-10，EOL 2029-04）；`engines.node >= 24.0.0` |
| Electron | `^45.5.0` | 桌面壳（Chromium 156 + V8 15.6 + Node 24.22），ASAR 冷读优化、严格沙箱与系统打印 API |
| `electron-vite` + `vite` | `^6.0.0` / `^8.4.0` | 基于 **Rolldown + Oxc + Lightning CSS** 的超高速三端多入口构建（渲染端构建 < 300ms） |
| TypeScript | `^7.0.2` | Go 原生 `tsc` 类型检查，开启 `strict` + `noUnusedLocals` + `noUnusedParameters` |
| React + Zustand | `^19.3.1` / `^5.1.0` | 现代轻量 UI 与不可变状态管理，O(1) 结构共享撤销栈 |
| `pdfjs-dist` | `^6.5.438` | Mozilla PDF.js v6（独立 Worker 打包，通过 `PDFDocumentLoadingTask.destroy()` 回收资源） |
| `pdf-lib` | `^1.17.1` | 矢量 PDF 拼版导出（无损嵌入源 PDF 页面，兼容位图混排） |
| `docx-preview` + `html-to-image` | `^0.4.1` / `^1.11.13` | 零依赖 `.docx` 内置快速渲染与 DOM 栅格化 |
| Vitest | `^5.1.2` | 基于 Vite 8 的极速单元测试（覆盖 `layout`、`pagenum`、`printRules`、`vectorPdf`、`convert`、`updater`、`scanner`、`scanEnhance`、`reorderPages`、`security`、`uiStore`） |
| `electron-builder` | `^26.18.0` | 跨平台打包（Windows NSIS / Portable、macOS DMG、Linux AppImage）与按平台 `extraResources` 隔离 |

## 3. 文档加载、转换与统一页面模型

### 3.1 统一页面模型（`src/renderer/src/types.ts`）

所有格式文档最终归一化为 `PageItem`：

```ts
export type PageKind = 'pdf' | 'docx' | 'image'

export interface PageItem {
  id: string
  sourceId: string          // 来源文件 ID（关联 SourceFile 与 pdfSourceStore）
  sourcePage: number        // 来源文件中的原始页码（从 1 开始）
  kind: PageKind
  rotation: 0 | 90 | 180 | 270
  url: string               // JPEG Blob URL（长边上限 2200px，A4 约 190–200 DPI）
  wpx: number
  hpx: number
  wmm: number               // 未旋转的逻辑物理尺寸（mm）
  hmm: number
}
```

### 3.2 导入管线与资源回收（`stores/importService.ts` + `stores/assetGc.ts`）

- **统一扩展名来源**：`src/shared/formats.ts` 集中定义 `SUPPORTED_EXTS`、`OFFICE_CONVERT_EXTS`、`OPEN_EXTS_SET`、`FILE_ACCEPT_ATTR` 与 `SUPPORTED_EXT_REGEX`，对话框、拖拽、插入/替换、启动队列与 `file:read` 共享同一份白名单。
- **双重内存回收**：`createAssetGc()` 订阅 `useDocStore`，每次变更汇总 `pages`、`past`、`future` 中的活跃 `url` 与 `sourceId`，立即释放无引用的 Blob URL 并调用 `prunePdfSources(sourceIds)` 清理源 PDF 字节。

### 3.3 跨平台本机文档转换与硬件扫描

- **Office 转换**（`src/main/services/convert.ts` + `resources/scripts/convert.ps1`）：
  - **Windows**：按 **MS Office COM → WPS Office COM → LibreOffice CLI** 优先级自动探测，主引擎失败时按链自动降级；脚本禁用宏（`AutomationSecurity = 3`）与交互弹窗、PowerPoint 不隐藏主窗口以避免 COM 异常；
  - **macOS / Linux**：调用本机 **LibreOffice**（每次任务使用独立临时目录与 `-env:UserInstallation` Profile，支持并发转换不冲突）；
  - 统一 90 秒超时并按进程树强杀，临时目录在 `finally` 中整体清理。
- **硬件扫描与画质增强**（`src/main/services/scanner.ts` + `resources/scripts/scan.ps1` + `engine/scanEnhance.ts` + `engine/scanEnhanceWorker.ts`）：
  - **Windows**：通过系统内置 WIA COM 直扫，兼容 WIA 2.0 Flatbed/Feeder 子项与 WIA 1.0 设备属性，自动识别是否支持输稿器（ADF）并在循环内释放 COM 引用；
  - **Linux / macOS**：基于 SANE `scanimage`，自动探测设备真实 `--source`/`--mode` 选项并在 ADF 完纸退出时完整保留已扫页面；
  - **画质增强**：局部背景归一化与去灰漂白算法在独立 **Web Worker** 中通过 `Transferable` 离屏异步运行（主进程自定义 `app://` 特权协议保障打包态同源启动，不可用时自动回退主线程），支持「原图 / 彩色增强 / 纯净黑白」实时对比预览。

## 4. 打印布局引擎（`src/renderer/src/engine/layout.ts` + `engine/pagenum.ts`）

纯函数 `buildSheets(pages, settings, selectedIds) → Sheet[]`，支持 `standard`（1 / 2 / 4-up，横向 2 页/面左右并排）、`booklet`（横向骑马钉，4 的倍数补白）、`book`（2 页阅读序，0–20mm 装订线且背面自动镜像至右侧）、`exam`（`fold` A3 横向骑马钉 / `compact` 纵向 2 合 1）；每个 `Placement` 同时提供 `cellX/cellY/cellW/cellH` 用于单元格裁剪与页码定位，并提供 `describeRangeIssue` 做自定义范围实时校验。

页码印章由 `computeSheetStamps` 统一计算（预览、隐藏打印窗口、矢量导出三处共用唯一事实源），支持「**按逻辑页**」（每个小页单元格独立印制，杜绝拼版重叠）与「**按整张纸**」两种归属模式。

翻转边与分批规则集中在 `src/renderer/src/features/print/printRules.ts`：
- 横向左右翻页（小册子 / A3 对折试卷 / 书页左右排列）→ **沿短边翻转**；
- 纵向左右翻页（书页上下排列 / 紧凑 2 合 1 试卷）→ **沿长边翻转**；
- 双面物理纸张数 `Math.ceil(sidesCount / 2)`，正面批取偶数下标面、反面批取奇数下标面（打印面朝下时逆序发送）；当手动双面 `copies > 1` 且单份为奇数面时，软件自动为每份补齐空白背面并展开正反批次（发送打印机传 `copies: 1`），保证多份翻面完全对齐。

## 5. 独立隐藏打印窗口与矢量导出管线

- **实体打印与灰度 PDF 导出**（`src/main/services/print.ts` + `src/renderer/print.html` + `printMain.ts`）：
  - 主进程按需创建隐藏 `BrowserWindow`（`show: false`、`parent: mainWin`、`sandbox: true`、`applyWindowSecurity`），通过 `IPC.PRINT_WINDOW_RENDER` / `IPC.PRINT_WINDOW_READY` 握手确保位图全部 `decode()` 后执行 `webContents.print`（显式传 `pageSize` / `landscape` / `color` / `collate`）或 `printToPDF`；
  - 真实回调 `{ success, reason }` 叠加 `closed` / `render-process-gone` 防挂起保护，完成后在 `finally` 中立即 `destroy()`；灰度滤镜下沉至单页图片避免多页合成层截断。
- **彩色矢量 PDF 导出**（`src/renderer/src/engine/vectorPdf.ts`）：
  - 基于 `pdf-lib`，PDF 来源页按 `getCropBox()` 无损 `embedPage` + `drawPage`（保留可选中文字与矢量线条），Word/图片页 `embedJpg`，内容均按单元格 `clip` 裁剪；检测到加密 PDF 时主动抛错回退位图导出，防止静默产出空白损坏页。

## 6. IPC 通道与安全基线

- **唯一契约**：`src/shared/ipc.ts` 统一声明全部 24 个 IPC 通道常量 `IPC.*` 与 `AppApi` 接口，预加载脚本 `src/preload/index.ts` 直接以 `const api: AppApi` 强类型实现，编译期杜绝三端签名漂移。
- **Electron 45 适配**：`webContents.getPrintersAsync()` 返回的 `PrinterInfo` 采用 `{ name, displayName, description }`（上游 Electron 35+ 已移除 `status` / `isDefault`）。
- **安全基线**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、分级 CSP、禁止未授权弹窗与外部/任意 `file://` 导航（含全局防误拖导航）；`file:read` 实施扩展名白名单 + UNC 网络路径拒绝 + 先 `stat` 后读 + 256 MB 体积上限 + 交互路径白名单授权；设置文件采用原子写（`.tmp` + `rename`）；`shell:openUrl` 仅放行 `https://github.com/`。

## 7. 目录结构

```
src/
├── shared/
│   ├── formats.ts              # 统一文档扩展名、白名单集合、accept 与正则
│   └── ipc.ts                  # IPC 通道常量与主/预加载/渲染共享类型契约
├── main/
│   ├── index.ts                # 应用生命周期、单实例锁、macOS 菜单与主窗口创建
│   ├── security.ts             # 分级 CSP 注入、严格导航拦截与本地文件路径授权表
│   ├── openQueue.ts            # CLI argv / second-instance / open-file 就绪感知队列
│   ├── ipc/index.ts            # 薄 IPC 路由层与运行时入参校验
│   └── services/
│       ├── convert.ts          # 跨平台 Office / WPS / LibreOffice → PDF 服务（支持并发隔离与自动降级）
│       ├── print.ts            # 独立隐藏打印窗口服务（显式纸型/方向/色彩与防挂起保护）
│       ├── scanner.ts          # 跨平台硬件扫描服务（Windows WIA / Linux·macOS SANE）
│       ├── settings.ts         # 异步原子写入设置 JSON 持久化服务
│       └── updater.ts          # SemVer（含预发布标签）比较与 GitHub Releases 检查服务
├── preload/
│   └── index.ts                # sandbox: true 兼容的强类型 AppApi 桥接
└── renderer/
    ├── index.html / print.html # 主应用与独立打印窗口双入口
    └── src/
        ├── main.tsx / App.tsx  # 入口与精简外壳
        ├── printMain.ts        # 独立打印窗口无 React 渲染脚本
        ├── types.ts / env.d.ts # 渲染领域类型与 Window.api 声明
        ├── hooks/
        │   └── useAppEffects.ts # 设置同步、主题、打开文件顺序化、全局防拖放导航与快捷键
        ├── stores/
        │   ├── docStore.ts     # 页面状态、编辑操作与 O(1) 撤销栈
        │   ├── importService.ts # 串行批量导入队列、去重与自动向导服务
        │   ├── assetGc.ts      # 引用感知 Blob URL 与 pdfSourceStore 自动回收器
        │   └── uiStore.ts      # 主题、打印参数、应用偏好、最近文件与浮层
        ├── engine/
        │   ├── loaders/        # pdf / docx / image 加载器
        │   ├── layout.ts       # 四种打印版式布局引擎与自定义范围校验
        │   ├── vectorPdf.ts    # pdf-lib 矢量拼版导出引擎（CropBox + 单元格裁剪 + 加密回退）
        │   ├── calibration.ts  # 匹配纸张尺寸/方向的 200DPI 校准页生成
        │   ├── pagenum.ts      # 按页/按纸统一页码印章计算与 6 方位定位
        │   ├── scanEnhance.ts  # 扫描画质增强引擎（局部光照归一化 + Worker 调度）
        │   ├── scanEnhanceWorker.ts # 扫描画质增强 Web Worker
        │   └── raster.ts       # Canvas 栅格化工具
        ├── features/
        │   ├── workspace/      # TitleBar / Toolbar / LeftPanel / StatusBar / PreviewModal / Feedback
        │   ├── pages/          # PageGrid / PageCard / PageContextMenu / EmptyDropState / 3 个交互 Hook
        │   ├── print/          # printRules / PrintPreview / DuplexWizard / RightPanel + wizard/ & panel/
        │   └── scan/           # ScanModal 硬件扫描与实时增强工作台
        ├── components/Icons.tsx # 共享矢量图标组件
        └── styles/             # tokens / base / chrome / grid / panel / overlays / wizard / scan / print
resources/scripts/
├── convert.ps1                 # Windows MS Office / WPS COM 脚本（仅打入 win 包）
└── scan.ps1                    # Windows WIA 1.0/2.0 扫描脚本（仅打入 win 包）
tests/                          # Vitest 5 单元测试（layout / pagenum / printRules / vectorPdf / convert / scanner / scanEnhance / reorderPages / security）
```

## 8. 构建、测试、打包与 CI/CD

- **Node 与镜像**：`.nvmrc` 锁定 **Node 26 Active LTS**；`.npmrc.example` 仅保留标准 npm `registry` 镜像，Electron / `electron-builder` 二进制镜像通过 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` 环境变量配置（零 npm 11 弃用警告）。
- **Rolldown 分包与瘦身打包**：`electron.vite.config.ts` 使用 Vite 8 原生 `rolldownOptions.output.codeSplitting.groups` 拆分 `vendor`、`pdfjs`、`pdflib`、`docx` 独立 chunk，支持 `index.html` + `print.html` 双入口；纯渲染打包依赖置于 `devDependencies` 并在 `electron-builder.yml` 排除 `!node_modules/**`，避免冗余 `node_modules` 打入 `app.asar`。
- **跨平台打包**（`electron-builder.yml`）：`win.extraResources` 打入 `icon.ico`、`scripts/convert.ps1` 与 `scripts/scan.ps1`，`linux.extraResources` 仅打入 `icon.png`。
- **GitHub Actions**：
  - `.github/workflows/ci.yml`：`actions/checkout@v7` + `actions/setup-node@v7`（读取 `.nvmrc`），每次 `push main` 与 `PR` 自动运行 `npm ci` → `typecheck`（覆盖主进程、渲染进程与 `tests/`）→ `test` → `build`；
  - `.github/workflows/release.yml`：推 `v*` tag 后执行双架构三平台矩阵构建（含 `typecheck` + `test`），按 `docs/RELEASE_NOTES_<tag>.md` 是否存在动态切换自定义或自动生成的发布说明。
