<div align="center">

<img src="build/icon.png" width="88" alt="BetterPrint" />

# BetterPrint

[English](README_EN.md) | **简体中文**

**手动双面打印，也可以很简单。**

没有自动双面打印机？也能一键双面打印。

[下载最新版](https://github.com/xingtuan416/BetterPrint/releases/latest) · [问题反馈](https://github.com/xingtuan416/BetterPrint/issues) · [开发路线图](docs/IMPROVEMENT_PLAN.md)

[![Release](https://img.shields.io/github/v/release/xingtuan416/BetterPrint)](https://github.com/xingtuan416/BetterPrint/releases)
[![GitHub Stars](https://img.shields.io/github/stars/xingtuan416/BetterPrint?style=social)](https://github.com/xingtuan416/BetterPrint/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/xingtuan416/BetterPrint?style=social)](https://github.com/xingtuan416/BetterPrint/network/members)
[![License](https://img.shields.io/github/license/xingtuan416/BetterPrint)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS%20%7C%20Linux-lightgrey)

</div>

---

BetterPrint 是一款面向 **Windows（同时提供 macOS / Linux 构建）** 的开源桌面打印增强应用，核心解决一件具体的事：**打印机没有自动双面单元时，手动双面打印太容易出错**。

传统做法需要自己算正反面页序、判断正序还是逆序、在系统打印对话框里反复设置，错一次就废一批纸。BetterPrint 把整个过程变成一个向导——拖入文档自动进入向导，自动拆分正反面、打完正面提醒你放回翻面、反面按打印机出纸方向自动排好顺序，还内置**出纸方向校准页**与**卡纸后单张补打**。

## 它是这样工作的

<p align="center">
  <img src="docs/images/demo.gif" width="720" alt="双面打印向导演示：打正面 → 提醒翻面 → 自动打反面" />
</p>

<div align="center">
<table>
<tr>
<th align="center">① 双面打印向导：选定打印机，开始打印正面</th>
<th align="center">② 打完正面，提醒翻面（支持校准页与出纸方向）</th>
<th align="center">③ 反面打印完成，支持卡纸单张补打</th>
</tr>
<tr>
<td><img src="docs/images/step-1.png" alt="主界面：导入文档后点击一键双面打印" /></td>
<td><img src="docs/images/step-2.png" alt="向导：打完正面，全屏提醒翻面" /></td>
<td><img src="docs/images/step-3.png" alt="向导：反面打印完成" /></td>
</tr>
</table>
</div>

1. **导入**——拖入 PDF、Word（`.docx` / `.doc`）、Excel（`.xlsx` / `.xls`）、PowerPoint（`.pptx` / `.ppt`）或图片即可合并为一个打印任务；支持**拖入即向导**（首次导入后自动弹出双面向导，可在右侧栏关闭）及 Windows 安装版右键「打开方式」/ 双击直达；
2. **打印正面**——向导按所选版式自动排好正面页序，向应用内选定的打印机静默直发，全程不弹系统打印对话框；
3. **翻面与校准**——打完正面，全屏提醒取出纸张并放回进纸盒；首次使用新打印机可先打印 1 张内置**出纸方向校准页**验证进纸与翻面方向，避免整叠打错；
4. **打印反面与补打**——根据出纸方向（打印面朝下：逆序；打印面朝上：正序）自动发送反面；若总面数为奇数且逆序打印，向导会提醒先抽出最上方空白背面的末张纸；中途卡纸或单张打坏可在完成页直接**按张按面补打**。

> **双面翻转提示**：使用手动双面向导时，请保持系统打印驱动为**单面打印**。若直接发送给支持自动双面的打印机：横向左右对折/左右排布（小册子、A3 对折试卷、书页左右排列）请选**沿短边翻转**；纵向排布（标准纵向、书页上下排列、紧凑 2 合 1 试卷）请选**沿长边翻转**。

## 为什么不是打印机驱动里的「手动双面」？

| | 打印机驱动手动双面 | 在线小册子工具 | BetterPrint |
| --- | --- | --- | --- |
| 自动处理正反面页序 | 部分高端驱动支持，入门机型常缺失 | 仅生成 PDF，不含打印引导 | 全机型通用，向导自动分批排序 |
| 翻面指引与校准页 | 少数厂商自带，多数无校准 | 否 | 是，全屏指引 + 校准页 + 奇数面提醒 |
| 卡纸后单张按面补打 | 否 | 否 | 是 |
| 多文件合并为一个任务 | 否 | 部分 | 是（PDF / Office / 图片混排） |
| 打印前删页 / 换页 / 调页码 | 否 | 否 | 是，全程可撤销重做 |
| 文档隐私 | 本地 | 需上传服务器 | 全程本地处理，不上传 |

## 下载

前往 [Releases](https://github.com/xingtuan416/BetterPrint/releases) 页面下载对应安装包：

| 文件 | 适用 |
| --- | --- |
| `BetterPrint-x.x.x-x64-Setup.exe` | Windows 10 / 11 安装版（Intel / AMD，支持文件关联与打开方式） |
| `BetterPrint-x.x.x-arm64-Setup.exe` | Windows 10 / 11 安装版（ARM，支持文件关联与打开方式） |
| `BetterPrint-x.x.x-x64-Portable.exe` | Windows 免安装版（Intel / AMD，绿色单文件） |
| `BetterPrint-x.x.x-arm64-Portable.exe` | Windows 免安装版（ARM，绿色单文件） |
| `BetterPrint-x.x.x-arm64.dmg` | macOS（Apple Silicon） |
| `BetterPrint-x.x.x-x64.dmg` | macOS（Intel） |
| `BetterPrint-x.x.x-x86_64-Linux.AppImage` | Linux x86_64 |
| `BetterPrint-x.x.x-arm64-Linux.AppImage` | Linux ARM64 |

文档全程本地处理，不上传任何内容；应用内提供「检查更新」入口（仅查询 GitHub Releases 版本号）。

## 更多能力

围绕手动双面向导，BetterPrint 同时覆盖打印前后的常见需求：

- **四种打印版式**：
  - **常规逐页**：每面 1 / 2 / 4 页（横向 2 页/面自动左右并排）；
  - **对折小册子**：自动补足 4 的倍数并按骑马钉页序重排（如 8 页 → `[8,1] / [2,7] / [6,3] / [4,5]`），折叠装订即成册；
  - **双页装订**：每面 2 页按阅读顺序，支持上下（纵向）或左右（横向）排布与 0–20mm 装订线留白（背面自动镜像至右侧）；
  - **试卷打印**：A3 横向对折（骑马钉序，对折即成标准 A4 试卷册）或紧凑 2 合 1（纵向，每面上下 2 页）。
- **硬件直扫与扫描件画质增强**：直连 Windows WIA / Linux·macOS SANE 扫描仪（支持平板逐页连扫与输稿器 ADF 批量扫描），内置 Web Worker 离屏画质增强（「原图 / 彩色增强去阴影 / 纯净黑白省墨」实时按住对比）并可直接入队双面打印。
- **页面编辑与键盘导航**：替换、交换、插入、删除、清空队列、旋转、拖拽排序（其余页面自动让位）、页码印章（6 个方位、3 种样式，支持**按逻辑页 / 按整张纸**切换）、框选与方向键导航，全程支持撤销 / 重做（上限 50 步）。
- **矢量 PDF 导出与所见即所得预览**：打印预览与输出版式一致；彩色导出 PDF 时对 PDF 来源页按 `CropBox` 采用 `pdf-lib` 矢量直嵌（文字可选中复制），Word / 图片页按位图嵌入（灰度或加密 PDF 自动回退 Chromium `printToPDF`）。
- **Office 全格式支持**：`.doc` / `.xls` / `.xlsx` / `.ppt` / `.pptx` 自动调用本机组件转为 PDF 后导入（Windows 按 MS Office → WPS Office → LibreOffice 优先级自动降级；macOS / Linux 支持本机 LibreOffice）；`.docx` 默认走内置快速渲染，也可在右侧栏开启「用本机 Office/WPS 精准转换 Word」。

## 开发

要求 Node.js `>= 24`（推荐 `.nvmrc` 指定的最新 Active LTS：**Node 26**）。

```bash
npm install       # 安装依赖
npm run dev       # 开发模式，支持 HMR
npm run typecheck # 主进程与渲染进程 TypeScript 7 严格类型检查
npm test          # 运行 Vitest 5 核心引擎单元测试
npm run build     # 类型检查 + electron-vite 6 / Vite 8 生产构建
npm run dist      # 打包 Windows NSIS 安装版与免安装版（另有 dist:mac / dist:linux）
npm run dist:dir  # 仅生成免打包目录（dist/win-unpacked）便于验证
```

> **国内网络镜像提示**：仓库不提交私有镜像 `.npmrc` 以免影响 CI 与海外构建；国内开发环境推荐通过环境变量配置 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`（零 npm 11 弃用警告），npm 包源可按需参考 [.npmrc.example](.npmrc.example) 复制为本地 `.npmrc`（已被 `.gitignore` 忽略）。

技术栈：Electron 45（`sandbox: true` + 分级 CSP + 独立隐藏打印窗口）+ electron-vite 6 / Vite 8（Rolldown）+ TypeScript 7 + React 19 + Zustand 5 + Vitest 5；PDF 渲染基于 Mozilla `pdfjs-dist` 6，矢量 PDF 导出基于 `pdf-lib`，`.docx` 内置渲染基于 `docx-preview` + `html-to-image`。架构细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，产品需求见 [docs/PRD.md](docs/PRD.md)，更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 路线图

完整计划见 [docs/IMPROVEMENT_PLAN.md](docs/IMPROVEMENT_PLAN.md)。当前进展与后续重点：

- **已实现（v1.1.0）**：硬件直扫与 Web Worker 扫描件画质增强、矢量 PDF 拼版导出（CropBox + 单元格裁剪 + 加密回退）、按逻辑页/整张纸页码切换、多份手动双面空白背面自动补齐、独立隐藏打印窗口（显式纸型/方向传参、无主窗口闪烁）、跨平台 Office 本地转换与自动降级、匹配纸型的出纸方向校准页、卡纸单张补打、拖入即向导、Windows 文件关联、网格键盘导航、应用内检查更新、Vitest 单元测试与 PR CI
- **后续重点**：直接打印的矢量直出、大文档可见窗口 LRU 缓存、静默自动更新（`electron-updater`）、页面水印与加密 PDF 密码输入、代码签名

欢迎通过 [issue](https://github.com/xingtuan416/BetterPrint/issues) 反馈痛点与建议。

## 已知限制

- `.doc` / `.xls` / `.xlsx` / `.ppt` / `.pptx` 及精确 `.docx` 转换依赖本机已安装的办公组件（Windows 支持 Microsoft Office / WPS Office / LibreOffice；macOS / Linux 支持 LibreOffice）；未安装组件时会明确提示，也可先另存为 PDF 或 `.docx`（内置渲染）导入；
- `.docx` 默认使用 `docx-preview` 内置近似分页（速度快、零依赖），复杂排版建议开启右侧栏「用本机 Office/WPS 转换 Word」；
- 导出 PDF（非灰度）为矢量拼版；直接发送到打印机仍走 Chromium 打印管线（位图长边上限 2200px，A4 约 190–200 DPI）；
- Windows 右键「打开方式」/ 双击文件关联仅 **NSIS 安装版**支持（用户级安装写入 `HKCU`，无需管理员权限），Portable 免安装版不注册文件关联；
- **macOS 包未签名 / 未公证**：
  - **macOS 15 Sequoia 及以上**已移除「右键 → 打开」绕过方式：请先双击尝试打开并点「完成」，再前往 **系统设置 → 隐私与安全性** 点击 **「仍要打开」**（或在终端执行 `xattr -cr /Applications/BetterPrint.app`）；
  - **macOS 14 Sonoma 及更早版本**可右键点击应用选择「打开」。

## License

以 [GPL-3.0-or-later](LICENSE) 协议开源发布。
