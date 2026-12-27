# BetterPrint 传播清单（P1-4）

> 目标：获取第一波真实用户与 issue。原则——**产品能自圆其说再发**：README 有 GIF、Release 有安装包、已知限制写得坦诚清楚。

## 发帖前检查（全部勾完再发）

- [x] Release 页有 Setup / Portable（及 macOS / Linux）安装包，下载链接有效
- [x] README 首屏 GIF（`docs/images/demo.gif`）与三步截图能看清整个向导流程
- [ ] 用一台「从没装过开发环境」的电脑（或虚拟机）装一遍，确认无缺依赖
- [ ] 准备一张真实打印样张的照片（正反面配对正确）——比任何截图都有说服力

## 渠道与节奏

| 顺序 | 渠道 | 标题参考 | 时机 |
| --- | --- | --- | --- |
| 1 | 少数派 / V2EX | 「写了个小工具：单面打印机跟着提示翻面，就能轻松双面打印」 | 周二到周四晚上 8–10 点 |
| 2 | 吾爱破解 | 同上，附 Windows 免安装版下载 | 第一帖反响好之后 |
| 3 | Reddit r/software | "I built a free desktop app: manual duplex printing wizard for printers without duplex units" | 中文帖反馈吸收后 |
| 4 | Hacker News (Show HN) | "Show HN: BetterPrint – manual duplex printing wizard for printers without duplex units" | 美东周二–周四上午 |

## 发帖内容要点（以 V2EX / 少数派为例）

1. **开场讲痛点，不讲技术**：家用 / 办公单面打印机没有自动双面单元；手动双面要自己算页序、判正逆序、处理奇数页末尾，错一次就废一批纸；
2. **一张 GIF 讲清流程**：拖入文档直接进向导 → 静默打正面 → 提醒翻面（附校准页）→ 反面自动正逆序 → 支持卡纸单张补打；
3. **主动交代边界（诚实加分）**：
   - 导出 PDF（非灰度）已是矢量拼版，直接打印仍走 Chromium 位图管线（A4 约 190–200 DPI）；
   - `.doc/.xls/.ppt` 及精确 `.docx` 转换依赖本机组件（Windows 支持 Office / WPS / LibreOffice；macOS / Linux 支持 LibreOffice）；
   - macOS 包未签名，macOS 15 Sequoia+ 需在「系统设置 → 隐私与安全性」点「仍要打开」；
4. **隐私一句话**：文档全程本地处理，不上传服务器，GPL-3.0 开源可审查；
5. **结尾要反馈**：欢迎回复打印机型号与出纸方向，帮助持续打磨向导提示。

## 常见问题预写（发帖后高频回复）

| 问题 | 回复口径 |
| --- | --- |
| 「打印机驱动里不是有手动双面吗」 | 不少入门机型驱动没有该选项；而且驱动无法把 PDF / Word / 图片合并成一个任务、不支持打印前删换页/骑马钉拼版/卡纸单张补打 |
| 「为什么不用 Word 自带的小册子打印」 | Word 只支持 Word 文档，没有翻面引导和校准页；BetterPrint 支持 PDF / Office / 图片混排合并 |
| 「会不会上传我的文档」 | 不会，文档全程本地处理，代码开源可审查；应用内仅在手动点「检查更新」时访问 GitHub Releases API |
| 「macOS 能用吗」 | 已提供 arm64 / x64 DMG。包未签名：macOS 15 Sequoia+ 需先双击尝试打开，再到「系统设置 → 隐私与安全性」点击「仍要打开」；macOS 14 及更早版本可右键 → 打开 |
| 「第一次怕打反废纸怎么办」 | 向导翻面页内置了「出纸方向校准页」，先用 1 张纸试打两面验证即可；选定后会自动记住，且奇数面逆序打印会自动提醒先抽出最后一张空白背面的纸 |
| 「打印小册子用自动双面机该选长边还是短边翻转」 | 横向纸中缝对折（小册子、A3 对折试卷）应选**沿短边翻转**；纵向纸（普通文档、书页上下排列）选**沿长边翻转**。使用 BetterPrint 手动双面向导时则保持系统驱动为「单面打印」 |

## 数据追踪

- Release 下载量：仓库 Insights → Traffic / Releases 下载计数
- Star 曲线与发帖时间对照：star-history.com
- Issue 高频问题 → 沉淀到 README 已知限制 / FAQ，并转化为 [IMPROVEMENT_PLAN.md](IMPROVEMENT_PLAN.md) 任务
