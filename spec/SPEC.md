# Rotaeno 慢速练习器 (SlowPlay) — 项目规格

## 目标

一个**独立的 Android APK**，不修改、不注入、不联网。用户把自己的谱面文本和音频文件喂给它，它用任意倍速（默认 0.5x）播放并显示可触摸判定的谱面可视化，用来"慢速读谱练习"。

**不包含**：游戏资源打包、解密、自动化点击、任何对原游戏的修改或注入。程序只读用户通过系统文件选择器选中的文件。

## 目录约定（写入方分工，避免冲突）

```
rotaeno-slowplay/
  android/
    AndroidManifest.xml          <- CLI 负责
    src/com/rotaeno/slowplay/    <- CLI 负责 (Java)
    res/values/strings.xml       <- CLI 负责
    assets/www/index.html        <- 主控(DeepSeek)负责，CLI 不要改
  tools/build.ps1                <- CLI 负责
  spec/SPEC.md                   <- 本文档
  build/                         <- 输出 RotaenoSlowPlay.apk
```

## 工具链（全部本地已有，禁止联网下载）

- SDK: `D:\Android\Sdk`
  - build-tools: `36.0.0` (aapt2.exe, d8.bat, zipalign.exe, apksigner.bat)
  - platform: `platforms\android-37.0\android.jar`
  - adb: `platform-tools\adb.exe`（当前无设备连接）
- JDK: `C:\Program Files\Microsoft\jdk-25.0.4.101-hotspot`（javac 25, keytool）
  - 编译请用 `--release 11`，保证 d8 能接受 class 文件
- 构建方式：**不用 Gradle、不用 AndroidX、不联网**。aapt2 → javac → d8 → zipalign → apksigner 的纯命令行流水线。

## APK 参数

- applicationId: `com.rotaeno.slowplay`
- minSdk 24 / targetSdk 36 / compileSdk 37（android-37.0 的 android.jar）
- 单 Activity（无 AppCompat），主题用 `@android:style/Theme.Material.NoActionBar`
- 允许横屏和竖屏，全屏沉浸式
- 签名：`tools/debug.keystore`（keytool 生成，alias `androiddebugkey`，storepass/keypass 都是 `android`，DN: CN=Android Debug,O=Android,C=US），已存在则复用

## Java ⇄ JS 契约（必须严格实现）

1. **静态资源**：`assets/www/index.html`（以及可能的 `app.js`/`app.css`）由 WebView 从 `file:///android_asset/www/index.html` 加载。
   需要 `settings.setAllowFileAccess(true)`, `setAllowFileAccessFromFileURLs(true)`, `setAllowUniversalAccessFromFileURLs(true)`, `setDomStorageEnabled(true)`, `setMediaPlaybackRequiresUserGesture(false)`。

2. **用户文件服务**：实现 `WebViewClient.shouldInterceptRequest`，拦截虚拟源 `https://appassets.local/...`，从 `getFilesDir()` 读取并返回 `WebResourceResponse`：
   - `https://appassets.local/chart.txt` → `filesDir/chart.txt`，MIME `text/plain`, UTF-8
   - `https://appassets.local/audio`      → `filesDir/audio.dat`，MIME `audio/mpeg`（或按扩展名猜 ogg/m4a/wav）
   - 文件不存在时返回 404（`new WebResourceResponse("text/plain","utf-8",404,"Not Found",null,null)`）
   注意：`WebResourceResponse` 的 InputStream 必须能处理 `Range` 请求（音频 seek 需要），若实现复杂，至少保证完整 200 响应可用且音频能正常播放/seek（可用 `InputStream` 包装并支持 `setStatusCodeAndReasonPhrase`）。若 Range 不好做，退路是：Java 把音频复制到 `getExternalFilesDir(null)` 之外仍用拦截，但在 200 响应里带上 `Accept-Ranges: none`。

3. **文件选择**：`@JavascriptInterface public void pickFile(String kind)`，kind ∈ {`chart`,`audio`}。
   - 用 `ACTION_OPEN_DOCUMENT`（`Intent.CATEGORY_OPENABLE`, type `text/plain` 对 chart，`audio/*` 对 audio）
   - 选中后把内容复制到 `filesDir/chart.txt` 或 `filesDir/audio.dat`
   - 复制完成后在主线程 `webView.evaluateJavascript("window.onFilePicked('"+kind+"',"+size+",'"+escapedName+"')", null)`
   - 取消选择时回调 `window.onFilePicked(''+kind+'', -1, '')`
   - 用 `registerForActivityResult` 或 `onActivityResult`（任选，minSdk 24 都行），注意不要泄漏 callback

4. **JS 可调用的其它原生方法**（可选但有则更好）：
   - `@JavascriptInterface public String getAppVersion()` 返回 "1.0"
   - `@JavascriptInterface public void keepScreenOn(boolean on)`（练习时保持常亮）

## Web 端（主控负责，CLI 不用实现）

单文件 `assets/www/index.html`，纯原生 JS + Canvas 2D，不引用任何 CDN。功能：

- 解析 Rotaeno 谱面文本格式（见下）
- `<audio>` 元素播放 `https://appassets.local/audio`，`playbackRate` 可变（0.25–1.0），`preservesPitch` 可切换
- 圆形谱面渲染：note 按 `degree` 角度从外圈向中心运动，中心为判定区
- 点击判定，输出 EARLY/LATE 与偏移直方图
- A/B 循环、暂停、seek、音符类型过滤、自动演示

## Rotaeno 谱面文本格式（来自 RotaenoChartTool 的解析器，必须兼容）

```
# Version 2

# BPM
<time_ms>,<bpm>

# Speed
<time_ms>,<speed>,<smooth>

# Note
<type>,<time_ms>,<degree>,...
```

- 分节标记行必须精确为 `# BPM`、`# Tag`、`# Speed`、`# Note`；空行把"当前节"重置为无。
- 每行是逗号分隔的数字。**注意 type 有时可省略**（Tap 的 setVector 接受 2 或 3 个数：2 个=[time,degree]，3 个=[type,time,degree]；Slide 接受 8 或 9 个）。解析时按"若第一个数是合法 type 且数量匹配则视为带 type"来判断。
- type: 0=Tap, 1=Flick, 2=Slide, 4=Rotate, 5=Catch, 11=Trail, 其它=Custom/Bomb
- Tap/Flick/Catch: `type,time,degree`
- Slide: `type,time,degree,slideType,end_degree,snap,amount,prev_curv,next_curv`（slideType: 0=Tap,1=Flick,2=SmallSlide,3=BigSlide）
- Rotate/Trail: `type,time,degree,delta,prev_curv,next_curv`
- degree 单位是度；time 单位是毫秒。

## 判定窗（原速，来自 Rotaeno wiki；练习器按 `1/倍速` 缩放成墙钟时间）

- Tap: Perfect+ ±40ms, Perfect ±80ms, Good ±130ms
- Slide: Perfect+ ±80ms（按住）或 ±130ms（点击）, Good ±130ms
- Flick: 0 ~ +80ms Perfect+, +80 ~ +130ms Good
- Catch: 角度 ±11°/±16°/±25°，时间窗 -170ms ~ +80ms
- Rotate: ≥250°/s Perfect+，200–250 Perfect，100–200 Good

## 验收

- `aapt2 dump badging build/RotaenoSlowPlay.apk` 显示正确 package/versionCode/minSdk/targetSdk
- `apksigner verify --print-certs` 通过
- APK 内含 `assets/www/index.html`
- 无网络权限；Manifest 权限只保留必要的（如无则不需要任何权限）
