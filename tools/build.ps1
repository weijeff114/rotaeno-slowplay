param([switch]$Clean)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sdk = 'D:\Android\Sdk'
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-25.0.4.101-hotspot'
$bt = Join-Path $sdk 'build-tools\36.0.0'
$androidJar = Join-Path $sdk 'platforms\android-37.0\android.jar'
$aapt2 = Join-Path $bt 'aapt2.exe'
$d8 = Join-Path $bt 'd8.bat'
$zipalign = Join-Path $bt 'zipalign.exe'
$apksigner = Join-Path $bt 'apksigner.bat'
$javac = Join-Path $env:JAVA_HOME 'bin\javac.exe'
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$android = Join-Path $root 'android'
$assets = Join-Path $android 'assets'
$build = Join-Path $root 'build'
$work = Join-Path $build 'android-intermediates'
$apk = Join-Path $build 'RotaenoSlowPlay.apk'
$keystore = Join-Path $PSScriptRoot 'debug.keystore'

function Invoke-Tool([string]$Tool, [string[]]$Arguments) {
    $command = '& ' + ((@($Tool) + $Arguments | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" }) -join ' ')
    Write-Host "> $command"
    & $Tool @Arguments
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "Exit code ${code}: $command" }
}

foreach ($required in @($aapt2, $javac, $d8, $zipalign, $apksigner, $keytool, $androidJar, (Join-Path $assets 'www\index.html'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing required file: $required" }
}
if ($Clean -and (Test-Path -LiteralPath $apk)) { Remove-Item -LiteralPath $apk -Force }
# Always replace intermediate outputs, including classes removed since the previous build.
if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
$classes = Join-Path $work 'classes'
$dexDir = Join-Path $work 'dex'
New-Item -ItemType Directory -Force -Path $classes, $dexDir | Out-Null

$resources = Join-Path $work 'compiled-res.zip'
$unsigned = Join-Path $work 'unsigned.apk'
$aligned = Join-Path $work 'aligned.apk'
$signed = Join-Path $work 'signed.apk'
Invoke-Tool $aapt2 @('compile', '--dir', (Join-Path $android 'res'), '-o', $resources)
Invoke-Tool $aapt2 @('link', '-o', $unsigned, '-I', $androidJar, '--manifest', (Join-Path $android 'AndroidManifest.xml'), $resources)
$javaSources = @(Get-ChildItem -LiteralPath (Join-Path $android 'src') -Filter '*.java' -Recurse -File | Sort-Object FullName | ForEach-Object FullName)
if ($javaSources.Count -eq 0) { throw 'No Java sources found' }
Invoke-Tool $javac (@('--release', '11', '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', $classes) + $javaSources)
$classFiles = @(Get-ChildItem -LiteralPath $classes -Filter '*.class' -Recurse -File | Sort-Object FullName | ForEach-Object FullName)
Invoke-Tool $d8 (@('--release', '--min-api', '24', '--lib', $androidJar, '--output', $dexDir) + $classFiles)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
# On Windows aapt2 -A emitted literal backslashes in ZIP entries. APK asset paths need '/'.
Write-Host '> Add assets and classes*.dex to the unsigned APK'
$dexFiles = @(Get-ChildItem -LiteralPath $dexDir -Filter 'classes*.dex' -File | Sort-Object Name)
if ($dexFiles.Count -eq 0) { throw 'd8 produced no classes.dex' }
$archive = [IO.Compression.ZipFile]::Open($unsigned, [IO.Compression.ZipArchiveMode]::Update)
try {
    foreach ($asset in (Get-ChildItem -LiteralPath $assets -Recurse -File | Sort-Object FullName)) {
        $entry = 'assets/' + $asset.FullName.Substring($assets.Length + 1).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $asset.FullName, $entry) | Out-Null
    }
    foreach ($dex in $dexFiles) {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dex.FullName, $dex.Name) | Out-Null
    }
} finally { $archive.Dispose() }

Invoke-Tool $zipalign @('-f', '4', $unsigned, $aligned)
if (-not (Test-Path -LiteralPath $keystore)) {
    Invoke-Tool $keytool @('-genkeypair', '-keystore', $keystore, '-storetype', 'JKS', '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US')
}
Invoke-Tool $apksigner @('sign', '--ks', $keystore, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $signed, $aligned)
Move-Item -LiteralPath $signed -Destination $apk -Force
Write-Host "Built $apk ($((Get-Item -LiteralPath $apk).Length) bytes)"
