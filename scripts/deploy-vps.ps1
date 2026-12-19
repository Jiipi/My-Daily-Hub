param(
  [string]$VpsHost = "15.135.49.33",
  [string]$VpsUser = "ubuntu",
  [string]$Domain = "hub.tranngochung.id.vn",
  [string]$KeyPath = $(if ($env:VPS_SSH_KEY) { $env:VPS_SSH_KEY } else { "C:\Users\JiiPii\.ssh\aws-my-vps.pem" }),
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

  Write-Host "==> 5/5 Kiểm tra HTTPS + TLS trực tiếp trên $VpsHost (SNI $Domain)..." -ForegroundColor Cyan
  $SniHealth = & ssh -i $KeyPath -o BatchMode=yes $RemoteTarget "curl -fsS --resolve '${Domain}:443:127.0.0.1' 'https://${Domain}/api/health'"
  if ($LASTEXITCODE -ne 0) { throw "Kiểm tra HTTPS trực tiếp qua Nginx trên VPS thất bại" }
  Write-Host "HTTPS nội bộ trên VPS OK: $SniHealth" -ForegroundColor Green

  try {
    $Health = Invoke-RestMethod -Uri "https://$Domain/api/health" -TimeoutSec 10
    Write-Host "HTTPS công khai tại https://$Domain/api/health OK: $($Health | ConvertTo-Json -Compress)" -ForegroundColor Green
  } catch {
    Write-Host "Lưu ý: Kiểm tra HTTPS công khai tới https://$Domain/api/health chưa thông (có thể do DNS chưa trỏ sang $VpsHost hoặc AWS Security Group chưa mở cổng 443)." -ForegroundColor Yellow
  }
}
finally {
  if ($ArchivePath -and (Test-Path $ArchivePath)) {
    Remove-Item -Force $ArchivePath -ErrorAction SilentlyContinue
  }
  Pop-Location
}
