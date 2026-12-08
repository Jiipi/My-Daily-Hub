param(
  [string]$VpsHost = "149.118.51.118",
  [string]$VpsUser = "ubuntu",
  [string]$Domain = "hub.tranngochung.id.vn",
  [string]$KeyPath = $(if ($env:VPS_SSH_KEY) { $env:VPS_SSH_KEY } else { "F:\Khóa pem\ssh-key-2026-10-14.key" }),
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

# Nếu người dùng truyền nhầm đường dẫn .pub, tự động dùng khóa private tương ứng
if ($KeyPath.EndsWith(".pub")) {
  $KeyPath = $KeyPath.Substring(0, $KeyPath.Length - 4)
}

if (-not (Test-Path $KeyPath)) {
  throw "Không tìm thấy SSH private key tại: $KeyPath"
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $RepoRoot

try {
  Write-Host "==> 1/5 Kiểm tra kiến trúc, TypeScript và build..." -ForegroundColor Cyan
  npm run check
  if ($LASTEXITCODE -ne 0) { throw "npm run check thất bại" }

  if (-not $SkipTests) {
    npm test
    if ($LASTEXITCODE -ne 0) { throw "npm test thất bại" }
  }

  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build thất bại" }

  $Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $ArchivePath = Join-Path $env:TEMP "my-daily-hub-$Stamp.tar.gz"
  if (Test-Path $ArchivePath) { Remove-Item -Force $ArchivePath }

  Write-Host "==> 2/5 Đóng gói bản phát hành ($Stamp)..." -ForegroundColor Cyan
  tar -czf $ArchivePath dist package.json package-lock.json migrations deploy
  if ($LASTEXITCODE -ne 0) { throw "Đóng gói tar.gz thất bại" }

  $RemoteTarget = "$VpsUser@$VpsHost"
  $RemoteArchive = "/tmp/my-daily-hub-$Stamp.tar.gz"

  Write-Host "==> 3/5 Tải bản phát hành lên $RemoteTarget..." -ForegroundColor Cyan
  scp -i $KeyPath -o StrictHostKeyChecking=accept-new $ArchivePath "${RemoteTarget}:${RemoteArchive}"
  if ($LASTEXITCODE -ne 0) { throw "scp thất bại" }

  Write-Host "==> 4/5 Cài đặt và khởi động lại dịch vụ trên VPS..." -ForegroundColor Cyan
  $RemoteScript = @'
set -euo pipefail
STAMP="$1"
ARCHIVE="$2"
REL_DIR="/opt/my-daily-hub/releases/$STAMP"

sudo mkdir -p /opt/my-daily-hub/releases /var/lib/my-daily-hub /etc/my-daily-hub
sudo chown -R ubuntu:ubuntu /opt/my-daily-hub /var/lib/my-daily-hub

mkdir -p "$REL_DIR"
tar -xzf "$ARCHIVE" -C "$REL_DIR"
rm -f "$ARCHIVE"

cd "$REL_DIR"
npm ci --omit=dev --no-audit --no-fund

ln -sfn "$REL_DIR" /opt/my-daily-hub/current

sudo cp "$REL_DIR/deploy/my-daily-hub.service" /etc/systemd/system/my-daily-hub.service
sudo systemctl daemon-reload
sudo systemctl enable my-daily-hub
sudo systemctl restart my-daily-hub

# Giữ lại 5 bản release gần nhất
ls -1dt /opt/my-daily-hub/releases/* 2>/dev/null | tail -n +6 | xargs -r rm -rf

sleep 2
curl -fsS http://127.0.0.1:3100/api/health
echo ""
'@

  $RemoteScript = $RemoteScript -replace "`r`n", "`n"
  $RemoteScript | ssh -i $KeyPath -o BatchMode=yes $RemoteTarget "bash -s -- '$Stamp' '$RemoteArchive'"
  if ($LASTEXITCODE -ne 0) { throw "Triển khai trên VPS thất bại" }

  Write-Host "==> 5/5 Kiểm tra HTTPS công khai tại https://$Domain/api/health..." -ForegroundColor Cyan
  $Health = Invoke-RestMethod -Uri "https://$Domain/api/health" -TimeoutSec 15
  Write-Host "Triển khai thành công! Phản hồi health: $($Health | ConvertTo-Json -Compress)" -ForegroundColor Green
}
finally {
  if ($ArchivePath -and (Test-Path $ArchivePath)) {
    Remove-Item -Force $ArchivePath -ErrorAction SilentlyContinue
  }
  Pop-Location
}
