# 下次继续时的接力棒（2026-12-19 更新）

> 2026-12-19 官方曲库自动配套音频：新增 `tools/extract_song_audio.py`（UnityPy 读 APK `songs/<slug>/songfull-*.bundle` 等 AudioClip（Vorbis）→ ffmpeg 转 128k AAC `.m4a`，108 首全部成功，约 230 MB，存 `android/assets/www/audio/`，已 gitignore）；`build_chart_library.py` 在 manifest 写入每首歌 `audio` 字段（108/108）；`index.html` 曲库载入时自动 `setAudioSource('audio/<id>.m4a')`，播放走既有 `audio.playbackRate = S.rate`，因此 0.5x 下谱面时间与音频同步（实测 2s 墙钟推进 1008ms）。`library_probe.mjs` 增加自动音频/0.5x 断言（`window.__slowplayDebug` 调试钩子）；`js_check`/`parse.test`/`readers.test`/`library_probe` 全部通过。Android Pixel_API34（Android 14，swiftshader）上安装含音频 APK（247,394,691 B）后曲库载入谱面并播放正常，logcat 出现 `requestAudioFocus ... callingPack=com.rotaeno.slowplay`（确认音频随曲库自动载入并播放）。音频不进 git，含音频 APK 只留本地 `build/game_dl/RotaenoSlowPlay_library_audio.apk`。
> 2026-12-19 官方谱面曲库：从 Rotaeno 3.0.0 (4026) APK 的 `data.unity3d` 解出基础谱面 426 张（108 首：106 首 I–IV + far-away [SP] + IEOpella [2 Player]），另有约 1405 张曲包谱面密文因账号未购曲包拿不到 paidItemId 密钥。新增 `tools/build_chart_library.py` 把 `.research/charts/*.txt` 整理成 `android/assets/www/charts/<slug>__<难度>.txt` + `official_charts.json`（均已 gitignore，勿提交/分发）；index.html 头部新增「曲库」按钮与可搜索弹窗（按难度一键载入）；Android 端 `MainActivity.shouldInterceptRequest` 增加 `https://appassets.local/www/` 路由，`LocalFiles.serveAsset` 从 assets/www 读取静态文件；网页版需经 `serve_web.py`/APK 打开（file:// 不能 fetch）。新增 `tools/library_probe.mjs`（自带 http server + Edge CDP）验证 426 张曲库、`After Rain [IV]`（486 音符）与 `Far Away [SP]` 载入播放；`js_check`/`parse.test`/`readers.test`/`ui_probe` 全部通过。
> 2026-12-24 模拟器统一为 Android 14：删除 Pixel_8a（android-37.1 镜像也删了）和含 Rotaeno/TapTap 状态的旧 Pixel_API34（旧 AVD 启动本 APK 时 qemu 0xc0000005 崩溃，干净重建后正常，故是旧状态问题而非 android-34 镜像）。现只剩 `Pixel_API34`（Android 14 google_apis x86_64，ram 6144，`hw.gpu.mode=swiftshader_indirect`）。其上安装含曲库+音频 APK：「曲库」弹窗正常（108 首 / 426 张 / 已配套音频 108 首，`https://appassets.local/www/official_charts.json` 与 `/www/charts/`、`/www/audio/` 路由可用），载入 `After Rain [II]`（240 音符）并播放成功（logcat `requestAudioFocus`）。2400x1080 横屏 header 按钮坐标：曲库≈(1895,64)、谱面≈(2045,64)、音频≈(2175,64)、设置≈(2315,64)；播放按钮≈(110,785)。含曲库/音频 APK 只留本地 `build/game_dl/RotaenoSlowPlay_library_audio.apk`（不提交，避免分发官方谱面）。

> 2026-12-06 用户原话：「这个 ui 还是一言难尽，没有还原，今天先到这里，等期末搞完再来。」
> 2026-12-16 用户提供了一段 56 秒游戏录屏，按 `UI_REDESIGN_BRIEF.md` 做了一版全屏 UI 还原。
> 2026-12-16 用户指出 **黄键（Slide）和旋转键（Rotate）的走向/形态仍与真实游戏不符**，
> 逐帧分析结论、代码位置、改法建议见 **`HANDOFF_CLAUDE.md`**（接手人先读它再看本文件）。
> 2026-12-16 已按 HANDOFF 实现一版修正：Slide 展开为 `amount` 个节点（interval 推断 `(60000/bpm)/snap`、按 `snap` 等分弧段、沿弧顺时针/逆时针走向、屏幕轴对齐直立菱形、越近判定圈越大越亮）；Rotate 改为「击前 260ms 出现 → 两段粗弧从左右向上下闭合为整圈（带箭头）+ 24 个切向 chevron 内环 → 之后 600ms 淡出」，判定圈边缘 13 个同色切向 chevron（±0.45rad）；Rotate 不再进判定/统计；Slide 计分按节点拆分（每节点权重 0.25/n，整条仍 0.25）。旧备份 `build/index_before_slide_rotate_fix.html`。
> 2026-12-18 应用户要求接入第三方读取/提取器：移植 RCE 的谱面读取算法到 `android/assets/www/chart.js`（Rust `chart/` 源码在 `.research/rce/`）：纯 JS zlib（zlib+raw）→ 解 `.rces`（`RCE\0`/`RCEZ`）归档取 `chart.json` + `track.*` 音频；文本 `# Note` 与 RCE chart.json 统一 `finalizeChart`：Speed 时间映射、Trail/Rotate 引导线 `TrailCalculator`、Slide 贝塞尔节点 `t=i/amount` + banker's rounding 时间、Catch 第3数 0/1 侧别→引导线角度、`amount<2 || snap==0` 不展开；Bomb(6/21) 仅文本谱支持（RCE 无）。index.html 的 `expandSlide` 用 `n.nodes`，新增 `loadChartFromData` + blob URL 内嵌音频，`onFilePicked` 走 `__webChartData`/XHR arraybuffer，webLayer accept 加 `.json,.rces,.rce,.rcez`，MainActivity 谱面 picker 改 `*/*`。tests 新增 `tests/readers.test.mjs`。官方 V2 txt 的 `EncryptedV2ChartString` 解密器（chart_unpack.py）是另一条路，RCE 源码里没有这部分。

## 现状

- APK：`build/RotaenoSlowPlay.apk`（53,783 字节，debug 签名，已加 `android:screenOrientation="sensorLandscape"`；2026-12-18 已重打包并核对 zip 内 `assets/www/index.html`、`chart.js` 与磁盘一致）
- 网页版：`android/assets/www/index.html`（安卓 APK 与网页共用同一份；旧版备份在 `build/index_before_redesign.html`）
- 视觉参考：录屏抽帧在 `build/gameui/video/`（`f_001..056.jpg`、`sheet_1..4.jpg`、`motion_sheet.jpg`），
  UI 参考截图 `build/gameui/ref_screenshot_willing_sacrifice.jpg`，音效/音符图标参考 `build/noteskin/`
- 本轮 UI 还原（按 `UI_REDESIGN_BRIEF.md`）：
  - 全屏 canvas：判定圈半径 0.79·min(w,h)，白色主环 + 细外环，圈内模糊灰蓝曲绘底
  - 音符从圆心向外飞（`r = R*(0.03+0.97*p)`），随接近判定圈放大（0.16→1.0）；音符尺寸 `base = min(w,h)*0.36*scale`（scale=noteScale/11）
  - 顶部 HUD（画在 canvas 上）：7 位分数（前导零变暗）、FC/AP 菱形 + Clear Rate 条（70% 刻度）、曲名、Lv.、难度紫色底线
  - 中心菱形暂停键（组合中显示连击 `P.`/`F.` 前缀、≥10 才显示）
  - 命中点旋转判定文字（PERFECT+/PERFECT/GOOD，Miss 灰字）、命中粒子、同色扩散环
  - 旋转提示：中心红/蓝 chevron 环 + 屏幕边缘同色 chevron 阵列；Catch 区域刻度弧 + 两侧三角
  - 播放时 header/底部控制条自动收起，☰ 按钮展开；暂停自动显示；设置面板保留在「设置」sheet
  - 判定默认「时机+位置」（按画面坐标命中判定圈附近），可切换「只看时机」
  - 浏览器调试参数：`?demo=1`、`?auto=1`、`?rotate=1`（可组合）
- 已实现的练习功能不变：0.25–1× 变速（保音调）、判定统计/直方图、A/B 循环、陀螺仪三档、校准、
  设置持久化、本地导入谱面/音频、自动恢复、bomb 解析

## 本轮验证

- `python tools/js_check.py` OK；`node tests/parse.test.mjs` 通过
- `node tools/ui_probe.mjs`（CDP 探针，Edge headless）：验证 ☰ 开合、中心菱形暂停/继续、判定方式切换、自动演示开关、音符过滤、resize 适配
- 截图：`build/ui_redesign/`（`t13..t60.png`、`v2_*.png`、`phone_demo.png`、`phone_home.png`、`portrait_home.png`、`probe_play.png`、`probe_panel.png`、`s3_*.png` 黄键、`r4_*.png` 旋转环、`t6_*.png` 修正后切向 chevron）
- 2026-12-16 黄键/旋转键修正后：`python tools/js_check.py` OK；`node tests/parse.test.mjs` 通过；headless 帧图确认 Slide 沿弧展开、Rotate 环闭合动画与边缘 chevron 方向
- 2026-12-18 RCE 读取器接入后：`node tests/readers.test.mjs` 通过（贝塞尔/时间映射/黄键节点/引导线/Catch 侧别/RCE\0+RCEZ 归档/RCE JSON）；`node tests/parse.test.mjs` 通过；`python tools/js_check.py` OK；`node tools/ui_probe.mjs` OK；临时探针用 headless Edge 加载真实 `.rces`（含 chart.json + WAV）成功显示 `RCE Probe [IN Lv.11] · 7 音符 …· trail 3`，内嵌音频可播放，截图 `build/ui_redesign/probe_rce.png`
- 2026-12-19 真实官方谱面校验（从自己的 Rotaeno 3.0.0 `data.unity3d` 解出 427 个 txt，样本 `far-away [SP]` 516 音符）：全部解析成功；按 RCE 源码独立实现 Python 参照逐谱交叉验证 69,474 slides / 141,237 节点 / 52,023 catch，`max_deg_diff 5.7e-14`、无 missing；发现并修复 `chart.js` 对 slide `deg`/`endDeg` 做 `norm360` 导致 `endDeg=360` 方向反转的 bug（`tests/parse.test.mjs` 已加回归）；`tools/realchart_probe.mjs` 在 headless Edge 加载真实谱并播放正常（`build/ui_redesign/realchart_play.png`）。密钥获取：已登录游戏的模拟器/设备上 `purchasedItemData.Keys.main`（经 SHA256(TransmissionKeySalt+ObjectId) 包一层），解密脚本在本地产物 `build/game_dl/`（未入库，谱面数据在 `.research/charts/`）
- 2026-12-18 真机（Android 17 模拟器 Pixel_8a（已删除），adb 操作，`tools/make_device_test_files.mjs` 生成测试 `.rces`/`chart.json`/WAV）验证：APK 安装启动正常、sensorLandscape 全屏横屏；`谱面` picker（`*/*`）可选 `.rces`/`.json`/`.txt`；`.rces`（RCEZ 归档 + 8s WAV）经 WebView 二进制 XHR + 解压加载：`Device RCE Probe [IN Lv.11] · 7 音符 · 时长 0:03.5 …`，内嵌音频自动加载并可播放（logcat 有 `requestAudioFocus`），中心菱形暂停/继续、工具栏自动收起、HUD、0.5x 播放正常；`chart.json` 与官方格式 `.txt`（sample_chart.txt → 16 音符，tap4/flick4/slide4/catch4，BPM120）经 picker 加载正常；`音频` picker（`audio/*`）单独选 WAV 可替换音频。截图：`build/ui_redesign/device_launch.png`、`device_rce_loaded.png`、`device_rce_play.png`、`device_rce_paused.png`、`device_txt_loaded.png`。未验证：陀螺仪（模拟器无法转屏测试）、真机触摸命中时序。
- 备注（picker 调试教训）：`DocumentsUI` 的 `音频` picker 用 `audio/*`，非音频文件点不动；`谱面` picker 用 `*/*`。模拟器 2400x1080 横屏时 header 按钮随状态布局会移动，点「谱面」前先确认坐标（本轮误把 (2085,64) 点到「音频」导致排查半天）。

## 待确认 / 可继续打磨

1. 音符大小/比例是否再调（brief 里 `base = min(w,h)*0.055` 与现有 `drawNoteShape` 的系数对不上，现在是试出来的 `*0.36`；可在真实手机/官方截图对照）
2. 白色引导线（谱面 type 11）是否要画
3. Rotate 红蓝方向、Flick 朝向、Tap 环粗细是否与真机一致（本轮已把 Rotate 做成闭合进度环，红=CW/右、蓝=CCW/左）；待核实：环闭合由设备旋转角度还是时间驱动、Slide 节点间隔 `(60000/bpm)/snap` 与节点计数 `amount` 是否与官方谱面解析一致。2026-12-19 已用 427 个真实官方谱面与 RCE 参考实现交叉验证 Slide/Catch/Trail 解析一致；仍待对照游戏内表现：Trail 引导线是否要绘制、Catch/Trail 渲染观感
   - **真实官方谱面核对流程（待用户提供素材）**：用 AssetStudio 从自己的 Rotaeno APK 包导出 MonoBehaviour 文本（含 `EncryptedV2ChartString`）→ `python tools\chart_unpack.py --in <导出目录> --out charts [--dll Assembly-CSharp.dll]` 还原 txt → 在练习器里打开并与 RCE 编辑器逐项比对音符/角度/时间
4. 音符贴着中心/判定圈时与中心菱形暂停键的遮挡观感
5. 设置面板里还可加：key 数/判定区域高亮等
6. 真实手机安装后需确认：sensorLandscape、触摸命中、陀螺仪在本 UI 下的表现（模拟器已验证安装/横屏/选择器/加载/播放/暂停；陀螺仪与真机触控时序仍需真机）

## 怎么快速跑起来

```powershell
cd C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay

# 网页版预览（改 index.html 立刻看到）
python tools\serve_web.py --port 8000      # 或双击 start_server.bat
# 演示：http://127.0.0.1:8000/?demo=1&auto=1&rotate=1

# 交互探针（需要 Edge）
node tools\ui_probe.mjs

# 重新打包 APK（改 www 后必须重打包才进 APK）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1

# 回归检查
python tools\js_check.py
node tests\parse.test.mjs
python tools\chart_unpack.py --selftest
```

## 注意

- 谱面来源：用户自己的 APK（`data.unity3d` → AssetStudio → `chart_unpack.py`），**不要分发解出的谱面**。
- 旧版备份：`build/index_before_redesign.html`；UI 补丁脚本 `tools/redesign_ui.py`（一次性，已应用）。
- 后台服务不要再注册成计划任务（用户已要求关掉开机自启）。
