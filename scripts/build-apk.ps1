param(
  [switch]$SkipUnitTests
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$AndroidDir = Join-Path $RepoRoot "android"

# Xác định JDK 17 tương thích AGP 8.x
$PreferredJdk = "C:\Users\JiiPii\.jdks\jbr-17.0.14"
if (Test-Path $PreferredJdk) {
  $env:JAVA_HOME = $PreferredJdk
} elseif (-not $env:JAVA_HOME) {
  throw "Không tìm thấy JDK 17 tại $PreferredJdk và JAVA_HOME chưa được thiết lập."
}

# Xác định Android SDK
$SdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif (Test-Path "C:\Android\Sdk") { "C:\Android\Sdk" } else { "$env:LOCALAPPDATA\Android\Sdk" }
if (-not (Test-Path $SdkPath)) {
  throw "Không tìm thấy Android SDK tại: $SdkPath"
}
$env:ANDROID_HOME = $SdkPath
$env:ANDROID_SDK_ROOT = $SdkPath

# Tạo android/local.properties nếu chưa có
$LocalPropsPath = Join-Path $AndroidDir "local.properties"
$EscapedSdk = $SdkPath.Replace("\", "\\").Replace(":", "\:")
Set-Content -Path $LocalPropsPath -Value "sdk.dir=$EscapedSdk" -Encoding ASCII

# Tìm Gradle wrapper hoặc bản Gradle 8.14 đã cache sẵn
$GradleBat = Join-Path $AndroidDir "gradlew.bat"
if (-not (Test-Path $GradleBat)) {
  $CachedGradle = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.14-bin\*\gradle-8.14\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
  if (-not $CachedGradle) {
    $CachedGradle = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.13-bin\*\gradle-8.13\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
  }
  if (-not $CachedGradle) {
    throw "Không tìm thấy gradlew.bat hoặc bản Gradle 8.13/8.14 trong cache."
  }
  $GradleBat = $CachedGradle
}

Push-Location $AndroidDir
try {
  $Tasks = if ($SkipUnitTests) { @("assembleDebug") } else { @("testDebugUnitTest", "assembleDebug") }
  Write-Host "==> Biên dịch Nhịp Android APK bằng $GradleBat..." -ForegroundColor Cyan
  & $GradleBat --no-daemon @Tasks
  if ($LASTEXITCODE -ne 0) {
    throw "Gradle build thất bại với mã lỗi $LASTEXITCODE"
  }

  $BuiltApk = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
  if (-not (Test-Path $BuiltApk)) {
    throw "Không tìm thấy file APK sau khi build: $BuiltApk"
  }

  $OutDir = Join-Path $RepoRoot ".scratch"
  if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }
  $FinalApk = Join-Path $OutDir "nhip-daily-hub.apk"
  Copy-Item -Force $BuiltApk $FinalApk

  $SizeMb = [Math]::Round((Get-Item $FinalApk).Length / 1MB, 2)
  Write-Host "==> Build APK thành công: $FinalApk ($SizeMb MB)" -ForegroundColor Green
} finally {
  Pop-Location
}
