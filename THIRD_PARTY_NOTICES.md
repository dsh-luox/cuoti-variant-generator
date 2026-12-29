# Third-Party Notices / 第三方来源与许可

Last updated: 2026-12-29

本项目原创的代码、界面和文档按 [LICENSE](LICENSE) 的 MIT 许可发布。下面列出的第三方内容**不从属于 MIT**；它们的权利归原作者/相应权利人，使用和再分发时请遵守相应许可。

## 1. 高考数学真题参考库（派生数据集）

`.tex` 题源缓存、`app/bank/questions.active.json`、`app/bank/questions-raw.json`、`app/bank/excluded.json`、`app/www/bank.js` 中的题目文字、答案与解析，以及 `app/tools/gaokao-corpus/content/` 下的原始 LaTeX 文件，来源于：

- **项目**：DxAThing/Gaokao-Math-Problems-Compilation
  - 链接：https://github.com/DxAThing/Gaokao-Math-Problems-Compilation
  - 取用 commit：`27ebe86b2b65b9106f37772af2878e6e0d7ff0ed`（2026-12-14）
  - 许可：**Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**
  - 许可链接：https://creativecommons.org/licenses/by-sa/4.0/
- **上游**：deekur/gaokaomath
  - 链接：https://github.com/deekur/gaokaomath
  - 许可：**Creative Commons Attribution 4.0 International (CC BY 4.0)**
  - 许可链接：https://creativecommons.org/licenses/by/4.0/
  - 上游项目 README 声明对整理方式、目录结构与说明性内容保留权利、试题来源公开资料与已出版资料。

**我们（本项目）做的修改**：从 LaTeX 源码解析出结构化题目；筛选掉答案/解析缺失、已知源卷有错、重复题干与图形选项等不完整条目（原 849 → 正式 636）；提取选择题选项；剥离解析中的 TikZ 图源代码；对主题与关键词做启发式归类；将选择题答案字母与选项一并格式化供检索使用；生成 `bank.js`。题目、答案、解析的原始文字没有改写。原始 `.tex` 文件保留原样作为来源证明。

**衍生的题库数据（`app/bank` 与 `app/www/bank.js`）继续以 CC BY-SA 4.0 共享**，并保留上述上游来源与作者署名。你若转载/再分发：

1. 保留本项目、DxAThing/Gaokao-Math-Problems-Compilation 与 deekur/gaokaomath 的来源链接；
2. 说明你做了哪些修改；
3. 你基于该数据制作的改编也须按 CC BY-SA 4.0（或兼容许可）共享，不得附加额外限制。

说明：这些题目最初来自高考真题/公开出版物，命题与出版方的权利仍归各自权利人；两个开源仓库存放的是公开资料的整理排版。若权利人认为某道题不宜在此公开，请提 Issue，我们会移除/替换。

## 2. 界面、代码与依赖

- **本仓库原创的 HTML/CSS/JS 界面与流程、Android Java 壳代码、测试、文档、设计稿**：MIT（见 [LICENSE](LICENSE)）。
- **AndroidX Core 1.13.1**、**AndroidX ExifInterface 1.3.7**：Apache License 2.0；通过 Gradle 在构建时从 Google Maven/Maven Central 下载，本仓库不分发其源码。
- **Android SDK / Gradle / AGP**：各按其自身许可；本仓库不包含其二进制。
- **DeepSeek API**（`deepseek-flash`）：由用户使用自己的 API Key 调用 DeepSeek 的服务，受 DeepSeek 条款和计费规则约束；本仓库不含任何 API Key，也不代表 DeepSeek 官方。
- **字体**：界面使用系统自带的宋体/无衬线字体栈，没有随仓库捆绑字体文件。

## 3. 许可总结

| 内容 | 许可 |
|---|---|
| 原创 App 代码、界面、文档、设计稿、测试 | MIT |
| 题目/答案解析数据、派生题库 `bank.js`、`.tex` 题源 | CC BY-SA 4.0（上游 CC BY 4.0；需署名） |
| AndroidX 依赖（不在仓库内） | Apache-2.0 |
| 高考原题文字/出版内容 | 归原命题、出版单位所有；本项目仅作学习参考，非官方发布 |

若你是版权权利人并希望移除某些内容，请通过 GitHub Issue 联系；我们会在核实后尽快处理。
