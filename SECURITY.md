# 安全与隐私说明

## 本仓库永远不放的东西

- 用户的 DeepSeek API Key；
- Android 发布签名库 `app/android/keystore/`；
- `app/android/keystore.properties`（签名密码）；
- 任何 `.env`、私钥、密码、个人 token。

这些路径已经写入 [.gitignore](.gitignore)。**请不要在提 Issue、截图、Pull Request 里粘贴 API Key、签名库或带 Key 的日志。**

## App 对 API Key 的处理

- 连接的 Key 只保存在这台手机的 **Android Keystore** 里：用 AES-256-GCM 加密后存到 App 私有的 SharedPreferences；不写进 APK、localStorage、日志或本仓库。
- Key 仅在调用 DeepSeek 官方 API 时，由手机直接通过 HTTPS 发到 `https://api.deepseek.com`（`Authorization: Bearer ...`）；本项目没有自有服务器，也不经过作者。
- 请求只包含：你上传题目的文字（或经本机压缩后的题目照片临时 data URL）与本地检索到的少量真题参考，用来请求 OCR 与生成。
- 照片只在内存/临时缓存里用于本次识别，不长期保存原图；错题本保存的是文字题与生成的答案。
- 卸载或清除应用数据会删掉本机保存的 Key 与错题本记录。

## 用户需要自己注意

- 不要把 API Key 填进非官方 App；不要把它发到聊天、Issue 或 PR。
- 不要把自己的 `app/android/keystore` 或 `keystore.properties` 上传到 GitHub；泄露签名库可能让别人冒充你发布更新。
- Android 8.0+ 的系统 WebView 若是很旧的版本，请先在应用商店更新「Android System WebView / Chrome」。
- 使用 AI 生成的题目/解析时，请自己核对；安全上不要把 API Key 或其他敏感信息写进题目文字或照片里。

## 报告问题

- 一般 bug/题目纠错：在本仓库的 GitHub Issues 新开一条（带题目文本、年份卷别题号/截图，但**不要带 API Key**）。
- 若发现密钥泄露或安全漏洞：请先**停用/更换**对应的 DeepSeek Key 或签名证书，不要在公开 Issue 里贴密钥；可在 GitHub 上私信仓库维护者（若有）或先用 Issue 简述。
