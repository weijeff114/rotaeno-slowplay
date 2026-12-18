# 交接：Rotaeno 练习器 —— 黄键（Slide）与旋转键（Rotate）的「走向」修正

> 给接手的人（Claude）：这是一个 Rotaeno 慢速练习器（网页 + Android WebView APK）。上一轮已按录屏做了全屏 UI 还原，
> 但用户指出 **音符的运动方向/形态还是不对，尤其是黄键（Slide）和旋转键（Rotate）**。
> 本文给出：录屏逐帧分析结论、当前代码里错在哪（带行号）、建议改法、验证与待核实项。
> 项目其它背景见同目录 `NEXT.md`、`UI_REDESIGN_BRIEF.md`。

---

## 1. 项目速览

- 根目录：`C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay`
- 主入口（网页与 APK 共用）：`android\assets\www\index.html`、`android\assets\www\chart.js`
- APK：`build\RotaenoSlowPlay.apk`（debug 签名）。**改完 www 后必须重打包才会进 APK**。
- 演示：`python tools\serve_web.py --port 8000` → `http://127.0.0.1:8000/?demo=1&auto=1&rotate=1`
  （`?demo=1` 载入演示谱；`?auto=1` 自动击打；`?rotate=1` 打开 Rotate 过滤，默认 Rotate chip 是关的）
- 回归检查：
  ```powershell
  cd C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay
  python tools\js_check.py            # 提取 <script> 用 node --check 语法检查
  node tests\parse.test.mjs           # chart.js 解析回归
  node tools\ui_probe.mjs             # CDP 探针（Edge headless）：面板/暂停/过滤/resize
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1   # 重打包 APK
  ```
- 约束：谱面来自用户自己的 APK，**不要分发解出的谱面**；不要再注册开机自启/计划任务。
- 旧版备份：`build\index_before_redesign.html`。

### 参考素材（都在本机）

- 游戏录屏：`build\gameui\video\ref_xenoregalia_56s.mp4`（1280×592，56s）
- 1fps 帧：`build\gameui\video\f_001..056.jpg`；4fps 概览 `sheet_1..4.jpg`、`motion_sheet.jpg`
- **本次新抽的细帧**（重点看这些）：
  - `build\gameui\video\fine\y_01..y_10.png` = 29.0–30.0s，10fps —— 黄键链
  - `build\gameui\video\fine\r_01..r_20.png` = 45.5–49.5s，5fps —— 旋转指示（红→蓝）
  - 放大裁剪：`crop_yellow_chain_01.png`（y_01）、`crop_yellow_chain_03.png`（y_03）、
    `crop_center_red.png`、`crop_right_edge_red.png`（r_05）、`crop_left_edge_blue.png`（r_07）、
    `crop_right_edge_red6.png`、`crop_left_edge_blue8.png`、`chev_red_zoom.png`、`chev_blue_zoom.png`、`chev_center_top_zoom.png`
- 全帧参考：圆心约 **(638, 296)**（1280×592 帧），判定环半径约 **330–350px**（≈0.58×帧高，上下被裁掉）；
  游戏内白环与中心 UI 都是圆的，方位请按相对圆心的角度描述。
- 注意：`build\gameui\hint_left.png`、`hint_right.png` 其实是 HUD 的 Full Combo / All Perfect 裁剪，别当旋转提示用。
- 音符外观参考：`build\noteskin\`；UI 参考：`build\gameui\ref_screenshot_willing_sacrifice.jpg`。

---

## 2. 已确认正确、别改坏的部分

- 所有音符**从圆心向外飞**到判定圈：`r(p) = R * (0.03 + 0.97 * p)`（`noteRadius`，index.html:629），
  随接近判定圈放大（`scale*(0.16+0.84*p)`）。录屏 y_01 可验证：黄色链头已在左侧判定圈，尾巴还在近圆心。
- Tap / Flick / Catch 是单点放射；Catch 两侧 ±12° 弧与三角（brief 有写）。
- 全屏 canvas、HUD、中心菱形暂停键、判定默认「时机+位置」、设置/面板自动收起等（详见 `NEXT.md`）。

---

## 3. 黄键（SLIDE，type=2）

### 3.1 谱面数据
`chart.js` 头注释（第 10 行）：`type,time,degree,slideType,end_degree,snap,amount,prev_curv,next_curv`；
解析在 chart.js:46–53。演示谱里：`[2,3200,60,2,120,4,5,50,50]`（deg=60 → endDeg=120，snap=4，amount=5）。
角度换算：`angleOf(n) = (n.deg - 90) * PI/180`（index.html:278），即 chart deg 0=上、90=右、180=下、270=左（顺时针增大）。

### 3.2 录屏里实际是什么样（证据：y_01..y_10、crop_yellow_chain_01/03）

1. **链是一串菱形节点，不是一条静态贴片**。每个节点有**自己固定的角度**，相邻节点角度不同：
   - y_01（29.0s）：链头（最大的菱形，在判定圈上）约在 179°（左侧），往圆心方向依次是 ~13 个越来越小的菱形，
     角度一路缩到 ~109–128°；最靠圆心的几个小到几乎成点。
   - y_03（29.2s）：已打掉前 1–2 个节点；新链头更大，约在 189°，依次 182°、174°、166°、157°、149°，
     即**相邻节点角度差约 8°**，链头每被打掉一个就跳到下一个角度（整条弧看起来顺时针转了）。
   - y_04（29.3s）：只剩链头（285,265 附近）和 1 个后继节点。
2. **每个节点沿「自己的角度」从圆心放射状飞向判定圈**（半径进度各不同，越晚的节点越靠近圆心），
   所以同时看到的链是**弯的弧**，而不是一条直线或同半径的切向排布。
3. **尺寸随半径/进度变化**：在圈上的头最大、最亮（白色描边 + 强黄光），往圆心越小越暗；近圆心的小菱形带拖尾感。
4. **菱形是屏幕轴对齐的直立菱形，不随所在角度旋转**（视频里钉子在弧上各角度都保持"尖朝上下左右"）。
5. **命中是逐节点依次到圈**：玩家沿着判定圈从 deg 往 endDeg 方向依次点/拖过每个节点。
   即一张 slide 条目 = `amount` 个依次到达的子命中点。
6. 节点时间间隔：`snap` 最可能是每拍切分数（interval = (60000/BPM)/snap），但**未最终确认**：
   从 y_01→y_03（0.2s）链头前进了约 1–2 个节点，量级上合理（120BPM、snap=4 → 125ms/节点）。
   请用用户真实谱面里 amount/snap 不同的 slide 反向验证；`slideType`（2 与 3 的区别）也待核实。

### 3.3 当前实现错在哪（index.html）

- `drawNotes`（1057–1078）：每张音符只算一个 `a = angleOf(n)`、一个半径 r，然后调用一次 `drawNoteShape`。
- `drawNoteShape` 的 SLIDE 分支（1279–1290）：
  ```js
  var cnt = Math.max(2, Math.min(7, n.amount || 3));
  var span = (n.endDeg == null ? 0 : shortestDelta(n.deg, n.endDeg)) * Math.PI / 180;
  ...
  var half = r * Math.sin(span / 2);
  var sr = base * (n.slideType === 3 ? 0.235 : 0.195) / Math.sqrt(Math.max(1, cnt / 3));
  for (var si = 0; si < cnt; si++) { var f = si/(cnt-1); var px = -half + 2*half*f; drawSlideGlyph(px,0,sr,si===0); }
  ```
  问题：① 所有菱形在**同一半径 r** 上、只沿切向铺在起始角附近，没有"各节点各自角度 + 各自进度"；
  ② 整条链被 `ctx.rotate(rot)`（rot = a + π/2，1181/1186 行）一起旋转 → 菱形是斜的；
  ③ 被 `Math.min(7, ...)` 截断，且尺寸统一 `sr`，不随节点半径递减；
  ④ 只有 **1 个判定**（slide 作为一个点，`S.notes` 里一个条目），不是逐节点。
- 计分：`setChart` 387–393 里每个 slide 条目权重 0.25（`totalWeight = O + 0.25*Sl`，`scoreWeight = 1.01*O + 0.2525*Sl`）。
  若改为逐节点命中，请先核对真实计分（每个节点算 1 次 0.25？还是整条 0.25？）——**待核实**，改代码前留注释。

### 3.4 建议改法

1. 在 `setChart` 展开 slide：`amount` 个虚拟子节点，每个有 `{baseN: n, k, theta: deg + shortestDelta(deg,endDeg)*k/(amount-1), time: n.time + k*interval}`，
   `interval` 先用 `(60000/bpm)/snap` 并集中成一个可调函数/常量（注释里写清这是推断）。
2. 子节点走与普通音符相同的 r(p) 放射逻辑（p 用子节点自己的 time），各自按本角度定位，**不再旋转菱形贴图**；
   尺寸用该节点的进度（r 或 p）来缩放（头最大）。
3. 判定/统计：`hitAt` 里给每个子节点独立判定（拖拽经过判定圈时按顺序；命中后子节点消失、`result` 标记）；
   `autoJudge` 也按子节点处理。是否影响 `O/Sl` 权重与 combo 规则按 3.3 的核实结果定。
4. 效果：命中每个节点时在对应角度给一个黄色扩散环/粒子（可复用 `spawnRing`）。
5. 可先不做 `prevCurv/nextCurv` 缓动（角度/时间可用线性），留接口与注释。

---

## 4. 旋转键（ROTATE，type=4）

### 4.1 谱面数据
`chart.js` 头注释第 11 行：`Rotate/Trail: type,time,degree,delta,prev_curv,next_curv`；解析 chart.js:56–62。
演示谱：`[4,5800,90,180,0,0]`、`[4,6200,270,-180,0,0]`（同文件 index.html:1623）。
`chart.js` 的判定窗口 `WINDOW`（159–164）只有 0/1/2/5（tap/flick/slide/catch）——代码层面已暗示 **Rotate 不参与判定**。

### 4.2 录屏里实际是什么样（证据：r_05≈46.3–46.5s 红、r_07≈46.7–46.9s 蓝；及其裁剪）

- 颜色 ↔ 方向：**红 = 顺时针（CW）**，指示在屏幕**右缘**；**蓝 = 逆时针（CCW）**，指示在**左缘**。
  （47s 附近从红切到蓝，应该是两条方向相反的 rotate 条目；旋转持续约几秒到 49s 后消失。）
- **旋转键本身就是一个环**（2026-12-16 用户指出 + 20fps 细帧核实）：
  - 中心环（视频分辨率下半径约 85–95px）· 沿环排 **约 24 个小 chevron**，
    每个沿**切线方向指向旋转方向**（CW 时：顶→右、右→下、底→左、左→上）。
  - **不是「中心小环 + 两条静态粗弧」两个东西**：两条粗弧（各约 90–110°，半径约 1.2–1.3×小环，带箭头）
    是**这个环在闭合过程中的两段**。`fine/ringanim_red.png`（46.0–47.0s @20fps）、`fine/ringanim_blue.png`
    （47.6–48.8s @20fps，逐帧在 `fine/ringanim/`）显示：击前约 0.2–0.3s 两段粗弧从左右两侧同时向上下
    生长闭合（红：46.20s 起 → 46.40s 闭合为一整圈 → 46.44s 淡出），随后场地/画面进入旋转。
    即 **旋转键=闭合环（进度环）**，不是固定角度的两条弧。
  - 环是否由玩家设备旋转角度驱动、还是纯时间进度，仍待核实（见 4.4 第 4 点）。
- **边缘指示**（crop_right_edge_red / crop_left_edge_blue / chev_red_zoom）：在旋转侧的**判定圈上**
  （圆心在环线附近、部分跨环），**约 12–14 个大 chevron**沿环弧排布，覆盖以水平轴为中心 **±约 25–30°** 的弧段；
  每个同样沿切线指向旋转方向（CW 右缘=向下）。颜色同中心。
- 出现时机：红环 20fps 细帧为 46.20s 出现、46.40s 闭合成整圈、46.44s 淡出；蓝环的准确时间待确认（粗帧映射在 46.7–46.9s，附近切换很快 ~0.2–0.4s，并持续到旋转结束）。

### 4.3 当前实现错在哪（index.html）

1. **Rotate 被当成可判定音符**：
   - `setChart` 387–391：`if (n.type === NOTE.SLIDE) Sl++; else O++;` → rotate 被计入 `O`（影响 `totalWeight`/`scoreWeight`，clear rate 永远拿不满）。
   - `S.judgeNotes`（400）：只排除了 bomb/trail → **含 rotate**。
   - `autoJudge`（576–591）：`S.auto` 时在 `time` 瞬间 `judgeNote`（→ 被计为 PERFECT+ 加分！），非 auto 且过滤开时迟到会 auto-miss。
   - 结果：`nearestRotate`（819–830）会因 `st.result` 立刻认为"已结束"→ **旋转提示在旋转开始瞬间就消失**。
     （`judgeNote` 524 虽然不给 rotate 弹判定文字，但分数/连击/统计已受影响。）
   - 而 `drawNotes`（1064）又跳过 ROTATE，所以 `drawNoteShape` 里的 ROTATE 分支（1293–1313）是死代码。
2. `drawRotateHints`（832–894）：
   - 中心 24 个 chevron 的朝向其实是对的：chevron 尖端在本地 +y，经 `ctx.rotate(a)` 后正好是切线方向；
     `if (!cw) ctx.scale(1,-1)` 翻转后为逆时针切线——**可以保留**。
   - 两条粗弧（867–868）**没有箭头**（视频有）。
   - 边缘列：9 个、只覆盖 `±0.25 rad`（约 ±14°）且 0.046m 大小、0.5–1 透明度渐变；视频是 ~12–14 个、±25–30°、
     更粗更亮、整列位于判定圈上（`eR = geom.R + 0.012*m` 位置接近）。
   - 提示窗口 = `nearestRotate` 的 `[time − travel, time + 130ms]`，被 auto-miss 截断，与旋转过程无关。
3. **图表里的旋转没有驱动任何东西**：`S.viewAngle` 只来自手动滑块 / 陀螺仪（1516–1537、1720–1750），
   rotate 条目的 delta / prevCurv / nextCurv 完全没被使用；提示只是"预告"。

### 4.4 建议改法

1. **语义**：从 `judgeNotes`、`O` 权重、`S.stats`、combo/score 里排除 Rotate（它是指令不是判定点），
   同时 `nearestRotate` 改为按时间区间判断（不依赖 result）。这样提示能持续到旋转结束。
   （先这样改，并在注释里写"待对照官方机制核实 Rotate 是否影响计分"。）
2. **视觉**（保持现有结构，补齐差异）：
   - 中心环 **做成闭合进度环动画**：击前约 0.2–0.3s 从左右两段粗弧同时向上下生长、闭合为整圈（带箭头，方向沿旋转方向），命中/旋转开始时淡出；24 个切向 chevron 沿环保留（或随环略缩放入场）。**不要再画成静态两条弧**；
   - 边缘列改为 ~12 个、`f` 范围 ±0.45 rad、尺寸 `~0.05–0.06*m`、更亮，位置贴判定圈；
   - 颜色：红 `#ff3d7f` / 蓝 `#3fa9ff`（现状即可）；红=顺时针/右，蓝=逆时针/左（来自录屏顺序）。
3. **时间**：提示显示区间改为 `[rotateTime − lead, rotateTime + duration]`，
   `duration` 可用固定 0.6–1.0s 起步，或由 delta/prevCurv/nextCurv 推导；连续反向的条目按各自区间切换。
4. **（可选，先核实再做）**：若要 1:1 还原旋转，可在 `rotMode === 'off'` 时让 rotate 条目用 delta 自动缓动
   `S.viewAngle`（上一段结束角度接下一段，prevCurv/nextCurv 作缓动），`rotMode` 开时交给手动/陀螺仪。
   需先确认：`delta > 0` 对应 CW 还是 CCW？`deg` 是旋转前朝向还是别的？——查 RotaenoChartTool/社区文档或用真实谱面验证。

---

## 5. 数据模型与代码地图（index.html 行号按当前版本）

| 内容 | 位置 |
|---|---|
| `NOTE` 枚举（TAP0 FLICK1 SLIDE2 ROTATE4 CATCH5 BOMB6 TRAIL11 BOMB_FREE21） | `chart.js:16` |
| Slide / Rotate 解析字段 | `chart.js:46–62` |
| 判定窗口（只定义 0/1/2/5）与 `judgeTiming` | `chart.js:159–179` |
| 坐标换算 `angleOf = (deg−90)π/180`、`shortestDelta` | `index.html:266`, `:278` |
| 音符半径 `noteRadius(p) = R*(0.03+0.97p)` | `index.html:629` |
| 载入谱面、统计权重（rotate 目前算进 O） | `index.html:381–408`（387–393） |
| `judgeNote`（524 行不对 slide/rotate 弹字） | `index.html:507–528` |
| `hitAt`（551 行跳过 rotate；slide 整条只判一次） | `index.html:538–574` |
| `autoJudge`（S.auto 时对 rotate 照判） | `index.html:576–591` |
| `nearestRotate` / `drawRotateHints` | `index.html:819–830` / `:832–894` |
| `drawNotes`（跳过 rotate/trail；slide 只有一个 position） | `index.html:1057–1078` |
| `drawNoteShape`（统一 `ctx.rotate(a+π/2)`；slide 1279–1290；rotate 死代码 1293–1313） | `index.html:1180–1316` |
| `drawSlideGlyph`（直立菱形外观：白描边+金框+深棕底+星芒） | `index.html:1102–1133` |
| 演示谱生成（`?demo=1`），rotate 两行在 :1623 | `index.html:1612–1625` |
| 过滤 chip 默认（rotate 默认关） | `index.html:258`、`:1505` |
| 陀螺仪/手动旋转 → `S.viewAngle` | `index.html:1516–1537`、`:1720–1750` |

---

## 6. 验证清单

1. 改完跑 `python tools\js_check.py`、`node tests\parse.test.mjs`、`node tools\ui_probe.mjs` 全过。
2. 截图对比（Edge headless 示例）：
   ```powershell
   $edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
   $url = 'file:///C:/Users/weizh/Documents/deepseek-harness/default-workspace/rotaeno-slowplay/android/assets/www/index.html?demo=1&auto=1&rotate=1'
   & $edge --headless=new --disable-gpu --hide-scrollbars --window-size=1280,592 --virtual-time-budget=6000 --screenshot="build\ui_redesign\slide_check.png" $url
   ```
   - 黄键：截在 `?demo=1` 的 slide 时间附近（demo slide 在 3200ms），多截几张（如 2.4s / 3.0s / 3.2s），
     确认链是**弯弧**、节点各自半径递减、菱形直立；与 `crop_yellow_chain_01/03.png` 并排看。
   - 旋转：demo rotate 在 5800/6200ms（红 180° / 蓝 −180°），截 5.2s、5.8s、6.2s、6.6s，
     对比 `crop_center_red.png`、`crop_right_edge_red.png`、`crop_left_edge_blue.png`：
     中心切向 chevron 环 + 两条带箭头粗弧 + 旋转侧判定圈上 ~12 个切向 chevron。
3. 改完 www 后重打包：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1`（APK 输出 `build\RotaenoSlowPlay.apk`）。
4. 若改了默认行为/操作方式，更新 `NEXT.md`（现状/验证/待确认）并在回复里说明仍未在真机验证。

## 7. 待核实项（做之前先查/先问用户）

- Slide 节点时间间隔是否 `(60000/BPM)/snap`；`amount` 是否就是节点数；`slideType` 2/3 区别；`prevCurv/nextCurv` 作用。
- Slide 的节点命中是否计入得分、每个节点权重多少（当前代码：每个 slide 条目 0.25/0.2525）。
- Rotate 的 delta 正负 ↔ CW/CCW（当前代码 `delta>=0` 为 CW/红）；`deg` 的含义；Rotate 是否影响计分/combo。
- Rotate 旋转持续时间（是否等于某个由 delta 推导的时长、prevCurv/nextCurv 是否是其缓动）。
- 是否要把 Rotate 做成自动旋转 viewAngle，还是维持"手动/陀螺仪转动 + 提示"。
- 白色引导线（Trail, type 11）是否要画（`chart.js` 解析字段与 Rotate 相同）。
