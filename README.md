# Rotaeno 慢速练习器（SlowPlay）

一个**独立**的 Rotaeno 读谱/练谱小工具：导入你自己的 Rotaeno 谱面（官方 `.txt` 文本、RCE 的 `chart.json` 或 `.rces` 归档）和音频，用 0.25–1.0 倍速慢慢看谱、跟打、调整节奏，并查看自己的早/晚偏差。

- 网页版（手机/电脑浏览器都能开）
- Android APK（WebView 壳，可装到自己手机）
- iOS 原生壳源码（需要自己用 Xcode 打包）

> 它**不是**外挂：不读取游戏内存、不注入、不修改任何游戏文件、不内置任何游戏资源、**APK 没有 INTERNET 权限**、只读取你通过系统文件选择器主动选中的文件。

![旋转提示](build/ui_redesign/t6_11400.png)

## 功能

### 练习功能

- **0.25–1.0× 变速**（默认 0.5×），降速保持音调（可关）
- **判定统计**：P+ / P / G / MISS、平均偏差、EARLY / LATE 直方图
- **A/B 循环**：设 A/B 两点循环练一段
- **判定方式**：「时机+位置」（默认，需在判定圈对应位置命中）或「只看时机」
- **音符过滤**：Tap / Flick / Slide / Catch / Rotate 可单独开关
- **官方谱面曲库**：把本地已还原的官方谱面整理成曲库后，点「曲库」按曲名/曲师搜索、按难度一键载入（见下文）
- **自动演示**：按谱面自动打一遍，先看清节奏型
- **节拍器**：按谱面 BPM 打 click
- **判定偏移**：-150 ~ +150 ms 调校
- **旋转视角**：拖动画面旋转（手动看角度）
- **陀螺仪输入**：关 / 桌面 / 手持三档，可校准 0°、调灵敏度 0.5–2.0×
- 谱面、音频、设置自动记住，下次打开恢复

### 界面还原（按录屏逐帧对照过一版）

- **全屏谱面**：判定圈半径 ≈ `0.79·min(w,h)`，圈内为模糊灰蓝底色；播放时顶部/底部工具栏自动收起
- **音符从圆心向外飞**：`r = R·(0.03 + 0.97p)`，靠近判定圈逐渐放大（0.16→1.0）、变亮
- **顶部 HUD**（canvas 绘制）：7 位分数（前导零变暗）、Full Combo / All Perfect 菱形 + Clear Rate 条（70% 刻度）、曲名、Lv.
- **中心菱形暂停键**：连击 ≥10 时显示连击（AP 前缀 `P.`、FC 前缀 `F.`）
- **判定文字**：PERFECT+ / PERFECT / GOOD 在命中点沿圆周旋转弹出，带发光；命中粒子 + 扩散环
- **旋转提示**：中心闭合进度环（24 个切向 chevron 内环 + 两段粗弧从左右向上下生长闭合、带方向箭头，击后淡出）+ 判定圈边缘 13 个同色切向 chevron 列；**红色 = 顺时针 / 在右，蓝色 = 逆时针 / 在左**
- **Catch 区域**：判定圈左右两侧的刻度弧 + 两侧三角
- **☰ 按钮**（右上角，播放中也有）：展开/收起头部和底部控制条；暂停时自动显示
- 设置面板保留在「设置」sheet 里

### 音符外观

| 类型 | 外观 |
| --- | --- |
| Tap | 白外环 + 青色粗环 + 深蓝底 + 上下白色卡口 + 中央竖直光梭 |
| Flick | 紫色圆 + 贯穿竖直长针 + 白色描边 |
| Slide | 金黄色菱形（白描边/金边/深棕底/星芒），沿弧线直立排列，越近判定圈越大 |
| Catch | 红/粉→橙渐变圆环 + 左侧小尾巴 + 中心四角星芒 |
| Rotate | 中心闭合进度环 + 判定圈边缘切向 chevron（红/蓝） |
| Trail | 仅解析，不显示、不判定 |
| Bomb | 红色星形，不参与计分 |

### 浏览器调试参数

`?demo=1` 载入内置示例并播放，`?auto=1` 自动演示，`?rotate=1` 显示旋转提示，可任意组合：

```
http://127.0.0.1:8000/?demo=1&auto=1&rotate=1
```

## 快速开始

### 网页版

```powershell
cd rotaeno-slowplay
python tools\serve_web.py --port 8000     # 或双击 start_server.bat
```

浏览器打开 `http://127.0.0.1:8000/`。局域网内手机/平板访问 `http://<电脑IP>:8000/` 也可以（iOS 的陀螺仪需要 https 或 localhost，局域网 http 下「旋转输入」不可用）。

### Android APK

```powershell
adb install -r build/RotaenoSlowPlay.apk
```

或把 `build/RotaenoSlowPlay.apk` 传到手机上直接安装（需允许「安装未知来源应用」）。

- 包名 `com.rotaeno.slowplay`，minSdk 24（Android 7.0+），targetSdk 36，横屏 `sensorLandscape`
- 本地 debug 证书签名，自己用足够

### 用法

1. 点右上角 **谱面** → 选一个谱面文件：官方文本 `.txt`（`# Version 2 / # BPM / # Speed / # Note`）、RCE 的 `chart.json`，或 RCE 的 `.rces` 归档（自动提取里面的 `chart.json` 和内嵌音频）
2. 点 **音频** → 选对应曲子的音频（`.mp3` / `.ogg` / `.m4a` / `.wav`）；如果刚选的是 `.rces` 且里面有 `track.*`，音频会自动一起载入，无需再选
3. 把速度拉到 0.50×（默认就是 0.5），点 **播放**
4. 音符飞到判定圈时在对应位置点/滑；旋转提示出现时往箭头方向转（开了陀螺仪就真转手机）
5. 看偏差：右上角 **设置** → EARLY / LATE 直方图，或调「判定偏移」

没有谱面时也可点空状态中间的 **「没有谱面？先试示例」**，载入 17 音符演示谱（含 Tap/Flick/Slide/Catch/Rotate）。

### 快捷键（外接键盘 / 桌面浏览器）

| 键 | 作用 |
| --- | --- |
| 空格 | 播放 / 暂停 |
| ← / → | 后退 / 前进 1 秒 |
| `[` / `]` | 设 A / B 点（A/B 循环） |

## 谱面来源与格式

谱面需要自己提供；官方谱面受版权保护，不内置、不提供下载。可用的输入：

1. 官方文本 `.txt`（`# Version 2` 格式）
2. [RotaenoChartTool](https://github.com/adashi521/RotaenoChartTool) 导出的 `.txt`
3. Rotaeno Chart Editor (RCE) 的 `chart.json` 或 `.rces` 归档（`RCE\0` 未压缩 / `RCEZ` zlib 压缩；内含 `chart.json` 与 `track.*` 音频）
4. 自己按格式手写（见下）
5. 使用你**自己** APK 里的谱面还原（见 [把你自己 APK 里的谱面还原成 txt](#把你自己-apk-里的谱面还原成-txt本地解密)，还原结果请勿分发）

文本格式（示例见 [sample_chart.txt](sample_chart.txt)）：

```
# Version 2

# BPM
0,150

# Speed
0,1,1

# Note
0,1200,0                         ← Tap:     type, 时间(ms), 角度(°)
1,1600,70                        ← Flick:   type, 时间(ms), 角度(°)
2,3200,60,2,120,4,5,50,50        ← Slide:   type, 时间, 角度, 类型(2 小/3 大), 结束角度, snap, amount, 前曲率, 后曲率
4,5800,90,180,0,0                ← Rotate:  type, 时间, 角度, delta, 前曲率, 后曲率
5,4600,90                        ← Catch:   type, 时间(ms), 第3数=0/1 时为左右侧标记，否则当角度(°)
```

- `type`：0 Tap / 1 Flick / 2 Slide / 4 Rotate / 5 Catch / 6 Bomb / 11 Trail / 21 Bomb(Free)；不带 type 的旧格式也兼容
- 谱面时间单位自动识别：若最后一个音符时间 < 1000，则按「秒」解释并换算为毫秒
- **Slide** 按 RCE 的算法展开：`amount` 个节点含头节点，节点 `i`（i=0..amount-1）时间 `round_bankers(time + (60/bpm/snap)*1000*i)`，角度用曲率贝塞尔 `get_y_from_x(start,end,prevCurv,nextCurv,i/amount)` 求；命中按节点逐次判定，整条 Slide 计分权重仍为 0.25
- **Catch**：官方格式第 3 数是侧别（0/1），角度由 Trail 引导线算出（`get_catch_degree`，右侧 +180°）；旧式直接把该数当角度
- **Trail（type 11）与 Rotate 的 delta/曲率**：用于计算引导线、Catch 角度（与 RCE `TrailCalculator` 同算法）
- **Rotate** 只作为旋转指令显示，不参与判定、连击和分数
- 判定窗为近似值（Tap 约 ±40/±50/±80/±130 ms 等），不是官方判定
- 解析逻辑移植自开源项目 [RotaenoChartEditor](https://github.com/RotaBotOrg/RotaenoChartEditor)（Rust 源码）；已用 426 张官方谱面（108 首歌）与 RCE 参考算法交叉核对：黄键节点 141,237 个、Catch 换算 52,023 个全部一致（最大角度误差 < 1e-13）

## 把你自己 APK 里的谱面还原成 txt（本地解密）

来源：Rotaeno 中文维基 `User:ALFalpha/chartdata`。谱面在 `assets/bin/Data/data.unity3d`，AssetStudio 导出 MonoBehaviour 后字段 `EncryptedV2ChartString` 是 AES 加密的 base64。

```powershell
# 1) AssetStudio 打开你自己设备的 data.unity3d，导出 MonoBehaviour（txt 即可）
# 2) 还原
python tools/chart_unpack.py --in <导出目录> --out charts --dll Assembly-CSharp.dll
#    也可以直接给 key：--key 0123...（32/48/64 位 hex）
# 3) charts/*.txt 直接丢进练习器
python tools/chart_unpack.py --selftest      # 自检
```

脚本只读本机文件，不联网、不改游戏、不上传任何东西。**还原出来的官方谱面请只自己练，不要分发。**

### 本地曲库（一条命令整理全部已还原谱面 + 自动配套音频）

```powershell
# 1) 从官方 APK 抽出基础曲库 108 首歌的完整版音频，转成 128k AAC .m4a（约 230 MB，需 UnityPy + ffmpeg）
python tools\extract_song_audio.py
# 2) 把 .research/charts/*.txt 整理成网页可用的曲库（426 张 / 108 首，并写入每首歌的 audio 字段）
python tools\build_chart_library.py
```

- 产物：`android/assets/www/charts/<slug>__<难度>.txt`、`android/assets/www/audio/<id>.m4a` 和 `android/assets/www/official_charts.json`
- 这些产物已加进 `.gitignore`，**不要提交、不要公开分发**
- 曲名 / 曲师 / 难度等级来自 `song_data.db`（默认找 `D:\RotaBot-main\...\rotaeno\database\song_data.db`，可用 `--songdb` 指定；匹配不到时用 slug 兜底）
- 网页版 / APK 里点右上角「曲库」→ 搜索 → 点难度按钮载入；**载入时会自动配套对应歌曲音频**，速度滑条（0.25–1.0x）通过 `audio.playbackRate` 同时放慢音频与谱面
- 音频提取脚本读取 APK 里 `songs/<slug>/songfull-*.bundle`（以及 `song/<slug>/song-full_*.bundle`）里的 Unity AudioClip（Vorbis），经 ffmpeg 转 AAC；不支持/缺失的曲目会写 `audio: null`，可照常只用谱面
- 网页版需通过 `tools/serve_web.py` 或 APK 打开（纯 `file://` 下 fetch 被浏览器拦截）；APK 内通过 `https://appassets.local/www/` 读取静态资源
- 打包 APK 会把本地曲库（谱面 + 音频）一起打进去，**生成的 APK 也含版权内容，不要公开发布**
- 官方 APK 的 `data.unity3d` 里还有约 1405 张曲包谱面密文，密钥随账号已购曲包下发（仅 `main` 可解 426 张），本脚本不会绕过该机制

## 项目结构

```
rotaeno-slowplay/
├─ android/
│  ├─ assets/www/index.html   网页版全部逻辑（DOM + Canvas 2D + 音频 + 陀螺仪视图 + 本地曲库弹窗），APK 与网页共用
│  ├─ assets/www/chart.js     谱面解析：官方 txt / RCE chart.json / .rces 归档提取 + 引导线/黄键节点/Catch 换算 + 判定窗 + 纯 JS zlib 解压
│  ├─ assets/www/official_charts.json  本地曲库清单（生成物，已 gitignore）
│  ├─ assets/www/charts/      本地曲库谱面 txt（生成物，已 gitignore）
│  ├─ assets/www/audio/       本地曲库歌曲音频 .m4a（生成物，已 gitignore）
│  ├─ src/com/rotaeno/slowplay/
│  │  ├─ MainActivity.java    WebView、SAF 文件选择、JS 桥、SensorManager 旋转传感器、/www/ 静态资源路由
│  │  └─ LocalFiles.java      拦截 https://appassets.local/ 映射到私有文件（带 Range，音频可 seek）与 assets/www 静态文件
│  └─ AndroidManifest.xml
├─ ios/RotaenoSlowPlay/       SwiftUI 壳：WKWebView + CoreMotion 姿态写入 JS
├─ tools/
│  ├─ serve_web.py            本地静态服务器
│  ├─ build.ps1               无 Gradle 的 APK 构建：aapt2 → javac → d8 → zipalign → apksigner
│  ├─ ui_probe.mjs            Edge headless + CDP 交互探针（截图/按钮/面板/过滤/resize）
│  ├─ js_check.py             index.html 内联脚本语法检查
│  ├─ chart_unpack.py         官方谱面解密还原（--selftest 自检）
│  ├─ build_chart_library.py  把已还原的 txt 整理成网页曲库（charts/ + official_charts.json + audio 字段）
│  ├─ extract_song_audio.py   从官方 APK 的 AudioClip bundle 提取完整版歌曲音频并转 AAC .m4a
│  ├─ library_probe.mjs       Edge headless + CDP 曲库探针（弹窗/搜索/载入/自动音频/0.5x 同步）
│  ├─ realchart_probe.mjs     用 __webChartText 注入加载单张真实官方谱面的探针
│  └─ fix_*.py, redraw_notes*.py  历史一次性调整脚本（已应用，通常不用再跑）
├─ tests/parse.test.mjs       谱面解析断言测试
├─ tests/readers.test.mjs     RCE 读取器测试（贝塞尔/黄键节点/时间映射/引导线/Catch 侧别/归档解压）
├─ sample_chart.txt           演示用谱面
├─ build/
│  ├─ RotaenoSlowPlay.apk     已构建 APK
│  ├─ index_before_redesign.html / index_before_slide_rotate_fix.html  历史备份
│  ├─ ui_redesign/            各轮 UI 截图/对比图
│  └─ gameui/video/           录屏抽帧参考（f_*.jpg、fine/ 细帧）
├─ HANDOFF_CLAUDE.md          给接手的 AI/开发者的详细交接（黄键/旋转键逐帧分析、代码位置、改法）
├─ NEXT.md                    进度、待确认项、下一步
├─ UI_REDESIGN_BRIEF.md       UI 还原需求说明
└─ README.md
```

## 开发与验证

```powershell
cd rotaeno-slowplay

# 网页版预览（改 index.html 立刻看到）
python tools\serve_web.py --port 8000

# 回归检查
python tools\js_check.py
node tests\parse.test.mjs
node tests\readers.test.mjs
python tools\chart_unpack.py --selftest

# 交互探针（需要 Edge）
node tools\ui_probe.mjs
# 曲库探针（先运行 extract_song_audio.py 和 build_chart_library.py；自带 http 服务，验证弹窗、搜索、载入、自动音频、0.5x 同步）
node tools\library_probe.mjs

# 重新打包 APK（改 android\assets\www 后必须重打包）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
```

APK 构建依赖本机已有环境：`D:\Android\Sdk`（build-tools 36.0.0、platforms/android-37.0）、Microsoft JDK 25，全程离线。旧版备份/一次性脚本都在 `build/` 与 `tools/` 中。

## iOS 原生壳（需要 Mac）

见 [ios/README.md](ios/README.md)：Xcode 新建 SwiftUI App，加入 `ios/RotaenoSlowPlay/*.swift` 和 `android/assets/www`（文件夹引用）。壳里用 CoreMotion 每帧把 `attitude.roll / yaw` 写入 `window.__nativeRoll / __nativeYaw`，网页侧已识别。

## 已知限制与待核实

- 判定窗按 Rotaeno 公开数值**近似**，不要当作官方判定
- **Slide / Catch / Trail 解析**已按 RCE 开源实现移植（贝塞尔曲率、`t=i/amount`、`snap` 间隔、`get_catch_degree`），但还没有用真实官方谱面逐条核对
- **Rotate 环**：闭合进度目前按时间驱动（提前约 260ms 出现），是否应由设备旋转角度驱动待核实；时间取自录屏细帧
- 没有完整的「设备旋转 → 音符世界坐标」物理模型，只是画面反向补偿
- 陀螺仪坐标系因机型而异，转向反了用「旋转灵敏度」或先「校准为 0°」
- Rotate / Trail 不参与判定；Bomb 不参与计分
- 音频格式取决于系统 MediaPlayer，个别 m4a/opus 可能不识别
- 网页版局域网 http 下 iOS 无陀螺仪
- 音符大小系数（`base = min(w,h)*0.36*scale`）为试出来的值，与设计稿数字不同，可在真机对照调整

## 合规声明

只读你自己选中的文件、无网络权限、不碰游戏进程；仓库不包含任何 Rotaeno 官方资源（谱面、贴图、音频）。本地生成的 `charts/`、`audio/` 与 `official_charts.json` 已加入 `.gitignore`，还原出的官方谱面、音频及包含它们的本地 APK 请勿分发。请不要把用练习器打出的成绩当作正常游玩成绩提交排行榜。

## 相关链接

- [RotaenoChartTool](https://github.com/adashi521/RotaenoChartTool) — 谱面工具（文本格式来源）
- [RotaenoChartEditor (RCE)](https://github.com/RotaBotOrg/RotaenoChartEditor) — 谱面编辑器，本项目的 RCE 读取/提取算法来源
- Rotaeno 中文维基 `User:ALFalpha/chartdata` — 谱面格式/解密字段说明
