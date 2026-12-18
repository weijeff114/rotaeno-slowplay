# Rotaeno SlowPlay Android build report

**Result:** `build/RotaenoSlowPlay.apk` (33,303 bytes) passed badging, signature, ZIP alignment, asset, and permissions checks. APK SHA-256: `fd157f209293f385d1715d7ab6462b7ac2ca9cf60cebad5a234a9ec6b0ad542f`.

## Offline build

From the project root, run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools/build.ps1 -Clean
```

The final build ran the same script and checks in one PowerShell process. It used the local Microsoft JDK `25.0.4.101-hotspot`, build-tools `36.0.0`, and `D:\Android\Sdk\platforms\android-37.0\android.jar`. No Gradle, external dependencies, or downloads were used. The script prints full native commands and reports the command and exit code on failure. `-Clean` removes the prior APK and rebuilds intermediates without removing the debug keystore or unrelated build files.

| Command / step | Observed result |
| --- | --- |
| `aapt2 compile --dir android/res -o compiled-res.zip` | Compiled resources. |
| `aapt2 link -o unsigned.apk -I <android.jar> --manifest android/AndroidManifest.xml compiled-res.zip` | Linked the binary manifest and resource table. |
| `javac --release 11 -encoding UTF-8 -classpath <android.jar> -d classes <Java sources>` | Compiled both Java sources to five class files. |
| `d8 --release --min-api 24 --lib <android.jar> --output dex <class files>` | Produced `classes.dex`. |
| PowerShell `.NET` ZIP update | Added `classes.dex` and the supplied web assets. |
| `zipalign -f 4 unsigned.apk aligned.apk` | Aligned the unsigned APK. |
| `keytool -genkeypair` (first successful build) | Created the 2048-bit RSA JKS debug key with alias `androiddebugkey`; the final build reused it. Keytool's JKS format warning was informational. |
| `apksigner sign --ks tools/debug.keystore --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out signed.apk aligned.apk` | Signed successfully; the script moved the result to `build/RotaenoSlowPlay.apk`. JDK 25 emitted a non-fatal native-access warning from Conscrypt during signing and verification. |

Windows-specific fixes: Windows PowerShell needed both `System.IO.Compression` and `System.IO.Compression.FileSystem` loaded for ZIP updates. On this host `aapt2 link -A` produced asset entries containing literal backslashes; the script now adds assets during the ZIP update with `/` separators so `file:///android_asset/www/index.html` matches the packaged path.

## Final verification

Commands run in PowerShell (`$bt` is `D:/Android/Sdk/build-tools/36.0.0`; `$apk` is `build/RotaenoSlowPlay.apk`):

```powershell
& "$bt/aapt2.exe" dump badging $apk
& "$bt/apksigner.bat" verify --verbose --print-certs $apk
& "$bt/zipalign.exe" -c 4 $apk
& "$bt/aapt2.exe" dump permissions $apk
& "$env:JAVA_HOME/bin/jar.exe" tf $apk
(Get-FileHash $apk).Hash
```

`aapt2 dump badging` exited 0 (relevant output):

```text
package: name='com.rotaeno.slowplay' versionCode='1' versionName='1.0' platformBuildVersionName='17' platformBuildVersionCode='37' compileSdkVersion='37' compileSdkVersionCodename='17'
minSdkVersion:'24'
targetSdkVersion:'36'
application-label:'Rotaeno SlowPlay'
launchable-activity: name='com.rotaeno.slowplay.MainActivity'  label='' icon=''
```

`apksigner verify --verbose --print-certs` exited 0 (relevant output):

```text
Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): true
Verified using v3.1 scheme (APK Signature Scheme v3.1): false
Verified using v4 scheme (APK Signature Scheme v4): false
Number of signers: 1
Signer #1 certificate DN: CN=Android Debug, O=Android, C=US
Signer #1 certificate SHA-256 digest: 710edbf24d1001309ccb0e1899cca129a53770676602affce5abc719aada7ccc
Signer #1 key algorithm: RSA
Signer #1 key size (bits): 2048
```

`zipalign -c 4` exited 0. `dump permissions` listed only the package line, confirming there are no requested permissions, including `INTERNET`. The ZIP listing confirmed `assets/www/index.html`, `assets/www/chart.js`, and `classes.dex` at their exact paths.

## Integration and device testing

- The final APK packages the supplied practice UI and parser. The native bridge is `window.AndroidBridge`; picker cancellation or import failure returns `onFilePicked(kind, -1, '')`. Only an explicit `false` from `window.onAndroidBack()` finishes the Activity.
- The virtual URL handler ignores query strings (including the audio cache-buster), returns 404 for absent imports, and supports full and single-range audio responses.
- `adb devices -l` listed no devices. APK installation, launch, picker behavior, rotation, and WebView playback/seek have not been tested on a device.
