# 错题变式题生成器

> 给中国高中数学学习者用的「错题变式」Android App：拍/输入一道错题，先看原题答案与解析，再练 3 道同考点的分层变式。界面走「晨雾丁香 · 奶油纸感」。

[![当前版本](https://img.shields.io/badge/version-v0.3.0-6A559F)](<app/手机端v0.3说明.md>)
[![平台](https://img.shields.io/badge/Android-8.0%2B-86AB9D)]()
[![许可](https://img.shields.io/badge/code-MIT-F2B69C)](LICENSE)

<p align="center">
  <img src="app/dist/screenshots/06-result-closed.png" width="260" alt="结果页：变式答案与原题答案默认都藏起">
  <img src="app/dist/screenshots/06b-origin-answer.png" width="260" alt="点开后：原题答案与分步解析">
  <img src="app/dist/screenshots/05-loading.png" width="260" alt="加载页会显示找到的本地同考点真题数">
</p>
<p align="center"><sub>390×844 本地模拟渲染（无头 Chrome + 模拟原生桥，非真机截屏）</sub></p>

## 立即安装

**Android 8.0 及以上**，下载 [错题变式-v0.3.0.apk](<app/dist/错题变式-v0.3.0.apk>)（约 1.76 MB）→ 传到手机 → 点开安装（允许未知来源）→ 打开「错题变式」。

首次打开：欢迎页 → **连接 DeepSeek** → 粘贴你自己的 DeepSeek API Key → **测试连接** → 上传错题。

- API Key 在 DeepSeek 开放平台创建，按你自己的用量付费；**不要把 Key 发给任何人，也不要提交到 GitHub**。
- Key 只保存在手机 Android Keystore 加密存储里（AES-GCM）；应用不使用任何自有服务器，出题时由手机直连 `api.deepseek.com`。
- 权限只有「联网」。相机/相册通过系统入口调用；照片仅临时处理，不长期保存原图。
- 错题记录和答案存在手机本机；目前没有云同步/导出，卸载或清除应用数据会丢失。

安装/更新细节见 [手机端 v0.3.0 说明](<app/手机端v0.3说明.md>)。

## 它能做什么（v0.3.0）

- **三种输入**：拍照、从相册选图、粘贴或打字；拍照后先用 `deepseek-flash` 做图文 OCR，文字识别结果**可手动改**再确认。
- **先解原题**：确认出题后，**原错题本身**也会给出最终答案、分步解析和回验（`original`），与 3 道变式一起生成。
- **3 道分层变式**：基础加固 → 同类巩固 → 综合提高，每道带考点、题型、难度、建议用时、答案、步骤、考法参照、易错提醒。
- **答案默认藏起**：变式答案、原题答案在点击按钮前**根本不放进页面 DOM**；只有按下「查看答案与解析 / 查看原题答案与解析」才会出现，切难度重新藏起，回看旧记录同样默认藏起。
- **数学质量严格校验**：AI 返回 JSON 后，程序检查字段、难度阶梯、选项、步骤数、答案精确形式、与真题/彼此的相似度等；拒收 `≈`、三位以上小数、无限小数、无解、照抄原题、硬加第(3)问等；不通过时**自动带着原因返工一次**，还不通过就不显示。
- **数据友好/考法常见（v0.3 新增）**：提示词要求先设计方便手算的数据，根号内≤10、分母≤12、不嵌套根号，难度来自思路而非坏算数；考法必须是全国卷/新高考卷常见设问，解答题最多两问，不为了凑难度生造冷门小问。
- **本地真题参考库**：636 道（35 套卷）第一版参考库，每条最多检索 5 道送进提示词；带图题不进提示词。答案/解析来自公开汇编，仍需逐题人工审校（详情见 [题库说明](<app/bank/README.md>)）。
- **错题本**：本地持久化，搜索题目/考点、按考点筛选、回看；失败也先保存原题，可重试。
- **失败处理**：区分无网络/超时/401 Key 无效/402 余额不足/429/5xx；原题不丢。

## 已知限制 / 待做

- 目前只做了 **Android**（原生 WebView 壳，minSdk 26，targetSdk 34）；iPhone 与 HarmonyOS NEXT 未支持。
- **还没有用真实 API Key 做过 CI 级实测**；自动化测试用模拟原生桥，真实模型输出会随 DeepSeek 服务变化。数学题/答案请自己再核对，不能把 AI 当标准答案的唯一来源。
- 636 道参考题库**还没逐题人工审校完**，难度、分值暂未录入，知识点是关键词归类（启发式）。题库来源为公开开源 LaTeX 汇编，不是教育部官方发布。
- 原题/变式由 AI 生成，提示词和程序校验只能降低错误概率，**不能保证零错误**；发现错题请提交 Issue（带上题目文本、年份卷别/截图）。
- 尚未做「再来一组」、导出/导入备份、错题删除/掌握标记、内置公式渲染、iOS 等。

## 技术架构

非常薄的原生 Android 壳 + 内置纯静态 Web UI + JavaScript 逻辑；不需要搭建服务器。

```
错题变式题生成器/
├─ app/
│  ├─ www/                  界面源码（index.html / styles.css / app.css / core.js / app.js / bank.js）
│  ├─ android/              原生 Android 壳：WebView、Android Keystore、HTTPS、相机/相册/图片压缩
│  ├─ bank/                 真题参考库：questions.active.json、excluded.json、draft 原始草稿、说明
│  ├─ tools/                LaTeX 题源解析、题库构建脚本、原始 .tex 缓存
│  ├─ tests/                Node 自动测试 + Chrome 流程测试 + 截图脚本 + 样例 JSON
│  ├─ dist/                 v0.3.0 APK + 校验值 + 实际 App 预览截图
│  ├─ 手机端v0.3说明.md     当前版本的安装、更新、验证与限制
│  ├─ build-apk.ps1         本机 Windows 打包辅助脚本
│  └─ 手机端v0.1/0.2说明.md  历史版本记录
├─ design/v1/               最初确认的设计原型、13 张界面稿、设计说明、评审记录
├─ README.md
├─ LICENSE                  MIT（仅原创代码/文档；第三方题库不下同许可）
├─ THIRD_PARTY_NOTICES.md   题库/上游来源与许可证
├─ SECURITY.md              机密与 API Key 处理
├─ .gitignore               已排除签名库、密码、构建产物、旧 APK
└─ 上传到GitHub.md          给第一次用 GitHub 的人看的操作步骤
```

### 主要文件

| 文件 | 作用 |
|---|---|
| `app/www/core.js` | 提示词、OCR/生成请求构造、本地题库检索、严格 JSON 校验 + 数据/格式检查、原题解析校验 |
| `app/www/app.js` | 真实 App 流程：连接 Key、拍照 OCR、确认、出题、隐藏答案、原题解析、错题本、失败重试 |
| `app/www/index.html` `styles.css` `app.css` | 手机界面（390×844 基准，360dp 窄屏兜底） |
| `app/android/app/src/main/java/com/cuoti/variant/MainActivity.java` | WebView 壳、Keystore 加解密、HTTPS、相机/相册、EXIF 转正/压缩 |
| `app/tools/parse-corpus.mjs` `build-bank.mjs` | 开源 LaTeX 试卷 → 结构化题库 → 筛选/去重/主题归类 → `bank.js` |
| `app/tests/*.test.mjs` | 回归测试（见下） |
| `design/v1/index.html` | 最早确认的交互设计原型（可浏览器直接打开） |

### 输入 → 生成流程

1. 拍照/相册/文字 → 需要时先 OCR；用户核对并修改识别文字。
2. 点击「确认无误，开始出题」：**先把原题记录保存到本地**（状态生成中）。
3. 本地检索：按主题 + 关键词 + 字符相似度从 636 道参考库取最多 5 道**无图**真题；未检索到就按常见全国卷风格命题。
4. 把原题 + 5 道 LaTeX 参考题交给 `deepseek-flash`（官方 API，thinking 开启，JSON 输出，`reasoning_effort=high`），要求一次返回 `original` 与 3 道 `variants`。
5. 程序严格校验；不合格就带错误信息自动重试一次；仍不合格 → 失败页，不显示不合格内容。
6. 通过后展示结果页；原题与变式答案都默认隐藏，点按钮才进入 DOM。
7. 关闭/重开 App：Key 从 Keystore 取回、记录从 localStorage 读回（v0.3 也兼容旧记录「补上原题解析」）。

## 运行测试

需要 Node.js（开发用 v26；建议 ≥20）与 Chrome（流程测试中 Chrome 路径写在 `app/tests/app.flow.test.mjs` 与 `qa-shots.mjs`，在别的电脑上请改成你的 Chrome 路径）。

```powershell
cd app
node tests\core.test.mjs       # 25 项：提示词/校验/检索/原题解析
node tests\bank.test.mjs       # 21 项：636 题审计、检索 bug 回归、550/550 自检索
node tests\app.flow.test.mjs   # 55 项：模拟原生桥的真实界面流程（无真实 API 费用）
node tests\qa-shots.mjs        # 可选：生成 app/dist/screenshots 的界面截图
```

v0.3.0 的测试结果：**core 25/25、bank 21/21、flow 55/55**；APK 用 Gradle 8.9 + AGP 8.7.3 + JDK 21 + Android SDK 35 构建，`apksigner verify` 通过，SHA-256 见 [校验文件](<app/dist/错题变式-v0.3.0.apk.sha256.txt>)。

## 自己打包 Android（可复现）

环境要求：JDK 17+、Android SDK Platform 35 / Build-Tools 35、Gradle 8.9；项目目录可含中文（`gradle.properties` 已设 `android.overridePathCheck=true`）。本仓库**不含**签名库与密码。

1. 把 `app/android/keystore.properties.example` 复制为 `app/android/keystore.properties`，填你自己的 keystore 信息；keystore 放 `app/android/keystore/` 下（该目录已被 `.gitignore` 忽略）。
2. 在 `app/android` 下执行 Gradle `assembleRelease`；然后把 `app/android/app/build/outputs/apk/release/app-release.apk` 复制到 `app/dist/` 并改名。
3. Windows 辅助脚本 `app/build-apk.ps1` 会先同步 `www → assets`、跑 3 组测试、调用 Gradle 并复制到 `app/dist/错题变式-v0.3.0.apk`。该脚本默认了本机工具链路径（JDK、与项目同级的 `.toolchains`）；换电脑请改脚本里的路径或按上面手动跑。

> ⚠️ **绝对不要提交** `app/android/keystore/`、`app/android/keystore.properties` 或你的 API Key。它们都已写入 `.gitignore`。发布签名库一旦泄露，别人可以冒充你发布更新。

## 数据来源、致谢与许可

- **题目/答案/解析**：来自公开开源项目 [DxAThing/Gaokao-Math-Problems-Compilation](https://github.com/DxAThing/Gaokao-Math-Problems-Compilation)（commit `27ebe86b2b65b9106f37772af2878e6e0d7ff0ed`，**CC BY-SA 4.0**），其上游为 [deekur/gaokaomath](https://github.com/deekur/gaokaomath)（**CC BY 4.0**）。我们做了 LaTeX 解析、清洗、筛选、去重、关键词归类、剥离图源代码等修改；派生题库仍按 **CC BY-SA 4.0** 共享，署名与来源详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 [app/bank/README.md](<app/bank/README.md>)。
- 它们**不是**教育部官方发布，不等同于官方答案；如果发现错漏，请提 Issue。
- **本项目原创的代码与文档**：MIT，见 [LICENSE](LICENSE)。第三方题库/上游内容不在 MIT 范围内。
- 运行时依赖 AndroidX Core / ExifInterface（Apache-2.0，构建时由 Gradle 解析，不在本仓库分发源码）；大模型服务由 [DeepSeek](https://www.deepseek.com) 提供，本项目与其无隶属关系。
- 设计与界面：初版设计稿及评审记录在 [design/v1/](design/v1/)；配色「晨雾丁香」、奶油纸感，全靠代码字体/渐变/几何形状实现，无外部图片素材。

## 截图

更多界面（欢迎、连接、确认、加载、答案展开、错题本、我的、错误页）在 [app/dist/screenshots/](app/dist/screenshots/)；最初设计原型在 [design/v1/overview.png](design/v1/overview.png)。

## 上传到 GitHub

仓库已经整理好了，包括本地 git 初始提交。具体操作（零代码网页 + 一键脚本）见 **[上传到GitHub.md](<上传到GitHub.md>)**。

## 免责声明

本项目用于个人学习与错题练习。AI 生成的题目、答案和解析可能出错；遇到矛盾请以教材/老师/标准答案为准。请遵守 DeepSeek 服务条款并妥善保管自己的 API Key。高考题型/政策以当年官方发布为准。
