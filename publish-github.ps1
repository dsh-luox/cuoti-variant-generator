# 错题变式题生成器 —— 一键把本地仓库推到 GitHub 的辅助脚本
# 用法：双击 publish-github.bat，或在本目录运行
#   powershell -ExecutionPolicy Bypass -File .\publish-github.ps1
# 需要先在 GitHub 网页创建一个空仓库（不要勾选 README / .gitignore / License）。
param([string]$RepoUrl = "")

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $root

Write-Host ""
Write-Host "=== 错题变式题生成器 · 上传到 GitHub ===" -ForegroundColor Cyan
Write-Host ""

$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitCmd) {
    # 本机已先准备好了便携版 Git（不会改系统 PATH）；找不到系统 Git 时自动用它
    $localGit = Join-Path (Split-Path -Parent $root) '.toolchains\git-portable\cmd\git.exe'
    if (Test-Path -LiteralPath $localGit) {
        $env:Path = (Split-Path -Parent $localGit) + ';' + $env:Path
        $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    }
}
if (-not $gitCmd) {
    Write-Host "没有找到 git。请先安装 Git for Windows（https://git-scm.com/download/win），重开终端后再运行本脚本。" -ForegroundColor Yellow
    exit 1
}

# 如果系统启用了代理，git 需要 HTTPS_PROXY 才能连上 github.com（浏览器能上但命令行不能上时常见）
try {
    $ie = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    if ($ie -and $ie.ProxyEnable -eq 1 -and $ie.ProxyServer -and -not $env:HTTPS_PROXY) {
        $proxy = [string]$ie.ProxyServer
        if ($proxy -notmatch '^(https?|socks5?)://') { $proxy = 'http://' + $proxy }
        $env:HTTPS_PROXY = $proxy
        $env:HTTP_PROXY = $proxy
        Write-Host "检测到系统代理，git 本次将通过 $proxy 访问 GitHub。"
    }
} catch { }

if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
    Write-Host "当前目录不是 git 仓库（没有 .git）。请确认脚本放在项目根目录。" -ForegroundColor Yellow
    exit 1
}

# 安全检查：确保敏感文件没有被 git 跟踪
$tracked = & git ls-files
if ($LASTEXITCODE -ne 0) { Write-Host "git ls-files 失败。"; exit 1 }
$risky = @($tracked | Where-Object { $_ -match '(^|/)keystore\.properties$' -or $_ -match '(^|/)keystore/' -or $_ -match '\.jks$' -or $_ -match '\.keystore$' })
if ($risky.Count -gt 0) {
    Write-Host "暂停：检测到这些疑似签名机密文件已被 git 跟踪，请先移除再上传：" -ForegroundColor Red
    $risky | ForEach-Object { Write-Host "  $_" }
    exit 1
}

$dirty = @(& git status --porcelain)
if ($LASTEXITCODE -ne 0) { Write-Host "git status 失败。"; exit 1 }
if ($dirty.Count -gt 0) {
    Write-Host "工作区还有未提交的改动：" -ForegroundColor Yellow
    $dirty | ForEach-Object { Write-Host "  $_" }
    Write-Host "请先把改动提交： git add -A ; git commit -m \"update\" ; 再重新运行本脚本。"
    exit 1
}

$branch = ((& git branch --show-current) | Out-String).Trim()
if ($branch -ne 'main') {
    Write-Host "当前分支是 '$branch'，不是 main。请确认不要上传错分支。" -ForegroundColor Yellow
    exit 1
}

$existing = ''
$oldEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$existingRaw = & git config --get remote.origin.url 2>$null
$existingExit = $LASTEXITCODE
$ErrorActionPreference = $oldEap
if ($existingExit -eq 0 -and $existingRaw) { $existing = (($existingRaw | Out-String).Trim()) }

if (-not $RepoUrl -and $existing) {
    $RepoUrl = $existing
    Write-Host "检测到已保存的仓库地址：$RepoUrl" -ForegroundColor Cyan
    Write-Host "直接使用这个地址。"
}
if (-not $RepoUrl) {
    Write-Host "请先在 GitHub 网页创建一个【空仓库】（New repository，不要勾 README / .gitignore / License）。"
    Write-Host "创建后复制它的 HTTPS 地址，例如： https://github.com/你的用户名/cuoti-variant-generator.git"
    Write-Host ""
    $RepoUrl = Read-Host "把仓库地址粘贴到这里，然后按回车"
}

$RepoUrl = $RepoUrl.Trim().Trim('"').Trim("'")
if ($RepoUrl -match '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') { $RepoUrl = 'https://github.com/' + $RepoUrl }
if (-not $RepoUrl.StartsWith('https://github.com/')) {
    Write-Host "仓库地址应以 https://github.com/ 开头（请用 HTTPS 地址，不要用 SSH 地址）。" -ForegroundColor Yellow
    exit 1
}
if ($RepoUrl.EndsWith('/')) { $RepoUrl = $RepoUrl.TrimEnd('/') }
if (-not $RepoUrl.EndsWith('.git')) { $RepoUrl = $RepoUrl + '.git' }

if ($existing) {
    if ($existing -ne $RepoUrl) {
        $oldEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & git remote set-url origin $RepoUrl
        $remoteExit = $LASTEXITCODE
        $ErrorActionPreference = $oldEap
        if ($remoteExit -ne 0) { Write-Host "修改 git remote 失败。"; exit 1 }
    }
} else {
    $oldEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & git remote add origin $RepoUrl
    $remoteExit = $LASTEXITCODE
    $ErrorActionPreference = $oldEap
    if ($remoteExit -ne 0) { Write-Host "添加 git remote 失败。"; exit 1 }
}

Write-Host ""
Write-Host "准备推送到：$RepoUrl" -ForegroundColor Cyan
Write-Host "（第一次推送会弹出 GitHub 浏览器登录 → 点 Sign in with your browser → 授权即可；不需要把密码发给我）"
Write-Host ""

$oldEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& git push -u origin main
$pushExit = $LASTEXITCODE
$ErrorActionPreference = $oldEap
if ($pushExit -ne 0) {
    Write-Host ""
    Write-Host "推送没有成功。请检查：" -ForegroundColor Yellow
    Write-Host "  1. GitHub 上是否已经创建同名仓库？必须先在网页新建空仓库，不能带 README/许可文件。"
    Write-Host "  2. 仓库地址里的用户名/仓库名是否写对？（复制地址栏里的地址）"
    Write-Host "  3. 如果提示身份验证失败：重新运行脚本，在弹出窗口点 Sign in with your browser 登录 GitHub。"
    Write-Host "  4. 如果仓库里已经有文件（创建时勾了 README）：最简单是删除该仓库，重新建一个空仓库，再运行本脚本。"
    exit 1
}

$web = $RepoUrl -replace '\.git$', ''
Write-Host ""
Write-Host "上传成功！" -ForegroundColor Green
Write-Host "用浏览器打开：$web"
Write-Host "刷新页面后应能看到 README 和截图；APK 在 app/dist/错题变式-v0.3.0.apk。"
