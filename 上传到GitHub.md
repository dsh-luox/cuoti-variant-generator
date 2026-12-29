# 把「错题变式题生成器」上传到 GitHub

> 给第一次用 GitHub 的你的操作单。本地仓库已经整理好并做了第一个提交（commit），**你只需要在 GitHub 网页新建一个空仓库，然后双击一个脚本**。

## 开始前先知道

- 仓库目录：`E:\Ai项目\错题变式题生成器`
- 这台电脑已经准备好 Git；我已经把可公开的文件整理并提交到 `main` 分支。
- 已排除（**不会上传**）：`app/android/keystore/`（签名库）、`app/android/keystore.properties`（签名密码）、Gradle 构建缓存、旧版 APK、日志、大体积题源缓存等。
- 已包含：完整源码、设计稿、文档、636 道真题参考库（CC BY-SA 4.0 署名已写）、最新 `app/dist/错题变式-v0.3.0.apk`、校验值与界面截图。
- **任何 API Key 都没有在仓库里**；以后也不要把 API Key、签名库、`keystore.properties` 发到 GitHub。

## 第 1 步：在 GitHub 建一个**空仓库**

1. 用电脑浏览器打开 <https://github.com>，登录（没有账号就先注册）。
2. 点页面右上角的 **＋** → **New repository**。
3. 填写：
   - **Repository name**：`cuoti-variant-generator`（可以换成别的英文名，不能用中文和空格）
   - **Description**（可复制粘贴）：
     `错题变式题生成器：拍一道数学错题，先看原题解析，再练 3 道分层变式（Android + DeepSeek）`
   - 可见性：想公开就选 **Public**（别人能看、能下载）；想自己先看就选 **Private**。
   - **不要勾选** `Add a README file`、`Add .gitignore`、`Choose a license` —— 三个都不要选，保持空仓库。
4. 点绿色的 **Create repository**。
5. 创建成功后，地址栏是 `https://github.com/你的用户名/cuoti-variant-generator`。
   点绿色的 **Code** 按钮，在 HTTPS 标签下复制地址，形如：
   `https://github.com/你的用户名/cuoti-variant-generator.git`

> 如果仓库里已经自动生成了 README，先不要急：把仓库地址发给维护你的 AI，可以把远端 README 合并进本地历史后再推；当然最简单的办法还是进 Settings → 拉到最底 Danger Zone → Delete this repository 删除它，按上面重建成空仓库。

## 第 2 步：双击一键脚本上传

1. 在文件资源管理器打开 `E:\Ai项目\错题变式题生成器`。
2. 双击 **`publish-github.bat`**（如果不放心，可右键 → 以管理员身份运行，不过一般不用）。
3. 如果本机已经保存过仓库地址（比如之前运行过一次），脚本会直接显示“检测到已保存的仓库地址”并继续；否则黑框会提示粘贴地址，按 `Ctrl+V` 粘贴第 1 步复制的 HTTPS 地址，按回车。
4. 第一次推送需要登录 GitHub（Git Credential Manager 的**设备码**方式）：
   - 黑框里会显示一个一次性设备码，形如 `XXXX-XXXX`，并可能自动打开 `https://github.com/login/device`；
   - 在浏览器里登录 GitHub 后输入这个设备码（没自动打开就手动访问那个网址），点授权；
   - 授权成功后回到黑框，它会自动继续上传；
   - 这种方式不走 `127.0.0.1` 本地回调，不会出现“无法访问 127.0.0.1”的页面。
   - 如果本机没有弹出设备码而是问用户名/密码：用户名填 GitHub 用户名；密码要填 Personal Access Token（不是账号登录密码）。如果觉得麻烦，改用下面的「不想用脚本：GitHub Desktop」。
5. 看到 **上传成功！** 后面的网址，用浏览器打开并刷新。页面应显示 README、截图、APK 链接。

### 等价的手动命令（如果你更喜欢自己在 PowerShell 里跑）

```powershell
cd "E:\Ai项目\错题变式题生成器"

# 把地址换成你自己的仓库地址
$repo = "https://github.com/你的用户名/cuoti-variant-generator.git"

git remote remove origin 2>$null
git remote add origin $repo
git push -u origin main
```

（如果弹出登录，同上。没有 GitHub 账号请先注册。）

## 第 3 步：上传完检查一下

1. 仓库首页能看到中文 README 和 3 张截图；简介/About 可点右侧齿轮设置：
   - Description：`错题变式题生成器：高中错题的分层变式练习 Android App（DeepSeek + 636 道全国卷参考库）`
   - Topics（可选）：`android` `gaokao` `math` `education` `deepseek` `webview`
2. 点 `app/dist/错题变式-v0.3.0.apk` → 应出现 **Download** 按钮，能下载 1.76 MB 的安装包。
3. 点 `app/手机端v0.3说明.md`、`app/bank/README.md`、`design/v1/index.html` 看是否正常。
4. 点 GitHub 顶部 **Issues** 可以开一个测试 issue，也可以启用它收集反馈。

### 可选：做一个 Releases 下载页

GitHub 首页右侧的 **Releases** → **Draft a new release**：
- Choose a tag → 输入 `v0.3.0` → Create new tag
- Title：`错题变式 v0.3.0`
- 在附件区拖入 `E:\Ai项目\错题变式题生成器\app\dist\错题变式-v0.3.0.apk`（可以一并拖入 `.sha256.txt`）
- 点 **Publish release**

以后别人直接点 Releases 就能下载 APK，比直接点仓库里的文件更正式。不做也完全能上传成功。

## 如果不想用脚本：用 GitHub Desktop（纯图形界面）

1. 打开 <https://desktop.github.com/> 下载并安装 **GitHub Desktop**。
2. 打开它 → `File` → `Add local repository…` → 选择 `E:\Ai项目\错题变式题生成器`。
3. 选好后点 **Publish repository**，填仓库名 `cuoti-variant-generator`，选择 Public/Private，点 Publish。
4. 上传完成后浏览器打开你的 GitHub 账号 → 找到该仓库即可。

（GitHub Desktop 会自动使用它的登录，不需要敲命令。）

## 常见问题

| 提示 | 怎么处理 |
|---|---|
| `repository not found` / 404 | 仓库没建好，或地址里的用户名/仓库名写错了。先在 GitHub 网页建好仓库，再从网页 Code 按钮复制 HTTPS 地址。 |
| `remote: Repository not found` 但地址对 | 检查是否登录了正确的 GitHub 账号（授权窗口里的账号）；私有仓库还要对当前账号有权限。 |
| `Updates were rejected… fetch first` | 新建仓库时勾了 README / .gitignore。删掉这个仓库，重新创建**空仓库**（三个勾都不用选），再跑脚本。 |
| 提示“工作区还有未提交的改动” | 双击脚本前不要修改文件；或先在终端运行 `git add -A` → `git commit -m "update"` → 再运行脚本。 |
| 提示“没有找到 git” | 关掉黑框，重新双击一次（让新安装的 Git 进入 PATH）；仍不行就装 GitHub Desktop 用图形界面。 |
| 提示身份验证失败 | 重新运行 `publish-github.bat`，在 GitHub 弹窗里 Sign in with your browser 登录；或在 Windows「凭据管理器」中删掉 GitHub 凭据后重试。 |
| 不小心上传了 `keystore.properties` 或 `.jks` | 立刻删除仓库/相关文件并停用该签名证书，重新生成签名库；**不要只删 commit 以为没事**。API Key 泄露就立刻去 DeepSeek 开放平台作废重建。 |

## 以后改代码了怎么更新

本项目已经把 `origin` 配好；以后（或者叫我来改）更新后，在项目目录打开终端运行：

```powershell
git add -A
git commit -m "写一句你改了什么"
git push
```

或继续用 `publish-github.ps1` 前先提交。**提交前请确认 `git status` 里没有 keystore / key**；`.gitignore` 已经帮你排除它们。
