# BetterPrint 改进计划

> 这是一份可以逐项勾选执行的路线图。做完一项勾一项 ✅。
> 排序原则：**P0 先把基础做干净、把仓库搬上 GitHub** → P1 传播物料 → P2 代码健康 → P3 打印质量攻坚。

| 主线 | 阶段 | 目标 |
| --- | --- | --- |
| 🚀 上线 | P0 | 仓库干净、图标齐、tag 一次自动出三平台安装包 |
| 📣 传播 | P1 | README/GIF/双语/发帖，让第一波用户找得到、看得懂 |
| 🔧 健康 | P2 | 撤销/内存/打印时序等"内功"，支撑长期迭代 |
| ✨ 质量 | P3 | 矢量拼版 + Word 精确分页，质量上限对标商业打印软件 |

---

## P0 基础与上线（约 1 天，最先做）

### - [x] P0-1 应用图标（0.5h）

**问题**：安装包目前是 Electron 默认图标，第一印象扣分。

> ✅ 已完成（2026-09-06）：`build/icon.png`（512×512 透明底）+ `build/icon.ico`（16–256 多尺寸）已就位，
> 经 `electron-builder --dir` 构建验证图标已嵌入 exe。
> 注：本机构建曾报 winCodeSign 符号链接解压失败（Windows 权限），已手动解压缓存解决；GitHub Actions 上无此问题。

**做法**：
1. 做一张 ≥512×512 的 PNG（方角，不要自己加圆角，electron-builder 会处理）。可以按现有 LogoMark（单色打印机印记）放大重绘，或用 Figma/Excalidraw 画；
2. 放到 `build/icon.png`（electron-builder 自动生成 ico/icns）；
3. 顺手把 `src/renderer/src/components/Icons.tsx` 里的 LogoMark 与图标统一。

**验收**：`npm run dist` 后，`dist/*.exe` 的文件图标和安装界面都是新图标。

### - [x] P0-2 上线前三个卫生修复（1h）

> ✅ 已完成（2026-09-06）：单实例锁（二次启动唤起已有窗口）、Blob URL 统一回收
> （订阅式：当前页面 + 撤销/重做历史不再引用的位图立即 revokeObjectURL）、typecheck 已进 CI。

**单实例锁**（防双开互踩设置/最近文件）—— `src/main/index.ts`：

```ts
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  // 原有的 app.whenReady() 等逻辑放进 else 分支
}
```

**Blob 内存释放** —— `src/renderer/src/stores/docStore.ts`：被删除/替换/清空的页面位图不再被引用，应主动释放：

```ts
function revokePages(pages: PageItem[], removedIds: Set<string>): void {
  for (const p of pages) {
    if (removedIds.has(p.id)) URL.revokeObjectURL(p.url)
  }
}
```
在 `clearAll`、`removePages`、`replacePage`、撤销/重做替换掉的旧页上调用（注意：撤销重做会复活页面，快照方案下先不 revoke 被撤销页，只在真正丢弃时释放——实现时以"离开当前 pages 数组且不在任何历史快照中"为判据，简化版可先只处理 clearAll 与 removePages）。

**CI 跑 typecheck**：P0-6 的 workflow 里已包含，无需单独做。

**验收**：双击 exe 二次启动不出现第二个窗口；反复导入/清空 50 页文档，任务管理器内存回落。

### - [x] P0-3 portable 免安装版（0.5h）

> ✅ 已完成（2026-09-06）：`electron-builder.yml` 已加 portable target，
> 产物名 `BetterPrint-<版本>-Portable.exe`（安装版为 `-Setup.exe`，二者不冲突）。

`electron-builder.yml` 的 `win.target` 改为：

```yaml
win:
  target:
    - target: nsis
      arch: [x64]
    - target: portable
      arch: [x64]
```

**验收**：`npm run dist` 产出 `BetterPrint-1.0.0-Setup.exe` 和 `BetterPrint-1.0.0.exe`（绿色单文件）。

### - [x] P0-4 LICENSE 与仓库元信息（0.5h）

> ✅ 已完成（2026-09-06）：LICENSE 已采用 **GPL-3.0**（官方全文），作者署名 **xingtuan**
> （package.json author 已同步，SPDX：GPL-3.0-or-later）。README License 区已更新。

仓库元信息（GitHub 网页操作，仓库创建后填写）：
- 建议的仓库描述（GitHub About）：
  `没有双面打印机？跟着提示翻面即可双面打印。Electron 打印助手：小册子 / 书页 / 试卷版式，本地处理不上传。`
- topics：`electron` `printing` `duplex-printing` `booklet` `imposition` `windows` `pdf` `docx` `printer`

### - [x] P0-5 git 初始化与推送（0.5h）

> ✅ 全部完成（2026-09-06）：仓库已创建并推送 —— https://github.com/wezzs0406/BetterPrint
> main 分支 + v1.0.0 tag 均已推送，仓库描述与 topics 请在 GitHub 网页侧栏补全。

```bash
git init
git add .
git commit -m "chore: BetterPrint v1.0.0 初始提交"
# 方式一：装了 gh CLI
gh repo create BetterPrint --public --source=. --push
# 方式二：网页建仓后
git remote add origin https://github.com/<你的ID>/BetterPrint.git
git branch -M main
git push -u origin main
```

> 建议仓库同名 `BetterPrint`；公开仓库；不要把 `dist/`、`out/`、`node_modules/` 传上去（已 ignore）。

**验收**：GitHub 页面能看到 README 渲染、代码、且无多余构建产物。

### - [x] P0-6 GitHub Actions 三平台自动发布（1h）

> ✅ 已完成（2026-09-06）：`.github/workflows/release.yml` 已创建（三平台矩阵、
> tag 触发、typecheck + 构建 + electron-builder --publish、contents: write 权限）。
> 原始内容如下，推送后可在 Actions 页查看：

```yaml
name: Release
on:
  push:
    tags: ['v*']

jobs:
  release:
    strategy:
      matrix:
        os: [windows-latest, macos-latest, ubuntu-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run typecheck
      - run: npx electron-vite build
      - run: npx electron-builder --publish always
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

要点：
- `GITHUB_TOKEN` 是 Actions 自带的，无需手动建 secret；
- Windows runner 下载 Electron 二进制走官方源，比本地快；
- macOS 包未签名，用户首次打开需右键 → 打开（README 里注明）；
- 先在分支上 `git push` 一个测试 tag（如 `v0.9.0-test`）验证跑通。

**验收**：push tag 后，Actions 全绿，Releases 页自动出现 Windows exe（必须）、macOS dmg、Linux AppImage。

### - [ ] P0-7 首个 Release（0.5h）

> ✅ 已发布（2026-09-06）：https://github.com/wezzs0406/BetterPrint/releases/tag/v1.0.0
> 三平台 CI 构建成功，产物：Setup.exe / Portable.exe / arm64.dmg / AppImage + 自动更新元数据。
> 期间修复：Linux 默认 target 含 snap 但 runner 无 snapcraft → 改为仅 AppImage；矩阵关闭 fail-fast。
> 待改进：macOS 仅 arm64（可在矩阵中加 macos-13 获得 Intel 包）；签名未配置。

Release notes 模板：

```md
## BetterPrint v1.0.0 🖨️

没有双面打印机？跟着提示翻面，就能双面打印。

### 亮点
- 双面打印向导：打正面 → 提醒翻面 → 自动按正确顺序打反面
- 小册子 / 书页 / 试卷（A3 对折）三种专业版式
- 页面编辑：替换、交换、页码、拖拽排序，全程可撤销
- 文档全程本地处理，不上传任何内容

### 下载
| 文件 | 适用 |
| --- | --- |
| BetterPrint-1.0.0-Setup.exe | Windows 安装版 |
| BetterPrint-1.0.0.exe | Windows 免安装版 |
| BetterPrint-1.0.0.dmg | macOS（未签名：右键 → 打开） |
```

---

## P1 GitHub 传播物料（约 1–2 天）

### - [x] P1-1 README 首屏重写（2h）

> ✅ 文案已按正式开源风格重写：去表情、双面向导为绝对主角、Hero + 徽章 + 三步截图流程区
> （截图 docs/images/step-1~3.png 已就位）。**剩余：demo.gif 由用户用 OBS 录制**，
> 录好后放 docs/images/demo.gif 即可（README 引用已就绪），录制分镜见下方。

**GIF 分镜**（用 [ScreenToGif](https://www.screentogif.com/) 录制，≤10s，宽度 ≤800px）：
1. 拖入 PDF（1s）→ 2. 点「一键双面向导」（1s）→ 3. 向导点「开始打印正面」（2s）→ 4. 翻面提示页停留（3s，这是卖点）→ 5. 点「已翻面，打印反面」→ 完成页（2s）。

**对比表**：

| | 打印机驱动"手动双面" | 在线小册子工具 | BetterPrint |
| --- | --- | --- | --- |
| 需要自己算正逆序 | ✅ 容易错 | — | ❌ 自动 |
| 多文件合并 | ❌ | 部分 | ✅ |
| 打前删页/换页/页码 | ❌ | ❌ | ✅ |
| 文档上传服务器 | — | ✅ 泄露风险 | ❌ 本地处理 |

### - [x] P1-2 双语与截图（1.5h）

> ✅ 已完成：README_EN.md（完整英文版，与中文版结构一致）+ 两版顶部语言互链；
> 向导三步截图已就位（docs/images/step-1~3.png）。

### - [x] P1-3 仓库基建（1h）

> ✅ 已完成：CHANGELOG.md（Keep a Changelog 格式）、issue 表单模板
> （bug_report.yml 含打印机型号/出纸方向字段、feature_request.yml、config.yml）。
> 注意：config.yml 引用了 Discussions，需在仓库 Settings → General → Features 勾选 Discussions。
> Releases 以后每个版本按 workflow 自动发布 + RELEASE_NOTES 模板维护。

### - [x] P1-4 第一波发帖（0.5h + 等反馈）

> ✅ 发帖清单与 FAQ 预写已整理到 [PROMOTION.md](PROMOTION.md)，实际发帖由作者执行。

| 渠道 | 标题建议 | 时机 |
| --- | --- | --- |
| 少数派 / V2EX | 「写了个月底工具：单面打印机跟着提示翻面就能双面打印」 | P1-1 完成后 |
| 吾爱破解 | 同上，附免安装版 | 同上 |
| Reddit r/software | "I built a free Windows app: manual duplex printing wizard for printers without duplex units" | 中文帖反响好再发 |
| Show HN | "Show HN: BetterPrint – manual duplex printing wizard" | 周二–周四上午（美东） |

> 一帖回火效果最好：先中文社区试水，把 issue 里被问疯的问题补进 README FAQ，再发英文。

---

## P2 代码健康（每项独立，按需取用）

### - [ ] P2-1 撤销重构为命令模式（1 天）

**问题**：`docStore.ts` 现在每次操作全量快照 `{sources, pages}`，几千页文档时每次编辑都拷贝大数组。
**做法**：定义 `interface Cmd { do(): void; undo(): void }`，每个操作（删除/旋转/交换/排序…）实现正反两个函数，历史栈只存 Cmd。位图 URL 天然可复用，撤销不再拷贝页面数组。
**验收**：1000 页文档连续执行 20 次操作 + 撤销重做，无可感知卡顿（<100ms）。

### - [ ] P2-2 打印窗口独立化（0.5–1 天）

**问题**：打印时靠 `body.printing` class + `sleep(500ms/1.6s)` 猜时序，极端情况下打印快照可能在 UI 恢复后生成。
**做法**：主进程建一个隐藏 `BrowserWindow`（`show: false`），加载打印专用页面；打印前把 Sheet 数据与布局参数经 IPC 传给它，由它调用 `webContents.print / printToPDF`，以真实的完成回调驱动向导步骤流转，删除所有 sleep。
**涉及**：`src/main/print.ts`（新）、`PrintPreview.tsx`、`DuplexWizard.tsx`。
**验收**：打印过程中主窗口 UI 完全不切换；连续打印 20 次无一次输出异常。

### - [ ] P2-3 键盘导航与焦点（0.5 天）

**做法**：页面网格获得焦点后，方向键移动"活动位置"，Shift+方向键扩展选择，Enter 打开预览；`.page-card:focus-visible` 加可见焦点环；对话框/浮层 Esc 已支持，补 Tab 顺序。
**验收**：全程不碰鼠标可完成 选中→旋转→删除→打印预览。

### - [ ] P2-4 内存与更新（按需）

- 大文档位图优化：PageItem 保留源信息，位图改为「可见窗口 LRU 缓存」，缩略图降采样单独存一份；
- 自动更新：接入 `electron-updater`（GitHub Releases 作为 feed，`publish: { provider: 'github' }`），Windows 下静默下载、退出时安装。

---

## P3 打印质量攻坚（最重要、工作量最大，按序执行）

### - [ ] P3-1 PDF 矢量拼版（2–4 天，质量上限的决定项）

**问题**：PDF 页面被 pdf.js 栅格化成 200DPI 位图再打印，文字边缘发虚、内存大。
**做法**：
1. 布局引擎的 mm 模型不动，`Placement` 增加一个可选字段 `vector: { sourceId, pageIndex }`；
2. 新增 `engine/vectorPdf.ts`：用 `pdf-lib` 加载源 PDF，对 PDF 来源页 `embedPage()` 后按 Placement 的 mm 坐标 `drawPage()` 到目标纸张页（`page.setSize` 按 paper 尺寸 mm→pt：1mm = 72/25.4 pt）；
3. 导出 PDF 与打印输出改为：若任务全是 PDF 源 → 走 pdf-lib 生成矢量 PDF（打印用 `printToPDF` 之外可另存临时 PDF 后调用系统 `print` 该文件，或直接对矢量 DOM 输出）；混合任务（含 Word/图片）→ 矢量页与位图页混排（pdf-lib 可 `embedJpg` 位图页）；
4. Word/图片源仍走现有栅格管线。
**涉及**：`engine/layout.ts`（加字段）、`engine/vectorPdf.ts`（新）、`PrintPreview.tsx`（输出分流）、`main/ipc.ts`。
**验收**：同一 PDF 100 页，导出 PDF 中文字可选中复制；打印样张与原 PDF 打印肉眼无差。

### - [ ] P3-2 Word 精确分页（1–2 天）

**问题**：docx-preview 是近似渲染，复杂文档与 Word 原生输出不一致，一旦被用户发现就失去信任。
**做法**：
1. 启动时检测：注册表/常见路径找 `soffice.exe`（LibreOffice）与 MS Word COM；
2. 可用 → 主进程调用 `soffice --headless --convert-to pdf`（或 PowerShell + Word COM `ExportAsFixedFormat`）转 PDF，之后完全走 PDF 管线（若 P3-1 已完成则享受矢量质量）；
3. 不可用 → 现有 docx-preview 管线，并在导入完成的 Toast 中明示「Word 为近似渲染，安装 LibreOffice 可获得精确分页」。
**涉及**：`main/convert.ts`（新）、`main/ipc.ts`（`convert:docx` 通道）、设置面板加"转换器"检测状态展示。
**验收**：含复杂表格/图片的 20 页 docx，转换输出与 Word 打印预览逐页一致。

### - [ ] P3-3 出纸方向校准页（0.5 天）

**问题**：「打印面朝下/朝上」二选一，用户仍可能选错，错一次废一批纸。
**做法**：向导翻面步骤加「先打一张校准页试试」按钮——打印一张特殊标记页（正面印 ①/箭头，反面批内容印 ②），按向导翻面流程走一遍后看 ② 是否落在 ① 背面：正确则确认当前方向设置；不正确则一键取反并记住。
**验收**：新用户不看说明书，仅凭校准页就能把方向设对。

### - [ ] P3-4 卡纸补打（0.5–1 天）

**问题**：双面流程中途卡纸/某张打坏，只能重打整批。
**做法**：向导完成页与翻面步骤加「补打某一张」——选择纸张序号 N 与正/反面，只渲染对应 Sheet 的一份并发送。
**验收**：10 页小册子故意抽走第 3 张，补打后成品完整正确。

---

## 推荐节奏

| 周 | 任务 | 里程碑 |
| --- | --- | --- |
| 第 1 周 | P0-1 → P0-7 | ✅ **仓库上线，tag 一次出三平台安装包** |
| 第 2 周 | P1-1 / P1-2 / P1-3 | README + GIF + 双语完成 |
| 第 3 周 | P1-4 发第一帖，同时做 P2-1 | 首批真实用户与 issue |
| 第 4 周 | P2-2 / P2-3（根据 issue 优先插入修复） | 内功扎实 |
| 第 5 周起 | P3-1（分 2 周做）→ P3-2 → P3-3 → P3-4 | 质量对标商业软件，发布 v1.1 |

> 原则：**先上线拿到真实反馈，再投入 P3 的大改造**——issue 里被抱怨最多的，就是你下一项该做的。
