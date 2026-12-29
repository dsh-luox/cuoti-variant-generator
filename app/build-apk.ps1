# 重新打手机版 APK（给下一次迭代用）。
# 用法：在 PowerShell 里执行  & 'E:\Ai项目\错题变式题生成器\app\build-apk.ps1'
$ErrorActionPreference = 'Stop'
$appRoot = $PSScriptRoot
$workspace = Split-Path -Parent (Split-Path -Parent $appRoot)
$toolchain = Join-Path $workspace '.toolchains'
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:ANDROID_HOME = Join-Path $toolchain 'android-sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_USER_HOME = Join-Path $toolchain 'gradle-home'
$env:GRADLE_OPTS = '-Dfile.encoding=UTF-8'

# 1) www -> android assets（必须做，不然 APK 里的网页是旧的）
Copy-Item -Recurse -Force (Join-Path $appRoot 'www\*') (Join-Path $appRoot 'android\app\src\main\assets\www\')

# 2) 跑测试
Push-Location $appRoot
try {
    node tests\core.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'core.test failed' }
    node tests\bank.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'bank.test failed' }
    node tests\app.flow.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'app.flow.test failed' }
} finally { Pop-Location }

# 3) 打包
$gradle = Join-Path $toolchain 'gradle-8.9\bin\gradle.bat'
$android = Join-Path $appRoot 'android'
Push-Location $android
try {
    & $gradle assembleRelease --no-daemon --console=plain
    if ($LASTEXITCODE -ne 0) { throw 'gradle build failed' }
} finally { Pop-Location }

# 4) 复制发布文件
$apk = Join-Path $android 'app\build\outputs\apk\release\app-release.apk'
$dstDir = Join-Path $appRoot 'dist'
New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
$dst = Join-Path $dstDir '错题变式-v0.3.0.apk'
Copy-Item -LiteralPath $apk -Destination $dst -Force
$hash = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
Set-Content -LiteralPath ($dst + '.sha256.txt') -Value "$hash  错题变式-v0.3.0.apk" -Encoding UTF8
Write-Host "APK built: $dst"
Write-Host "SHA256: $hash"
