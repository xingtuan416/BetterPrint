# BetterPrint 传播清单（P1-4）

> 目标：第一波真实用户与 issue。原则——**产品能自圆其说再发**：README 里有 GIF、Release 有安装包、已知限制写得清楚。

## 发帖前检查（全部勾完才发）

- [ ] Release 页有 Setup / Portable 安装包，下载可直接安装运行
- [ ] README 首屏 GIF（docs/images/demo.gif）能看清整个向导流程
- [ ] 用一台「从没装过开发环境」的电脑（或虚拟机）装一遍，确认无缺依赖
- [ ] 准备一张真实打印样张的照片（正反面配对正确）——比任何截图都有说服力

## 渠道与节奏

| 顺序 | 渠道 | 标题参考 | 时机 |
| --- | --- | --- | --- |
| 1 | 少数派 / V2EX | 「写了个月底工具：单面打印机跟着提示翻面，就能双面打印」 | 周二到周四晚上 8-10 点 |
| 2 | 吾爱破解 | 同上，附免安装版下载 | 第一帖反响好之后 |
| 3 | Reddit r/software | "I built a free Windows app: manual duplex printing wizard for printers without duplex units" | 中文帖反馈吸收后 |
| 4 | Hacker News (Show HN) | "Show HN: BetterPrint – manual duplex printing for printers without duplex units" | 美东周二-周四上午 |

## 发帖内容要点（以 V2EX / 少数派为例）

1. **开场讲痛点，不讲技术**：家用打印机大多没有自动双面；手动双面要算页序、选正逆序，错一次废一批纸；
2. **一张 GIF 讲清流程**：打正面 → 提醒翻面 → 反面自动正逆序；
3. **主动交代局限**：Word 为近似渲染、200DPI 位图输出——诚实比被用户发现更好；
4. **隐私一句话**：文档全程本地处理，不上传；
5. **结尾要反馈**：附打印机型号收集（ especially 出纸方向），为校准页功能攒数据。

## 常见问题预写（发帖后高频回复）

| 问题 | 回复口径 |
| --- | --- |
| 「打印机驱动里不是有手动双面吗」 | 很多入门机型没有该选项；且驱动不管页序校验，打错照样废纸 |
| 「为什么不用 Word 自带的小册子打印」 | Word 只对 Word 文档有效，且没有翻面提醒；BetterPrint 支持 PDF/图片/多文件合并 |
| 「会不会上传我的文档」 | 不会，全程本地处理，代码开源可审查 |
| 「macOS 能用吗」 | 已提供 arm64 / x64 dmg，未签名需右键打开 |
| 「打反了怎么办」 | 向导里选一次出纸方向即记住；校准页功能在路线图（也可先用一张纸试打验证） |

## 数据追踪

- Release 下载量：仓库 Insights → Traffic
- Star 曲线与发帖时间对照：star-history.com
- Issue 高频问题 → 更新 README FAQ + 转化为路线图项
