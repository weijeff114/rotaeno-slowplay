# iOS 版（需要一台 Mac）

Windows 上没法编译 iOS App：必须有 macOS + Xcode 才能签名打包。所以这里给的是**能直接编译的源码**，
你在 Mac 上按下面 6 步操作，10 分钟内就能装到自己的 iPhone 上（自签，7 天有效，重签即可）。

界面和安卓版完全一样：同一套 `android/assets/www/index.html`，iOS 壳只补三件事——
本地文件选择、CoreMotion 陀螺仪、全屏。

## 一、创建工程

1. Xcode → File → New → Project → **App**
2. Product Name 填 `RotaenoSlowPlay`，Interface 选 **SwiftUI**，Language 选 **Swift**
3. 删掉模板里的 `ContentView.swift`（要替换成仓库里的版本）

## 二、加入源码

把 `ios/RotaenoSlowPlay/` 里的两个文件拖进工程（勾选 "Copy items if needed"）：

- `SlowPlayApp.swift`
- `WebController.swift`

## 三、加入网页资源（关键）

把整个 `android/assets/www` 文件夹拖进 Xcode 工程导航栏：

- 选择 **Create folder references**（蓝色文件夹图标，**不要**选 Create groups）
- Target Membership 只勾 `RotaenoSlowPlay`
- 结果：bundle 里路径为 `www/index.html`（`WebController` 就是按这个路径找的）

## 四、Info.plist

| Key | 值 |
| --- | --- |
| `UISupportedInterfaceOrientations` | 只留 `UIInterfaceOrientationPortrait` |
| `UIRequiresFullScreen` | `YES`（iPad 也全屏） |
| `UIStatusBarHidden` | `YES` |
| `UIViewControllerBasedStatusBarAppearance` | `YES` |

## 五、签名安装

1. 工程 → Signing & Capabilities → Team 选你的 Apple ID（免费账号即可），Bundle Identifier 改成唯一的，如 `com.yourname.rotaenoslowplay`
2. iPhone 用数据线连 Mac，顶部选择你的设备 → Run
3. 首次运行：iPhone → 设置 → 通用 → VPN与设备管理 → 信任你的开发者证书
4. 免费账号签名 7 天过期，过期后重新 Run 一次即可

## 六、用法

和安卓一样：右上「谱面」选 `.txt`，「音频」选曲子，播放后拖速度到 0.5x；设置里开「旋转输入」→「手持」，
拿着手机左右转就会跟着转（拖动画面也能手动转，双击复位）。

## 陀螺仪说明

- `手持` = 绕屏幕法线（像转方向盘），取 CoreMotion 的 `attitude.roll`
- `桌面` = 手机平放绕垂直轴，取 `attitude.yaw`
- 方向如果和你预期相反，先点「校准为 0°」，再在设置里把灵敏度调小试；告诉我反了我可以加个「反向」开关

## 已知限制

- 判定窗是近似值（Tap ±40/80/130 ms、Slide/Flick ±80/130、Catch ±16°），不是解包出来的官方数值
- Rotate / Trail 只显示不判定
- 音频只支持系统能解的格式（mp3 / m4a / wav / flac）
- 不读游戏内存、不联网、不内置任何官方素材
