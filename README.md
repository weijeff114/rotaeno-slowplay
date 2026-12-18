# Rotaeno 慢速练习器（SlowPlay）

一个**独立**的 Rotaeno 读谱/练谱小工具：导入你自己的 Rotaeno 谱面文本和音频，用 0.25–1.0 倍速慢慢看谱、跟打、调整节奏，并查看自己的早/晚偏差。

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

1. 点右上角 **谱面** → 选一个 Rotaeno 谱面文本（`.txt`，`# Version 2 / # BPM / # Speed / # Note` 格式）
2. 点 **音频** → 选对应曲子的音频（`.mp3` / `.ogg` / `.m4a` / `.wav`）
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

程序只吃**文本格式**，谱面需要自己提供；官方谱面受版权保护，不内置、不提供下载。常见获取方式：

1. 用 [RotaenoChartTool](https://github.com/adashi521/RotaenoChartTool) 或 Rotaeno Chart Editor (RCE) 打开/导出谱面，另存为 `.txt`
2. 自己按格式手写（见下）
3. 使用你**自己** APK 里的谱面还原（见 [把你自己 APK 里的谱面还原成 txt](#把你自己-apk-里的谱面还原成-txt本地解密)，还原结果请勿分发）

格式（示例见 [sample_chart.txt](sample_chart.txt)）：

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
5,4600,90                        ← Catch:   type, 时间(ms), 角度(°)
```

- `type`：0 Tap / 1 Flick / 2 Slide / 4 Rotate / 5 Catch / 6 Bomb / 11 Trail / 21 Bomb(Free)；不带 type 的旧格式也兼容
- 谱面时间单位自动识别：若最后一个音符时间 < 1000，则按「秒」解释并换算为毫秒
- **Slide 当前解析为推断结果**：按 `amount` 展开为 `amount` 个节点，节点间隔 `(60000/bpm)/snap`，角度在 `deg`→`endDeg` 间沿最短弧插值；命中按节点逐次判定，整条 Slide 计分权重仍为 0.25
- **Rotate** 只作为旋转指令显示，不参与判定、连击和分数
- 判定窗为近似值（Tap 约 ±40/±50/±80/±130 ms 等），不是官方判定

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

## 项目结构

```
rotaeno-slowplay/
├─ android/
│  ├─ assets/www/index.html   网页版全部逻辑（DOM + Canvas 2D + 音频 + 陀螺仪视图），APK 与网页共用
│  ├─ assets/www/chart.js     谱面文本解析 + 判定窗
│  ├─ src/com/rotaeno/slowplay/
│  │  ├─ MainActivity.java    WebView、SAF 文件选择、JS 桥、SensorManager 旋转传感器
│  │  └─ LocalFiles.java      拦截 https://appassets.local/ 映射到私有文件（带 Range，音频可 seek）
│  └─ AndroidManifest.xml
├─ ios/RotaenoSlowPlay/       SwiftUI 壳：WKWebView + CoreMotion 姿态写入 JS
├─ tools/
│  ├─ serve_web.py            本地静态服务器
│  ├─ build.ps1               无 Gradle 的 APK 构建：aapt2 → javac → d8 → zipalign → apksigner
│  ├─ ui_probe.mjs            Edge headless + CDP 交互探针（截图/按钮/面板/过滤/resize）
│  ├─ js_check.py             index.html 内联脚本语法检查
│  ├─ chart_unpack.py         官方谱面解密还原（--selftest 自检）
│  └─ fix_*.py, redraw_notes*.py  历史一次性调整脚本（已应用，通常不用再跑）
├─ tests/parse.test.mjs       谱面解析断言测试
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
python tools\chart_unpack.py --selftest

# 交互探针（需要 Edge）
node tools\ui_probe.mjs

# 重新打包 APK（改 android\assets\www 后必须重打包）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
```

APK 构建依赖本机已有环境：`D:\Android\Sdk`（build-tools 36.0.0、platforms/android-37.0）、Microsoft JDK 25，全程离线。旧版备份/一次性脚本都在 `build/` 与 `tools/` 中。

## iOS 原生壳（需要 Mac）

见 [ios/README.md](ios/README.md)：Xcode 新建 SwiftUI App，加入 `ios/RotaenoSlowPlay/*.swift` 和 `android/assets/www`（文件夹引用）。壳里用 CoreMotion 每帧把 `attitude.roll / yaw` 写入 `window.__nativeRoll / __nativeYaw`，网页侧已识别。

## 已知限制与待核实

- 判定窗按 Rotaeno 公开数值**近似**，不要当作官方判定
- **Slide 解析为推断**：节点间隔 `(60000/bpm)/snap`、节点数 `amount` 是否与官方谱面一致待真实谱面核实
- **Rotate 环**：闭合进度目前按时间驱动（提前约 260ms 出现），是否应由设备旋转角度驱动待核实；时间取自录屏细帧
- 没有完整的「设备旋转 → 音符世界坐标」物理模型，只是画面反向补偿
- 陀螺仪坐标系因机型而异，转向反了用「旋转灵敏度」或先「校准为 0°」
- Rotate / Trail 不参与判定；Bomb 不参与计分
- 音频格式取决于系统 MediaPlayer，个别 m4a/opus 可能不识别
- 网页版局域网 http 下 iOS 无陀螺仪
- 音符大小系数（`base = min(w,h)*0.36*scale`）为试出来的值，与设计稿数字不同，可在真机对照调整

## 合规声明

只读你自己选中的文件、无网络权限、不碰游戏进程；本项目不包含任何 Rotaeno 官方资源（谱面、贴图、音频）。请不要把用练习器打出的成绩当作正常游玩成绩提交排行榜，还原出的官方谱面请勿分发。

## 相关链接

- [RotaenoChartTool](https://github.com/adashi521/RotaenoChartTool) — 谱面工具（文本格式来源）
- Rotaeno 中文维基 `User:ALFalpha/chartdata` — 谱面解密字段说明
