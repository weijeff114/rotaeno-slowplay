# 任务：实现 Android 外壳 + 免 Gradle 构建脚本

你在一台 Windows 机器上，工作目录是 `C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay`。

先读 `spec/SPEC.md`（完整需求、Java⇄JS 契约、工具链路径）。

## 你负责的文件（不要碰 `android/assets/www/` 里的任何东西，那由别人负责）

1. `android/AndroidManifest.xml`
2. `android/src/com/rotaeno/slowplay/MainActivity.java`（可以拆多个文件，都在这个包下）
3. `android/res/values/strings.xml`（以及必要的 `res/mipmap-*` 或直接用 `@android:drawable/sym_def_app_icon`，不要引入外部图片）
4. `tools/build.ps1` —— 纯命令行构建：aapt2 compile/link → javac(--release 11) → d8 → zipalign → apksigner，输出 `build/RotaenoSlowPlay.apk`。要有 `-Clean` 开关，失败时打印完整命令和退出码。
5. `spec/BUILD_REPORT.md` —— 你实际跑通的命令、每步输出摘要、最终 `aapt2 dump badging` 和 `apksigner verify --print-certs` 的结果、以及任何需要主控注意的坑。

## 硬约束

- **不能联网**：不要 gradle sync、不要 npm、不要下载任何东西。只用 `D:\Android\Sdk` 里已有的东西和本机 JDK（`C:\Program Files\Microsoft\jdk-25.0.4.101-hotspot`）。
- 不用 AndroidX / support 库 / 任何第三方依赖。
- 目标：minSdk 24，targetSdk 36，compileSdk 37（`D:\Android\Sdk\platforms\android-37.0\android.jar`），build-tools 36.0.0。
- 只用 `android.*` 平台 API。
- 不要申请 INTERNET 权限；Manifest 里不要有多余权限。
- APK 必须能被 `apksigner verify` 通过，且 `aapt2 dump badging` 显示 package=`com.rotaeno.slowplay`。

## 关键实现点（照 SPEC.md 的契约来）

- WebView 加载 `file:///android_asset/www/index.html`
- `shouldInterceptRequest` 处理 `https://appassets.local/chart.txt` 和 `https://appassets.local/audio`，从 `getFilesDir()` 读
- `@JavascriptInterface pickFile(String kind)` + ACTION_OPEN_DOCUMENT，复制到 filesDir，回调 `window.onFilePicked(kind, size, name)`
- 全屏沉浸式，横竖屏都可
- `onBackPressed` 不要直接退出（交给网页自己处理）：简单做法是 `webView.evaluateJavascript("window.onAndroidBack&&window.onAndroidBack()", ...)`，网页返回 "false" 才 finish；如果实现麻烦，就保留默认行为并在报告里说明

## 现在要做的

1. 如果 `android/assets/www/index.html` 不存在，创建一个**最小占位页**（一个标题 + 一行文字即可，保证 APK 能装能开）。不要写业务逻辑。
2. 实现 Android 外壳和 `tools/build.ps1`。
3. **实际跑一遍构建**，把编译错误修到通过。
4. 用 aapt2 / apksigner 自检。
5. 写 `spec/BUILD_REPORT.md`。

遇到 SDK 里缺东西（比如某个 exe 不存在），先 `Get-ChildItem` 确认实际文件名（Windows 上 d8 可能是 `d8.bat`，apksigner 是 `apksigner.bat`），再调整脚本，不要猜。全部完成后，用一句话总结：APK 路径、大小、验证结果。
