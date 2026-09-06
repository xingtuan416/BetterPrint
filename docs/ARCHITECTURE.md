# BetterPrint 技术架构文档

## 1. 总体架构

```
┌────────────────────────────────────────────────────────────────┐
│                        Electron 应用                            │
│                                                                │
│  ┌──────────────┐   IPC (contextBridge)   ┌─────────────────┐  │
│  │   主进程      │ ◄────────────────────► │    渲染进程       │  │
│  │  (Node.js)   │      window.api        │  (React 18)     │  │
│  │              │                        │                 │  │
│  │ · 窗口管理    │                        │ · UI 组件层      │  │
│  │ · 文件对话框  │                        │ · 状态层(Zustand)│  │
│  │ · 文件读取    │                        │ · 文档加载引擎    │  │
│  │ · 打印调度    │                        │ · 打印布局引擎    │  │
│  │ · 导出 PDF   │                        │ · 打印预览(DOM)  │  │
│  │ · 设置持久化  │                        └─────────────────┘  │
│  └──────┬───────┘                                               │
└─────────┼──────────────────────────────────────────────────────┘
          │
   ┌──────▼──────┐   ┌─────────────┐
   │ 系统文件系统  │   │ 系统打印服务  │
   └─────────────┘   └─────────────┘
```

**进程职责划分**

| 进程 | 职责 |
| --- | --- |
| 主进程 `src/main` | 窗口生命周期、文件对话框与读取、调用 `webContents.print / printToPDF`、设置 JSON 持久化、最近文件 |
| 预加载 `src/preload` | 通过 `contextBridge` 暴露白名单 API（`window.api`），隔离 Node 能力 |
| 渲染进程 `src/renderer` | 全部界面与业务：文档解析渲染、页面编辑状态、打印版式计算、打印预览 DOM |

## 2. 技术选型与理由

| 选型 | 理由 |
| --- | --- |
| electron-vite + TypeScript | 官方推荐工程化方案，主/预加载/渲染三端统一构建，HMR |
| React 18 + Zustand | 轻量状态管理，天然支持不可变快照 → 撤销/重做实现简单可靠 |
| pdfjs-dist | Mozilla 官方 PDF.js，事实标准，支持逐页 canvas 渲染 |
| docx-preview | 浏览器端 .docx 分页渲染，保留显式分页符与基本版式，无需 Office/LibreOffice 依赖 |
| html-to-image | 将 docx 渲染结果栅格化为页面位图（SVG foreignObject 方案） |
| 自研 CSS 设计系统 | Design Tokens + 少量工具类，深浅主题一键切换，无 UI 框架体积负担 |
| electron-builder | 成熟的 Windows NSIS 打包方案 |

## 3. 统一页面模型（核心设计）

三种格式最终都归一化为 **页面位图（PageItem）**，后续编辑与打印只面向该模型：

```ts
interface PageItem {
  id: string;            // 唯一 ID
  sourceId: string;      // 来源文件
  sourcePage: number;    // 来源中的原始页码（展示用）
  kind: 'pdf' | 'docx' | 'image';
  rotation: 0 | 90 | 180 | 270;
  url: string;           // 位图 Blob URL（JPEG，长边≈2200px ≈ 200DPI）
  wpx: number; hpx: number;    // 位图像素尺寸
  wmm: number; hmm: number;    // 逻辑物理尺寸 mm（PDF/Word 取真实页面，图片按 200DPI 折算）
}
```

**归一化管线**

```
PDF  ─ pdfjs-dist 逐页渲染 canvas ──┐
DOCX ─ docx-preview 生成 DOM 分页   ─┼─► html-to-image 栅格化 ─┐
图片 ─ createImageBitmap（超限缩放）─┘                        │
                                                            ▼
                                    JPEG Blob (q≈0.92) ─► PageItem.url
```

> 设计取舍：统一栅格化使"替换/交换/混排/ imposition"逻辑只需处理位图，复杂度大幅下降；200DPI 覆盖日常打印清晰度需求。v1 不追求 Word 的精确自动分页（依赖 docx-preview 的分页近似），已在 PRD 中声明边界。

## 4. 打印布局引擎（Imposition）

布局引擎是纯函数：`(pages, settings) → Sheet[]`，与 UI 完全解耦。

```ts
interface Placement { page: PageItem; x: number; y: number; w: number; h: number; } // mm
interface Sheet     { placements: Placement[]; blanks: number; }   // 一张纸的一面
```

- **standard**：1-up 顺序；2-up 上下；4-up 2×2 网格
- **booklet**：补空页至 4 的倍数 → 骑马钉序 `(n,1,2,n-1,…)` → 每面左右 2 页
- **book**：每面 2 页按阅读顺序，方向可选（上下/左右），可选装订线
- **exam**：fold 模式 = A3 横向 + 骑马钉序；compact 模式 = A4 上下 2 合 1

**缩放规则**：默认"适应单元格"等比缩放居中；"实际大小"按 PageItem 的物理 mm 尺寸 1:1 摆放（超出裁切）；"自定义百分比"相对适应缩放。旋转 90°/270° 时宽高互换。

**页码印章**：在放置单元格上叠加页码文本，页码 = 文档顺序 + 起始偏移，样式/位置/字号可配置；空白补位页不参与编号。

## 5. 打印与导出管线（所见即所得）

打印预览浮层与最终输出使用**同一份 DOM**：

```
buildSheets(...) ─► <PrintPreview> 渲染 Sheet DOM（mm 定位）
                        │
        ┌───────────────┴────────────────┐
        ▼                                ▼
   屏幕：transform 缩放预览          打印：@media print
                                    body.printing 隐藏应用 UI，
                                    动态注入 @page{size:Wmm Hmm; margin:0}
        │                                │
        │                                ├─► api.print()  ─► webContents.print()  ─► 系统打印对话框
        │                                └─► api.exportPDF() ─► printToPDF(preferCSSPageSize) ─► 写文件
```

要点：
- `@page` 尺寸由当前纸张/方向动态注入，Chromium 按物理 mm 精确映射，无需担心 DPI 换算；
- 灰度通过根节点 CSS `filter: grayscale(1)` 实现；
- 份数通过 `webContents.print({ copies })` 传入打印队列。

## 6. IPC 通道设计（白名单）

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `win:minimize / maximize / close` | R→M | 自定义标题栏窗口控制 |
| `win:state` | M→R(事件) | 最大化状态变化（切换还原图标） |
| `dialog:openFiles` | R→M | 多选文件对话框（PDF/DOCX/图片） |
| `file:read` | R→M | 读取文件 → ArrayBuffer |
| `print:print` | R→M | `webContents.print({copies, printBackground})` |
| `print:exportPDF` | R→M | 保存对话框 + `printToPDF` + 写盘，返回保存路径 |
| `settings:load / settings:save` | R→M | 设置 JSON 读写（含最近文件） |
| `app:info` | R→M | 应用版本等元信息 |

安全基线：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: false`（预加载仅使用 electron API）、菜单栏禁用。

## 7. 渲染进程内部结构

```
renderer/src
├── main.tsx / App.tsx          # 入口与应用外壳（TitleBar/Toolbar/三栏/StatusBar）
├── stores/
│   ├── docStore.ts             # sources + pages + selection + 撤销/重做快照栈
│   └── uiStore.ts              # 主题、打印设置、浮层状态、Toast
├── engine/
│   ├── loaders/                # pdf / docx / image 加载器（输出 PageItem[]）
│   ├── layout.ts               # 打印布局引擎（四种 imposition）
│   └── pagenum.ts              # 页码格式化
├── components/                 # TitleBar / Toolbar / LeftPanel / PageGrid /
│                               # RightPanel / PrintPreview / PreviewModal / Feedback / Icons
└── styles/
    ├── tokens.css              # 设计变量（颜色/圆角/阴影/间距/字号）+ 深浅主题
    ├── app.css                 # 布局与组件样式
    └── print.css               # 打印介质样式
```

**状态与撤销**：`docStore` 中每次变更操作前压入 `{pages, sources}` 不可变快照（上限 50），undo/redo 交换快照；页面位图 URL 与快照解耦（同一页面对象复用同一 Blob），保证撤销不重复占用内存。

## 8. 构建与打包

- 开发：`electron-vite dev`（主进程热重启 + 渲染进程 HMR）
- 校验：`npm run typecheck`（node/web 两套 tsconfig）
- 构建：`electron-vite build` → `out/{main,preload,renderer}`
- 打包：`electron-builder` → NSIS 安装包（`dist/`），asar 开启
- Electron 二进制下载走国内镜像（`.npmrc` → `electron_mirror`）
