# Rotaeno 慢速练习器 · 打歌界面还原任务书（给 Claude）

> 这是一份可以直接照着执行的开发任务书。目标：把 `android/assets/www/index.html` 里的「练习工具界面」改成和 Rotaeno 真实打歌界面一样的全屏画布 UI（参考视频与截图已放进 `build/`），同时保留原有全部练习功能。
>
> 项目根目录：`C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay`
> （同一个目录也以 `C:\Users\weizh\Documents\deepseek-harness\workspaces\games-creative\rotaeno-slowplay` 出现，直接用前一个即可。）

---

## 0. 先读什么

1. `android/assets/www/index.html`（约 1380 行，包含全部 CSS / HTML / JS）
2. `android/assets/www/chart.js`（谱面解析 + 判定窗口，不要重写，只读）
3. `README.md`、`NEXT.md`（项目历史与约定）
4. 参考图（按重要性）：
   - `build/gameui/video/rot_19_z.png` —— 最干净的界面参考：判定圈、TAP 判定瞬间、中心菱形+连击、判定文字位置与朝向
   - `build/gameui/video/edge_50_z.png` —— HUD 布局参考（分数 / Clear Rate 条 / FC-AP 菱形）
   - `build/gameui/video/rot_46_z.png` —— 旋转提示（中心红色 chevron 环 + 右缘红色 chevron 堆叠）
   - `build/gameui/video/jc_0.png` —— 中心旋转提示环的特写
   - `build/gameui/video/g_05.jpg` —— 完整一帧，看整体比例
   - `build/gameui/video/rot_34_z.png` —— CATCH 命中 + 判定文字贴在命中点附近并沿径向旋转
   - `build/gameui/ref_screenshot_willing_sacrifice.jpg` —— 横屏打歌截图（另一次测量来源）
   - `build/gameui/hud.png`、`leftedge.png`、`center.png`、`corner_br.png` —— 截图局部放大
   - `build/gameui/video/ref_xenoregalia_56s.mp4` —— 原始 56 秒视频（1280×592，30fps）。抽帧命令见第 6 节
   - `build/gameui/video/sheet_1.jpg … sheet_4.jpg`、`motion_sheet.jpg` —— 每秒抽帧总览、5fps 运动抽帧（判断音符飞行方向用）
   - `build/noteskin/ref_4_icons.png` —— 四种音符图标（TAP/FLICK/SLIDE/CATCH），音符造型已经按它画好，不要推翻，只允许微调
5. 用户明确说过：**白线（Trail，谱面类型 11）先不做**。它是谱面辅助/表演特效，不影响判定，不画它、不判它、不纳入任何统计。

用户的验收标准一句话：**"界面要像游戏里那样"**，之前被吐槽过"UI 一言难尽、没有还原"。所以优先把第 3 节的画面元素做对，练习功能不丢即可。

---

## 1. 当前代码现状（关键事实）

### 1.1 文件与构建

| 文件 | 作用 |
| --- | --- |
| `android/assets/www/index.html` | 全部前端（约 1380 行）。**主要改动文件** |
| `android/assets/www/chart.js` | 谱面解析、`NOTE` 枚举、`judgeTiming`、`WINDOW`。基本不用改 |
| `android/MainActivity.java` + `AndroidManifest.xml` | WebView 壳，加载 `assets/www/index.html`；无 INTERNET 权限 |
| `tools/build.ps1` | 一键构建 APK，输出 `build/RotaenoSlowPlay.apk`（aapt2 + javac + d8 + zipalign + apksigner） |
| `tools/js_check.py` | 抽出 `<script>` 做 `node --check` |
| `tests/parse.test.mjs` | 解析器单测（必须一直通过） |
| `tools/serve_web.py` | 本地 HTTP 预览（默认 8000 端口） |
| `tools/redraw_notes_v2.py`、`tools/fix_rotate.py`、`tools/fix_colors.py` 等 | 历史一次性补丁脚本，已全部应用到 index.html，无需再跑 |

**构建 / 检查（PowerShell）：**
```powershell
Set-Location 'C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay'
node tests/parse.test.mjs                                # 解析器单测
python tools/js_check.py                                 # 输出 "syntax: OK"
powershell -NoProfile -ExecutionPolicy Bypass -File tools/build.ps1
# 输出 Built ...\build\RotaenoSlowPlay.apk
```
若需真机/模拟器：`adb = "D:\Android\Sdk\platform-tools\adb.exe"`，`adb install -r build\RotaenoSlowPlay.apk`，包名 `com.rotaeno.slowplay`，入口 `.MainActivity`；之前用 Pixel_8a AVD `rotaeno11` 测过。

### 1.2 index.html 结构

- 顶部 `<style>` → `<body>`：
  - `header`：标题 + 「谱面 / 音频 / 设置」按钮
  - `main`：`canvas#field`、`#hud`（scoreLine>combo/acc、`#judge`）、`#banner`（空状态提示 + 「先试示例」按钮）、`.sheet#sheet`（练习设置抽屉）
  - `#controls`：底部练习面板（chartInfo、播放/时间/进度、速度/A-B/重置、5 个滤镜 chip、`#stat` 统计行）
- 底部 `<script src="chart.js">` + 一段 IIFE 内联脚本，关键符号（行号会随改动漂移，用 grep 找）：
  - `el`（候选约 208 行）、`S`（状态对象，约 246 行）、`geom`（约 259 行，`{w,h,cx,cy,R,rHit}`）
  - `angleOf(n) = (n.deg - 90) * Math.PI / 180`（274 行）
  - 播放控制：`chartTime()`（311）、`duration()`（317）、`play()`（324）、`pause()`（341）、`togglePlay()`（349）、`seek()`（351）
  - `setChart()`（373）、`buildInfo()`（390）、`loadChartFromText()`（409）、`recount()`（416）、`resetStats()`（434）、`layoutStats()`（436）
  - 判定：`feedback()`（458）、`judgeNote()`（472）、`hitAt()`（494）、`autoJudge()`（521）
  - 绘制：`resize()`（559）、`noteRadius()`（574）、`draw()`（580）、`drawDial()`（636）、`drawHitRing()`（665）、`drawNotes()`（696）、`diamondPath()`（720）、`starPath()`（729）、`drawSlideGlyph()`（742）、`drawCatchGlyph()`（776）、`drawNoteShape()`（820）、`drawDeviceHint()`（972）
  - 设置/旋转：`drawHist()`（991）、`rotationSupport()`（1023）、`pollRotation()`（1030）、`frame()`（1045）、`tick()`（1061）、`click()`（1068）
  - 事件与启动：`updateTimeUI()`（1080）、`window.__demoChart`（1242）、`persist()`/`loadSettings()`（1250/1259）、`syncUI()`（1275）、`boot()`（1293）
- 当前几何：`resize()` 里 `geom.cx=w/2; geom.cy=h/2; m=min(w,h); geom.R=m*0.47; geom.rHit=R*0.36`；`noteRadius(p)=rHit+(R*1.02-rHit)*p`，**从外向内飞**；判定点是小判定环 rHit。→ 这两点都要改（见第 4 节）。
- 当前没有 `window.addEventListener('resize', resize)`；横竖屏切换、窗口变化时要补上（或每次 `frame()` 里检测尺寸变化）。
- 当前可玩状态：`?demo` 会加载 `__demoChart()` 并自动 `play()`；`S.kind='timing'`（只看时机）；`S.filters` 默认只开 tap/flick/slide/catch，rotate 关；`localStorage` key 为 `rotaeno.practice.settings.v2`。

### 1.3 chart.js 要点

- `NOTE = {TAP:0, FLICK:1, SLIDE:2, ROTATE:4, CATCH:5, BOMB:6, TRAIL:11, BOMB_FREE:21}`
- `judgeTiming(type, deltaMs)` 返回 `'perfect+' | 'perfect' | 'good' | 'miss'`；`WINDOW` 值：Tap ±40/±80/±130；Flick ±80/±130（delta<0 miss）；Slide ±80/±130；Catch ±25/±68/±125（degrees 化 ms 的近似，保持原样即可）。
- Trail 行 6 字段 `[11,time,deg,delta,prevCurv,nextCurv]`，解析出来但先不用。

---

## 2. 用户要求（原话）

- 「这个ui还是一言难尽，没有还原」（上一轮）→ 要的是**像游戏**，不是练习工具的卡片风。
- 「进去打歌时的界面差不多这样」（配横屏打歌截图）→ 以截图/视频为准。
- 「白线先不用管，这只相当于一种，铺面给的辅助以及表演特效？」
- 上一轮做过一次"按四个图标改音符造型"（TAP/FLICK/SLIDE/CATCH 已按 `build/noteskin/ref_4_icons.png` 画好），**不要推翻造型**。

---

## 3. 从视频和截图得出的游戏画面规格（实现依据）

> 视频中游戏画面是 16:9（约 762×440 居中，两边黑边）。比例一律以**短边 H**（横屏时即屏幕高度）为基准，实现时用 `geom.R`、`min(w,h)` 推导。数值是量出来的近似值，允许 ±15% 目测微调；调完用第 6 节的截图对比方法自查。

### 3.1 整体布局

- 背景纯黑 `#000`。圆内是**暗灰蓝的模糊曲绘**（径向渐变即可：中心偏亮 `#4c5a68`→外圈 `#1b2530`，低饱和）；圆外纯黑。
- **判定圈**：圆心在屏幕中心；半径 **R ≈ 0.79H**（0.78–0.81 都可）。所以它在横屏的长轴上左右可见、上下超出屏幕；只画屏幕内的部分即可（canvas 自然裁切，不需要特殊处理）。
  - 主白线：细亮白，线宽 ≈ `max(2, 0.006·min(w,h))`；外侧再一条更细、更淡的同心白线（间距 ≈ 0.018R）。
  - 白色判定圈在整首歌里**位置固定**，不随旋转动。
- 判定圈的左右两侧（长轴方向，屏幕 0° 与 180°）各有一个 **CATCH 捕捉区**：判定圈上的一段弧（约 ±11°～±12°），两端各一道白色短刻度线（垂直于圈向内/外各伸一点点），弧外侧偏一点有个白色小三角指向圈。Catch 接近时该侧高亮（灰→亮白/青色）。参考 `build/gameui/leftedge.png`、`edge_50_z.png`。
- **音符从中心出发、沿半径向外飞**，在判定圈上命中。见 `motion_sheet.jpg`（4.8–6.4s，两个 TAP 从中心飞到左右圈上）。当前代码是反的，必须改成由内向外。飞行**线性**，命中时刻半径 = R。建议：生成半径 `≈0.03R`（几乎在中心，被暂停菱形覆盖住），`r(p) = R * (0.03 + 0.97*p)`，p=1 在判定时刻。
- **只对屏幕内可见的判定点做判定/显示命中**（离线音符打不到 → 需要拖屏或陀螺仪把谱面转过来；这就是游戏玩法）。命中位置判定：屏幕坐标里 `|pos - 音符点| <= 手指/点击半径容差`。（若担心练习时太难打，也可以保留宽松模式，但默认按游戏来。）
- 白线（Trail）不画。

### 3.2 顶部 HUD（参考 `hud.png` 与 `edge_50_z.png`）

- **分数**：顶部居中，7 位数字、等宽字体，字高 ≈ 0.03H、字距 ≈ 0.045H，**前导零暗灰、有效位亮白**（如 `0030145`）；左右各有一条短横线（`-` 样式）离数字约 0.02H。
- **Clear Rate 条**：居中，宽 ≈ 0.60H（视频量得 269px/440≈0.61H，另一直屏截图量得 763px/1320≈0.58H，两者一致）、高 ≈ 0.006H，y ≈ 0.08H（数字下方）；底轨半透明灰白；**填充为青蓝色**（≈ `#4fd3f5`），长度 = 当前 Clear Rate%；在 70% 位置有一根白色短竖刻度；两端各一根白色竖端帽（比条高高约 2.5 倍）。
  - 量测备注：视频帧 1280×592 中游戏画面实际是居中的 16:9 区域（约 x 255..1017、y 76..516，高 440px），圆半径测得 348px（0.79H）、圆心 (638,296)；另一张横屏截图 2868×1320 圆半径 1041.5px（0.79H）、条 x 1052..1815（0.58H）、70% 刻度 x≈1585。
  - Clear Rate 计算（来自 wiki，`A` = 有效音符数，`A = O + 0.25*S`，O 非 slide、S slide 数；不含 bomb/trail）：
    - 非 Slide 的 P+ / P：`+200/A`；非 Slide 的 Good：0；非 Slide 的 Miss：`-3/A`
    - Slide 命中（P+，Slide 无 P/Good）：`+50/A`；Slide Miss：`-0.75/A`
    - 下限 0，上限 100；**≥70% 是通关线**（可让填充在 ≥70% 时更亮/加发光）。
- **左侧**：文字 `Full Combo` + 青蓝色菱形（◆）；**右侧**：黄色菱形（◆）+ 文字 `All Perfect`。文字 ≈ 0.02H，菱形 ≈ 0.02H 大，贴在条的左右端外侧。FC 或 AP 断掉时对应菱形变**空心描边**（只留轮廓）。颜色：FC 蓝 `#35c6f4`，AP 黄 `#f5cf1b`。
- **中心暂停键**：深色菱形（半透明黑 + 白色细描边），里面是暂停/播放图标（暂停=两根竖条；暂停时显示三角）；菱形下方有个很小的 `TARGET` 灰字；内部有淡弧线装饰。点击该菱形切换播放/暂停（半径判定即可，约 0.055·min(w,h)）。
- **连击数**：combo ≥ 10 时显示在中心菱形上方（覆盖菱形/略偏上），大号白字（≈ 0.06–0.08H）；FC 时前缀 `F.`、AP 时前缀 `P.`（AP 判定全 P+）；断掉后无前缀；断连后不显示（<10 不显示）。参考 `rot_19_z.png`（combo 1000、P. 前缀）。
- **曲名**：底部居中、淡灰小字（≈ 0.02H），y ≈ 0.90H 处。
- **难度**：右下角 `Lv. 14+` 样式（大号浅灰字 ≈ 0.05H），**下面一条紫色横线**（`#d61cff`，高约 0.012H，宽约 0.32H，贴右下边缘）。节目里没给等级，可显示 `Lv. --` 或从谱面名里找；不要瞎编。
- 底部中间（曲名上方/下方）视频里还有一条细灰横线（可能是进度条），可选，不做也行。

### 3.3 判定反馈

- **判定文字**位置在**命中点附近的圈内**（半径 ≈ 0.5R 处、沿该音符的角度），**文字旋转到与该处半径垂直**（即沿切线方向读，右侧命中时是竖排自下而上，参考 `rot_19_z.png` 右侧的 `PERFECT+`、`rot_34_z.png` 左侧的 `PERFECT`），并随时间微微淡出/上移。
  - 颜色：`PERFECT+` / `PERFECT` 金黄（≈ `#ffd21f`）；`GOOD` 灰白；`MISS` 暗红/灰（自己定，别太亮）。
  - **Slide 命中不显示判定文字**（wiki 规定，直接跳过）。
- **命中特效**（尽量做，但别喧宾夺主）：
  - 圈上命中点：白色/音符同色的扩散圆环 + 短暂发光（TAP 青色、FLICK 紫、SLIDE 黄、CATCH 红橙+紫）。当前已有 `spawnParticles`/`spawnRing`，改成在圈上并在 2D 屏幕空间（不随 viewAngle 旋转）或世界空间都行。
  - 可选：径向细光束（每次命中一条，快速淡出；参考视频里的彩色 vs 白色扇形光束）；MISS 只有灰色小特效、不发光。

### 3.4 旋转提示（仅在 Rotate 音符接近时出现）

- **中心**：围绕中心菱形有一圈 chevron 箭头（半径约 3 倍菱形大小），颜色：红/粉 `#ff3d7f` = 顺时针 CW，蓝 `#3fa9ff` = 逆时针 CCW；再在菱形左右各画一段同色弧线。参考 `rot_46_z.png`、`jc_0.png`。
- **屏幕左右边缘（判定圈外侧）**：CW 时在**右侧**沿圈弧堆叠一列红色 chevron（指向/朝向要符合顺时针）；CCW 时在**左侧**一列蓝色 chevron。wiki 描述是「左蓝右红」。参考 `rot_46_z.png` 右上角。
- 触发窗口：下一个 Rotate 音符在 `fallMs` 时间内将到时显示，命中/离开后隐藏。没有 Rotate 时不显示。
- 说明：本练习器里 Rotate 的判定仍走现有逻辑（`S.filters.rotate` 默认关、不参与统计），**不要把 Rotate 判定逻辑改复杂**，只做视觉提示；若 Rotate 音符到时间没打，现有 autoJudge 会按规则 miss/忽略，保持现状即可。

### 3.5 音符造型（已实现，保留）

- 见 `build/noteskin/ref_4_icons.png` 与 `my_tap/flick/slide/catch.png`。当前 `drawNoteShape()` 已实现 TAP 双层圆环+竖直光梭、FLICK 紫圆+贯穿长针、SLIDE 胶囊/菱形链（略小）、CATCH 渐变环+尾巴+星芒、ROTATE 圆弧箭头。
- 视频里 SLIDE 是**一串黄色菱形**沿弧排列（`edge_46_z.png` 左右两侧的黄色菱形链）——已是此造型，保留。视频里 Flick 命中时出现的绿色三角箭头属于特效，可选。
- 音符尺寸基准：现在 `base = geom.rHit * scale`，rHit 要随新布局改为 `geom.R` 的相关量（见下），`base` 大概用 `min(w,h) * 0.055` 左右（即 0.055H），保证判定圈上 TAP 图标直径视觉上约 0.11H（对照 `rot_19_z.png` 的 TAP 大小，TAP 图标大、接近圈内径）。SLIDE 链每颗略小（约 0.7 倍），CATCH 略大（约 1.1 倍）。

---

## 4. 需要改的代码点（建议方案）

按顺序做，每一步都能截图验证：

### Step 1：画布全屏 + 练习面板自动隐藏

- 目前是 `header`/`main`/`#controls` 的 flex 布局。改成：
  - `canvas#field` 固定 `position: fixed; inset: 0; width: 100vw; height: 100vh/100dvh`（随容器）。
  - 顶部 header 与底部 #controls 变成 **overlay**（`position: fixed; z-index` 高层），默认显示；加 `body.classList.add('gplay')` 后播放时用 CSS transition 滑出屏幕（`transform: translateY(-110%)` / `translateY(110%)`）；暂停或点右上角小按钮（新加 `#btnPanel`，☰，仅在 gplay 时显示，固定右上 8px）切换显示。设置抽屉 `.sheet` 仍在 main 内（因为全屏，保证 `position: absolute; bottom:0; left:0; right:0; max-height:88vh; z-index:40`），打开时置顶，且打开时强制显示面板。
  - 状态切换点：`play()` 里 `document.body.classList.add('gplay')`（同时移除 `showpanel`）；`pause()` 里如果是从空状态/结束后暂停，可继续保留 gplay；为简单起见：**只有 `S.chart` 已加载时才进入 gplay**，`play()` 加、`pause()` 也保持 gplay 但把面板显示出来（即 `pause()` 加 `showpanel`）。点 ☰ 切 `showpanel`。
  - `setChart()` 成功后也 `add('gplay')` 并 `remove('showpanel')`（还没播放时，播放按钮仍可用：如果面板隐藏，此时暂停中面板应显示 → 让 `setChart` 后默认面板可见，即不加 showpanel，直到真正 play 时隐藏。这样加载后用户还能看到面板；等等，简单点：`play()` 时隐藏、`pause()` 时显示、`setChart` 时显示。gplay 表示"处于打歌模式"：在 gplay 下才显示 ☰ 按钮和画布 HUD；`setChart` 后处于 gplay + 面板显示；`play()` 时面板隐藏；`pause()` 时面板显示。面板显示/隐藏用 class `showpanel` 控制。）
- `resize()`：改为读取 canvas 的 `getBoundingClientRect()`（或 innerWidth/innerHeight），补 `window.addEventListener('resize', resize)`。`geom` 重算：
  ```
  geom.cx = w/2; geom.cy = h/2; m = Math.min(w,h);
  geom.R = m * 0.79;       // 判定圈半径
  geom.rHit = geom.R;      // 兼容旧引用（或全局替换掉 rHit 的旧用途）
  ```
- 注意：旧的 `rHit = 0.36R` 用于判定环、音符基准、粒子；全局搜 `rHit` 逐一替换。建议保留 `geom.rHit = geom.R` 并在需要"原来小判定环"的地方删除/改写。

### Step 2：音符由内向外 + 屏幕空间判定

- `noteRadius(p)`：`return geom.R * (0.03 + 0.97 * p)`；`p` clamp 到 [0,1]。
- `drawNotes(t)`：显示条件改为 `0 <= p <= 1`（可加 `dt >= -150` 之类余量），不再用旧的 "p<0.02 不画" 逻辑；`p < 0`（还没出现）不画。
- 命中判定 `hitAt(px,py)`：
  1. 把手动/陀螺仪的 `viewAngle` 算上，取屏幕坐标里 `geom.cx + R*cos(a+viewAngle)`, `geom.cy + R*sin(a+viewAngle)`。
  2. 对每个未判定音符：若 `|n.time - t|` 在窗口内，且（**命中点必须在屏幕内**：`0<=x<=w && 0<=y<=h`），且点击点距该点 <= `max(44, 0.06*min(w,h))` 的像素容差（Catch 用角度容差 ±12° 且径向容差放宽；Rotate 暂按半径 0.3*min 内点击直接判/或保持旧逻辑），则命中。
  3. 平滑防误触：同一 fingerId 处理不变；按点击到判定点的距离 + 时间差 排序选最近。
  4. Catch：命中条件 = 在对应捕捉区弧内（屏幕角度在 `±Z` 内，Z≈12°）且时间在 `-170..+80`ms；否则到 +80ms 之后判 miss。AutoJudge 的 Catch 自动判定同理（用角度差）。
  5. 视觉上"命中点"：对当前窗口内可见的判定点，在屏幕空间画 `x=R*cos(a)+cx`。特效都改到屏幕空间画（或跟 viewAngle 旋转）。

### Step 3：HUD 与中心键

按第 3.2 节全部用 canvas 画（`drawHUD()` 在 `draw()` 末尾、屏幕坐标、不受 viewAngle 旋转）：
- 分数、Clear Rate 条（含 70% 刻度、端帽）、FC/AP 菱形+文字、曲名、Lv.+紫线、combo（≥10，带前缀）、暂停菱形（含 TARGET 小字、播放/暂停图标）。
- 暂停菱形点击：在 `pointerdown` 里先判 `|x-cx|+|y-cy| <= d`（菱形曼哈顿距离近似半径或直接用 0.06*min 圆）→ `togglePlay()`，return（不要进入旋转拖动）。
- 设置里的 `S.kind`（只看时机/同时看时机和位置）：如果保留"只看时机"模式，它和游戏规则不同；让默认按屏幕空间判定即可（"同时看时机和位置"）。如果实现复杂，可以保留 S.kind 分支：kind==='timing' 时忽略位置只看时间（保留老行为），kind==='both' 走新逻辑，并按 syncUI 恢复。
- 统计/隐藏信息：原 `#stat`/`#acc`/`#combo` 等 DOM 可以保留在面板里（面板隐藏时看不见），但不要让旧的 DOM `#judge` 文字再显示在画布上；判定反馈改由 canvas 绘制（`S.judgFx` 队列：{angle, text, color, life}，在屏幕空间绘制、带旋转、淡出）。
- `feedback(result, delta, angle)` 改为往里 push；Slide 命中不 push。`layoutStats()` 里计算 live 的 `score/clear/combo/fc/ap/prefix`（见 3.2 公式），供 drawHUD 使用。注意计数：`P`（非 slide 的 P+ 数）、`p`、`g`（非 slide 的 Good 数）、Slide 命中 `P'`（P+），miss 数。**bomb 与 trail 不参与**。

### Step 4：旋转提示、Catch 区、特效

- `drawCaptureZones()`：在 `geom.R` 上、屏幕角度 0° 与 180° 两侧画弧段 + 端刻度 + 白色小三角；当有 Catch 在附近（如 1.4s 内）高亮/发光。命中时闪光。
- 旋转提示：扫描未判定且 near 的 ROTATE 音符（`time - t < fallMs`）；CW（delta>=0）→ 中心红 chevron 环 + 右缘红 chevron 列 + 中心左右红弧；CCW → 蓝、左缘。chevron 用折线 `>` 画，排成一列沿弧。中心环半径约 0.16*min，chevron 数量 ~24，围绕中心；边缘列半径 = R + 0.03*min，在 ±90° 附近一段弧上 8–10 个。
- 命中特效：`spawnParticles(angle, verdict)` 在判定点（屏幕坐标）生成火花（已有可复用）；`spawnRing` 画扩散圆环；可选径向光束。注意用 `S.viewAngle` 把世界角转屏幕角。粒子/环统一放屏幕空间更简单。
- 背景：圆内模糊渐变（`draw()` 开头 clip 圆后画 radialGradient），圆外黑；去掉旧的同心刻度盘 `drawDial`（或改为很淡的曲绘纹理/同心淡环，不要像练习器刻度盘）。旧 `drawHitRing` 的小环发光改为判定圈整圈白线即可（可加轻微外发光）。

### Step 5：demo 谱面与默认状态

- `__demoChart()` 现在有 16 个音符，deg 里含 0/90/180/270 等。因为新规则下横屏只看得见左右 ±40° 圆弧内，**把 demo 音符都放在 screen 0°/180° 附近**（chart deg ≈ 90/270 ± 25°，即 `angleOf` 后接近 0/π）：其中要覆盖全部 4 种音符（TAP/FLICK/SLIDE 链/CATCH），再加 2 个 ROTATE（deg 90/270）用来展示旋转提示但能否判到无所谓。
- 建议：`[0,1200,90],[0,1600,70],[0,2000,110],[0,2400,270],[1,2800,90],[2,3200,60,2,120,4,5,50,50],[0,3600,250],[0,3800,290],[0,4000,270],[0,4200,250],[5,4600,90],[0,5000,90],[5,5200,270],[0,5400,90],[1,5400,270],[4,5800,90,180,0,0],[4,6200,270,-180,0,0]`（可微调；总音符数保持 16-18 个，时长 6-8 秒）。注意：预览截图时用 `?demo=1`（自动播放、`play()` 时自动隐藏面板——空状态 `?demo` 载入后应该处于 gplay；由于 `boot` 里会 `play()`，面板隐藏，Screenshot 里应该直接看到游戏画面 + 自动 miss 的判定，或可加 `?demo&auto=1`？如没有自动击打，截图里 HUD 显示 MISS 和空连击也能看 HUD；为了截图能看到 P 连击/进度条，可加一个 URL 参数 `auto`：`if(location.search.indexOf('auto')>=0) S.auto=true;` 并 `syncUI` 时把自动演示按钮同步为开）。
- 新加 `boot()` 里：`if (location.search.indexOf('auto') >= 0) { ... }`；`syncUI()` 中也同步 auto 按钮状态。
- `buildInfo` 里的 trail 统计保留无妨（练习面板里显示），但不要参与任何计算。

### Step 6：横屏

- `android/AndroidManifest.xml` 的 `<activity>` 加 `android:screenOrientation="sensorLandscape"`（可选但推荐：游戏是横屏，且 demo 音符在横屏下才可见）。改后重打 APK 生效（configChanges 已含 orientation）。
- Web 预览用 `--window-size=844,390` 或 `1280,592` 横屏。

---

## 5. 不要做的事 / 约束

- 不要魔改 `chart.js`（判定窗口、解析结构保持）。不要加外部依赖、不要引入网络请求；APK 保持无 INTERNET 权限。
- 不要破坏现有练习功能：谱面/音频导入（原 file input 和 `webLayer` 文件选择逻辑）、减速 0.0x–1.0x（`playbackRate` + preservePitch）、A-B 循环、seek/进度条、判定偏移、下落时长、音符大小、旋转视角手动、旋转输入（关/陀螺仪/手持/桌面）+ 校准、保持音调/节拍器/自动演示/判定方式/判定分布直方图、滤镜 chip、localStorage 持久化、Android 返回键 `onAndroidBack`、iOS 的 WKWebView 逻辑（`ios/` 目录不要动）。
- 不要把这个页面变成"只能打游戏"：练习面板仍能从 ☰ 或暂停时弹出。
- 不做白线（Trail）。不做 Bomb 的特殊判定也可以（Bomb 本来不参与统计；如有显示需求保持现状即可）。
- 视觉上不要保留旧的"同心刻度盘/小判定环"练习器造型；判定圈是大白圈占满屏幕。

---

## 6. 验证方法与参考帧

**语法/单测（每次改完都跑）：**
```powershell
node tests/parse.test.mjs
python tools/js_check.py
```

**Web 预览截图（Edge 无头；先确保 tools/serve_web.py 在 8000 端口，或者直接 file:// 打开 index.html）：**
```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$root = 'C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay'
$ud = "$env:TEMP\edgeshot_$([guid]::NewGuid().ToString('N'))"
& $edge --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$ud" `
  --window-size=1280,592 --virtual-time-budget=2600 `
  --screenshot="$root\build\check_ui.png" 'file:///C:/Users/weizh/Documents/deepseek-harness/default-workspace/rotaeno-slowplay/android/assets/www/index.html?demo=1'
```
（`--virtual-time-budget` 越大拍到的时刻越靠后：2600≈1.3s 游戏时间，5400≈2.7s，8600≈4.3s。每 2s 游戏时间 ≈ 虚拟时间 +2.0s。想截图到 SLIDE 链/CATCH 就取 4000-9400。）

**视频抽帧（对比用）：**
```powershell
$ff = 'C:\Users\weizh\miniconda3\ffmpeg.exe'
$v  = "$root\build\gameui\video\ref_xenoregalia_56s.mp4"
& $ff -y -ss 0 -t 56 -i $v -vf "fps=1" "$root\build\gameui\video\f_%03d.jpg"
```
或直接看已有 `build/gameui/video/rot_19_z.png`、`edge_50_z.png`、`rot_46_z.png`、`rot_34_z.png`、`motion_sheet.jpg`。

**APK：**
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/build.ps1
```
（输出 `build/RotaenoSlowPlay.apk`；可选 `adb install -r` 后在模拟器横屏截图对比。）

**自查清单（对应验收）：**
- [ ] 横屏打开 `?demo=1`：黑底 + 占满屏幕的白色大判定圈；圆内灰蓝模糊底，圆外黑。
- [ ] 音符从中心飞出向判定圈，命中时恰好在圈上；HUD 顶部有 7 位分数（前导零暗）、Clear Rate 条（青色填充+70% 刻度+端帽）、左 FC 蓝菱形 / 右 AP 黄菱形。
- [ ] 中心有深色菱形暂停键 + TARGET 小字；combo≥10 显示连击+前缀；点菱形可暂停/继续。
- [ ] 判定文字出现在命中点附近的圈内、沿径向旋转；Slide 命中无判定文字。
- [ ] 左右两侧圈上有 Catch 捕捉区刻度；Catch 靠近时高亮。
- [ ] 有 Rotate 音符靠近时：中心出现红(CW)/蓝(CCW) chevron 环 + 对应侧的边缘 chevron 列；没有 Rotate 时不显示。
- [ ] 暂停时底部练习面板出现，可换谱面/音频/设置/速度等；点右上 ☰ 可在播放中唤出面板。
- [ ] `node tests/parse.test.mjs` 与 `python tools/js_check.py` 都通过；APK 构建成功。
- [ ] 白线没画。
- [ ] 没有改动 `chart.js` 的判定窗口逻辑；老练习功能仍可用（手动快速点一遍：seek、速度滑条、A-B、设置滑块、滤镜 chip）。

---

## 7. 交付

- 改动文件：`android/assets/www/index.html`（主），`android/AndroidManifest.xml`（横屏，若做），`build/RotaenoSlowPlay.apk`（重打）。
- 可选：更新 `README.md` 截图/描述。
- 回复里给 Claude 的完成报告：改了哪些函数、截图路径（对应第 6 节的自查截图）、APK 路径和 SHA256、还有哪些没做完（例如可选特效、Rotate 判定未实现等）。
