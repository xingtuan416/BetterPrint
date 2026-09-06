<div align="center">

<img src="build/icon.png" width="88" alt="BetterPrint" />

# BetterPrint

[English](README_EN.md) | **简体中文**

**手动双面打印，也可以很简单。**

没有自动双面打印机？也能一键双面打印。

[下载最新版](https://github.com/wezzs0406/BetterPrint/releases/latest) · [问题反馈](https://github.com/wezzs0406/BetterPrint/issues) · [开发路线图](docs/IMPROVEMENT_PLAN.md)

[![Release](https://img.shields.io/github/v/release/wezzs0406/BetterPrint)](https://github.com/wezzs0406/BetterPrint/releases)
[![GitHub Stars](https://img.shields.io/github/stars/wezzs0406/BetterPrint?style=social)](https://github.com/wezzs0406/BetterPrint/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/wezzs0406/BetterPrint?style=social)](https://github.com/wezzs0406/BetterPrint/network/members)
[![License](https://img.shields.io/github/license/wezzs0406/BetterPrint)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-lightgrey)

</div>

---

BetterPrint 是一款 Windows 桌面应用，解决的是一件具体的事：**打印机没有自动双面单元时，手动双面打印太容易出错**。

传统做法需要自己算正反面页序、选正序还是逆序、在打印对话框里反复设置，错一次就废一批纸。BetterPrint 把整个过程变成一个向导——自动拆分正反面、打完正面提醒你翻面、反面按你的打印机出纸方向自动排好顺序。你只需要跟着提示翻一次纸。

## 它是这样工作的

<p align="center">
  <img src="docs/images/demo.gif" width="720" alt="双面打印向导演示：打正面 → 提醒翻面 → 自动打反面" />
</p>

<div align="center">
<table>
<tr>
<th align="center">① 双面打印向导：选定打印机，开始打印正面</th>
<th align="center">② 打完正面，提醒翻面（出纸方向二选一）</th>
<th align="center">③ 反面打印完成，理齐装订即可</th>
</tr>
<tr>
<td><img src="docs/images/step-1.png" alt="主界面：导入文档后点击一键双面打印" /></td>
<td><img src="docs/images/step-2.png" alt="向导：打完正面，全屏提醒翻面" /></td>
<td><img src="docs/images/step-3.png" alt="向导：反面打印完成" /></td>
</tr>
</table>
</div>

1. **导入**——PDF、Word、图片拖进窗口即可，多个文件可合并为一个任务；
2. **打印正面**——向导按所选版式自动排好正面页序，应用内选定的打印机静默直发，全程不弹系统打印对话框；
3. **翻面**——打完正面，全屏提醒取出纸张、整叠翻面，附翻面动画指引；
4. **打印反面**——根据你的打印机出纸方向（打印面朝下 / 朝上），反面自动按逆序或正序发送，页页对得上。

## 为什么不是打印机驱动里的"手动双面"？

| | 打印机驱动手动双面 | 在线小册子工具 | BetterPrint |
| --- | --- | --- | --- |
| 需要自己算正反面顺序 | 是，容易错 | — | 否，向导自动处理 |
| 打完提醒翻面 | 否，靠自己记 | 否 | 是，全屏指引 |
| 出纸方向正逆序适配 | 否 | 否 | 是，二选一自动适配 |
| 多文件合并为一个任务 | 否 | 部分 | 是 |
| 打印前删页 / 换页 / 调页码 | 否 | 否 | 是 |
| 文档隐私 | 本地 | 需上传服务器 | 本地，不上传 |

## 下载

前往 [Releases](https://github.com/wezzs0406/BetterPrint/releases) 页面：

| 文件 | 适用 |
| --- | --- |
| `BetterPrint-x.x.x-x64-Setup.exe` | Windows 10 / 11 安装版（Intel / AMD） |
| `BetterPrint-x.x.x-arm64-Setup.exe` | Windows 10 / 11 安装版（ARM） |
| `BetterPrint-x.x.x-x64-Portable.exe` | Windows 免安装版（Intel / AMD） |
| `BetterPrint-x.x.x-arm64-Portable.exe` | Windows 免安装版（ARM） |
| `BetterPrint-x.x.x-arm64.dmg` | macOS（Apple Silicon） |
| `BetterPrint-x.x.x-x64.dmg` | macOS（Intel） |
| `BetterPrint-x.x.x-x86_64-Linux.AppImage` | Linux x86_64 |
| `BetterPrint-x.x.x-arm64-Linux.AppImage` | Linux ARM64 |

文档全程本地处理，不上传任何内容。

## 更多能力

围绕双面向导，BetterPrint 也覆盖了打印前后的常见需求：

- **四种打印版式**：标准（每面 1 / 2 / 4 页）、小册子（骑马钉页序自动重排，折叠装订即成册）、书页（每面 2 页按阅读顺序，适合装订成书）、试卷（A3 横向对折还原真实试卷，紧凑 2 合 1，多份连续）；
- **页面编辑**：替换、交换、插入、删除、旋转、拖拽排序（其余页面自动让位）、页码印章，全程可撤销重做；
- **所见即所得**：打印预览与输出完全一致，可导出同版式 PDF。

## 开发

```bash
npm install     # 依赖安装（.npmrc 已配置 Electron 国内镜像）
npm run dev     # 开发模式，热更新
npm run build   # 类型检查 + 生产构建
npm run dist    # 打包 Windows 安装版与免安装版
```

技术栈：Electron + electron-vite + TypeScript + React 18；PDF 渲染基于 Mozilla pdf.js，Word 基于 docx-preview。架构细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，产品需求见 [docs/PRD.md](docs/PRD.md)。

## 路线图

见 [docs/IMPROVEMENT_PLAN.md](docs/IMPROVEMENT_PLAN.md)。接下来的重点：

- PDF 矢量拼版（文字可选中，打印清晰度对齐原生输出）
- Word 精确分页（检测本机 LibreOffice / MS Word，自动转换）
- 出纸方向校准页、卡纸后按张补打
- macOS / Linux 官方构建与自动更新

欢迎通过 [issue](https://github.com/wezzs0406/BetterPrint/issues) 反馈痛点与建议。

## 已知限制

- `.doc`（97-2003 老格式）暂不支持，请先在 Word 中另存为 `.docx`；
- Word 渲染为近似分页，复杂版式可能与 Word 原生输出存在细微差异；
- 页面以约 200 DPI 位图打印，矢量直出在路线图中；
- macOS 包未签名，首次打开需右键选择"打开"。

## License

以 [GPL-3.0](LICENSE) 协议开源发布。
