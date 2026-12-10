import {
  getCanvasDimensions,
  STREAM_PLATFORM_META
} from '../../shared/stream-kit';
import type { StreamKitConfig, StreamObsBackup, StreamPlatform } from '../../shared/types';
import { buildStoreZip } from './zip-builder';

export interface GeneratedObsFiles {
  profileSlug: string;
  profileDisplayName: string;
  collectionSlug: string;
  collectionDisplayName: string;
  basicIni: string;
  streamEncoderJson: string;
  serviceJson: string;
  sceneCollectionJson: string;
}

function toCrlf(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function platformSlug(platform: StreamPlatform): string {
  if (platform === 'youtube') return 'YouTube';
  if (platform === 'facebook') return 'Facebook';
  return 'TikTok';
}

function buildMicFilters(config: StreamKitConfig): Array<Record<string, unknown>> {
  const filters: Array<Record<string, unknown>> = [];
  if (config.micFilters.rnnoise) {
    filters.push({
      id: 'noise_suppress_filter_v2',
      versioned_id: 'noise_suppress_filter_v2',
      name: 'Khu on AI (RNNoise - Quan net)',
      enabled: true,
      settings: { method: 'rnnoise' }
    });
  }
  if (config.micFilters.noiseGate) {
    filters.push({
      id: 'noise_gate_filter',
      versioned_id: 'noise_gate_filter',
      name: 'Noise Gate (Chan ban phim co)',
      enabled: true,
      settings: {
        close_threshold: -42.0,
        open_threshold: -34.0,
        attack_time: 25,
        hold_time: 200,
        release_time: 150
      }
    });
  }
  if (config.micFilters.compressor) {
    filters.push({
      id: 'compressor_filter',
      versioned_id: 'compressor_filter',
      name: 'Compressor (Giu giong deu)',
      enabled: true,
      settings: {
        ratio: 4.0,
        threshold: -18.0,
        attack_time: 6,
        release_time: 60,
        output_gain: 2.0
      }
    });
  }
  if (config.micFilters.limiter) {
    filters.push({
      id: 'limiter_filter',
      versioned_id: 'limiter_filter',
      name: 'Limiter (Chong vo tieng)',
      enabled: true,
      settings: {
        threshold: -1.5,
        release_time: 60
      }
    });
  }
  return filters;
}

export function generateObsConfigFiles(config: StreamKitConfig): GeneratedObsFiles {
  const pSlug = platformSlug(config.activePlatform);
  const profileSlug = `Nhip_${pSlug}`;
  const profileDisplayName = `Nhip ${pSlug} ${config.resolution}${config.fps}`;
  const collectionSlug = `Nhip_${pSlug}`;
  const collectionDisplayName = `Nhip ${pSlug} Scenes`;
  const dims = getCanvasDimensions(config.activePlatform, config.resolution);
  const isVertical = config.activePlatform === 'tiktok';
  const meta = STREAM_PLATFORM_META[config.activePlatform];

  const simpleEncoder = config.encoder === 'nvenc' ? 'nvenc' : 'x264';
  const advEncoder = config.encoder === 'nvenc' ? 'obs_nvenc_h264_tex' : 'obs_x264';

  const basicIni = toCrlf(
    [
      '[General]',
      `Name=${profileDisplayName}`,
      '',
      '[Video]',
      `BaseCX=${dims.baseWidth}`,
      `BaseCY=${dims.baseHeight}`,
      `OutputCX=${dims.outputWidth}`,
      `OutputCY=${dims.outputHeight}`,
      'FPSType=0',
      `FPSCommon=${config.fps}`,
      'ScaleType=bicubic',
      'ColorFormat=NV12',
      'ColorSpace=709',
      'ColorRange=Partial',
      '',
      '[Audio]',
      'SampleRate=48000',
      'ChannelSetup=Stereo',
      '',
      '[Output]',
      'Mode=Simple',
      '',
      '[SimpleOutput]',
      `VBitrate=${config.videoBitrateKbps}`,
      `ABitrate=${config.audioBitrateKbps}`,
      `StreamEncoder=${simpleEncoder}`,
      'Preset=quality',
      'UseAdvanced=false',
      'RecQuality=Stream',
      'RecFormat2=mkv',
      '',
      '[AdvOut]',
      'TrackIndex=1',
      `Encoder=${advEncoder}`,
      'ApplyServiceSettings=true',
      ''
    ].join('\n')
  );

  const streamEncoderJson = JSON.stringify(
    config.encoder === 'nvenc'
      ? {
          bitrate: config.videoBitrateKbps,
          keyint_sec: 2,
          preset: 'p5',
          profile: 'high',
          rate_control: 'CBR',
          lookahead: false,
          psycho_aq: true
        }
      : {
          bitrate: config.videoBitrateKbps,
          keyint_sec: 2,
          preset: 'veryfast',
          profile: 'high',
          rate_control: 'CBR'
        },
    null,
    2
  );

  // Never embed secret Stream Key — user pastes it directly into OBS for net-cafe security
  const serviceObj =
    config.activePlatform === 'tiktok'
      ? {
          type: 'rtmp_custom',
          settings: {
            server: config.customRtmpServer.trim(),
            key: '',
            use_auth: false
          }
        }
      : {
          type: 'rtmp_common',
          settings: {
            service: meta.rtmpServiceName,
            server: meta.defaultRtmpServer,
            key: ''
          }
        };
  const serviceJson = JSON.stringify(serviceObj, null, 2);

  // Build real OBS Scene Collection JSON
  const activeOverlays = config.overlays.filter((ov) => ov.enabled);
  const sources: Array<Record<string, unknown>> = [];

  // Audio sources
  sources.push({
    id: 'wasapi_input_capture',
    versioned_id: 'wasapi_input_capture',
    name: 'Mic Quan Net',
    volume: 1.0,
    muted: false,
    settings: { device_id: 'default' },
    filters: buildMicFilters(config)
  });

  sources.push({
    id: 'wasapi_output_capture',
    versioned_id: 'wasapi_output_capture',
    name: 'Am thanh Game / Desktop',
    volume: 0.25,
    muted: false,
    settings: { device_id: 'default' },
    filters: []
  });

  // Video capture sources
  sources.push({
    id: 'game_capture',
    versioned_id: 'game_capture',
    name: 'Game Capture (Tu bat Game)',
    settings: {
      capture_mode: 'any_fullscreen',
      capture_cursor: true,
      allow_transparency: false
    }
  });

  sources.push({
    id: 'monitor_capture',
    versioned_id: 'monitor_capture',
    name: 'Man hinh (Du phong)',
    settings: { capture_cursor: true }
  });

  sources.push({
    id: 'dshow_input',
    versioned_id: 'dshow_input',
    name: 'Webcam',
    settings: {}
  });

  // Clean backdrop + title text sources for Starting / BRB
  sources.push({
    id: 'color_source_v3',
    versioned_id: 'color_source_v3',
    name: 'Nen Cho Live',
    settings: {
      color: 4279901214, // #1E1E1E dark charcoal
      width: dims.baseWidth,
      height: dims.baseHeight
    }
  });

  sources.push({
    id: 'text_gdiplus_v3',
    versioned_id: 'text_gdiplus_v3',
    name: 'Chu Sap Len Song',
    settings: {
      text: 'SAP LEN SONG — CHO MOT XUI NHE!',
      align: 'center',
      valign: 'center',
      font: { face: 'Segoe UI', size: isVertical ? 54 : 68, style: 'Bold' }
    }
  });

  sources.push({
    id: 'text_gdiplus_v3',
    versioned_id: 'text_gdiplus_v3',
    name: 'Chu Tam Nghi',
    settings: {
      text: 'TAM NGHI VAI PHUT — QUAY LAI NGAY!',
      align: 'center',
      valign: 'center',
      font: { face: 'Segoe UI', size: isVertical ? 54 : 68, style: 'Bold' }
    }
  });

  // User overlays (Browser Sources)
  for (const ov of activeOverlays) {
    sources.push({
      id: 'browser_source',
      versioned_id: 'browser_source',
      name: `Overlay - ${ov.name}`,
      settings: {
        url: ov.url,
        width: ov.width,
        height: ov.height,
        fps: 30,
        reroute_audio: false,
        shutdown: true,
        restart_when_active: false
      }
    });
  }

  let nextItemId = 1;
  const makeItem = (
    name: string,
    opts: {
      x?: number;
      y?: number;
      boundsX?: number;
      boundsY?: number;
      boundsType?: number;
      visible?: boolean;
    } = {}
  ) => ({
    id: nextItemId++,
    name,
    visible: opts.visible ?? true,
    locked: false,
    pos: { x: opts.x ?? 0, y: opts.y ?? 0 },
    rot: 0,
    scale: { x: 1, y: 1 },
    align: 5,
    bounds_type: opts.boundsType ?? (opts.boundsX ? 2 : 0),
    bounds_align: 0,
    bounds: { x: opts.boundsX ?? 0, y: opts.boundsY ?? 0 }
  });

  const buildOverlayItems = () =>
    activeOverlays.map((ov, idx) => {
      if (ov.kind === 'chat') {
        return makeItem(`Overlay - ${ov.name}`, {
          x: isVertical ? 32 : dims.baseWidth - Math.min(ov.width, 440) - 24,
          y: isVertical ? Math.round(dims.baseHeight * 0.56) : 24
        });
      }
      if (ov.kind === 'donate') {
        return makeItem(`Overlay - ${ov.name}`, {
          x: 24,
          y: isVertical ? Math.round(dims.baseHeight * 0.78) : dims.baseHeight - Math.min(ov.height, 260) - 24
        });
      }
      return makeItem(`Overlay - ${ov.name}`, {
        x: Math.max(0, Math.round((dims.baseWidth - ov.width) / 2)),
        y: isVertical ? 80 + idx * 40 : 24 + idx * 30
      });
    });

  const sceneOrder: Array<{ name: string }> = [];

  if (config.scenes.startingSoon) {
    const name = '1. Sap len song';
    sceneOrder.push({ name });
    sources.push({
      id: 'scene',
      versioned_id: 'scene',
      name,
      settings: {
        id_counter: 50,
        items: [
          makeItem('Nen Cho Live', { boundsX: dims.baseWidth, boundsY: dims.baseHeight }),
          makeItem('Chu Sap Len Song', {
            x: Math.round(dims.baseWidth * 0.1),
            y: Math.round(dims.baseHeight * 0.44)
          }),
          makeItem('Am thanh Game / Desktop'),
          ...buildOverlayItems()
        ]
      }
    });
  }

  // Always include Gameplay + Cam as primary fallback if user unchecked all
  if (
    config.scenes.gameplayCam ||
    (!config.scenes.startingSoon && !config.scenes.justChatting && !config.scenes.beRightBack)
  ) {
    const name = '2. Choi Game + Cam';
    sceneOrder.push({ name });
    const camBox = isVertical
      ? { x: 0, y: 0, boundsX: dims.baseWidth, boundsY: Math.round(dims.baseHeight * 0.36) }
      : {
          x: dims.baseWidth - 416,
          y: dims.baseHeight - 252,
          boundsX: 392,
          boundsY: 220
        };
    const gameBox = isVertical
      ? { x: 0, y: Math.round(dims.baseHeight * 0.36), boundsX: dims.baseWidth, boundsY: Math.round(dims.baseHeight * 0.64) }
      : { x: 0, y: 0, boundsX: dims.baseWidth, boundsY: dims.baseHeight };

    sources.push({
      id: 'scene',
      versioned_id: 'scene',
      name,
      settings: {
        id_counter: 100,
        items: [
          makeItem('Man hinh (Du phong)', { ...gameBox, visible: false }),
          makeItem('Game Capture (Tu bat Game)', gameBox),
          makeItem('Webcam', camBox),
          makeItem('Mic Quan Net'),
          makeItem('Am thanh Game / Desktop'),
          ...buildOverlayItems()
        ]
      }
    });
  }

  if (config.scenes.justChatting) {
    const name = '3. Tro chuyen (Full Cam)';
    sceneOrder.push({ name });
    sources.push({
      id: 'scene',
      versioned_id: 'scene',
      name,
      settings: {
        id_counter: 150,
        items: [
          makeItem('Webcam', { boundsX: dims.baseWidth, boundsY: dims.baseHeight }),
          makeItem('Mic Quan Net'),
          makeItem('Am thanh Game / Desktop'),
          ...buildOverlayItems()
        ]
      }
    });
  }

  if (config.scenes.beRightBack) {
    const name = '4. Tam nghi';
    sceneOrder.push({ name });
    sources.push({
      id: 'scene',
      versioned_id: 'scene',
      name,
      settings: {
        id_counter: 200,
        items: [
          makeItem('Nen Cho Live', { boundsX: dims.baseWidth, boundsY: dims.baseHeight }),
          makeItem('Chu Tam Nghi', {
            x: Math.round(dims.baseWidth * 0.1),
            y: Math.round(dims.baseHeight * 0.44)
          }),
          makeItem('Am thanh Game / Desktop')
        ]
      }
    });
  }

  const defaultScene =
    sceneOrder.find((s) => s.name.includes('Choi Game'))?.name ?? sceneOrder[0]?.name ?? '2. Choi Game + Cam';

  const sceneCollectionObj = {
    current_scene: defaultScene,
    current_program_scene: defaultScene,
    current_transition: 'Fade',
    transition_duration: 300,
    name: collectionDisplayName,
    scene_order: sceneOrder,
    sources
  };

  return {
    profileSlug,
    profileDisplayName,
    collectionSlug,
    collectionDisplayName,
    basicIni,
    streamEncoderJson,
    serviceJson,
    sceneCollectionJson: JSON.stringify(sceneCollectionObj, null, 2)
  };
}

function wrapPowerShellAsBat(psBody: string): string {
  const header = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    'set "NHIP_SELF=%~f0"',
    'set "NHIP_DIR=%~dp0"',
    'set "NHIP_PS1=%TEMP%\\nhip-stream-%RANDOM%-%RANDOM%.ps1"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$raw = Get-Content -LiteralPath $env:NHIP_SELF -Raw -Encoding UTF8; $marker = \'###NHIP_PS1_START###\'; $idx = $raw.IndexOf($marker); if ($idx -lt 0) { exit 1 }; [IO.File]::WriteAllText($env:NHIP_PS1, $raw.Substring($idx + $marker.Length), [Text.UTF8Encoding]::new($false))"',
    'if errorlevel 1 (',
    '  echo [!] Khong khoi chay duoc PowerShell tren may nay.',
    '  pause',
    '  exit /b 1',
    ')',
    'powershell -NoProfile -ExecutionPolicy Bypass -File "%NHIP_PS1%"',
    'set "NHIP_RC=%ERRORLEVEL%"',
    'del /f /q "%NHIP_PS1%" >nul 2>&1',
    'if not "%NHIP_RC%"=="0" (',
    '  echo.',
    '  echo [!] Script dung voi ma loi %NHIP_RC%. Nhan phim bat ky de dong...',
    '  pause >nul',
    ')',
    'exit /b %NHIP_RC%',
    '###NHIP_PS1_START###'
  ].join('\n');

  return toCrlf(`${header}\n${psBody.trim()}\n`);
}

const SHARED_PS_FIND_OR_INSTALL_OBS = `
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Find-Or-Install-Obs {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $portableDir = Join-Path $desktop 'OBS-Nhip'
  $portableExe = Join-Path $portableDir 'bin\\64bit\\obs64.exe'

  # 1. Kiem tra OBS co san tren may tiem net
  $existingCandidates = @(
    $portableExe,
    'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe',
    'C:\\Program Files (x86)\\obs-studio\\bin\\64bit\\obs64.exe',
    'D:\\OBS-Nhip\\bin\\64bit\\obs64.exe',
    'D:\\obs-studio\\bin\\64bit\\obs64.exe'
  )
  foreach ($exe in $existingCandidates) {
    if (Test-Path -LiteralPath $exe) {
      $isPortable = ($exe -eq $portableExe) -or (Test-Path -LiteralPath (Join-Path (Split-Path (Split-Path (Split-Path $exe))) 'portable_mode.txt'))
      $rootDir = Split-Path (Split-Path (Split-Path $exe))
      $basicDir = if ($isPortable) {
        Join-Path $rootDir 'config\\obs-studio\\basic'
      } else {
        Join-Path $env:APPDATA 'obs-studio\\basic'
      }
      Write-Host "[OK] Tim thay OBS co san: $exe" -ForegroundColor Green
      return @{ Exe = $exe; RootDir = $rootDir; BasicDir = $basicDir; IsPortable = $isPortable }
    }
  }

  # 2. Chua co OBS -> Tai ban OBS Studio Portable chinh chu (khong can quyen Admin)
  Write-Host "[1/3] May chua co OBS. Dang lay link OBS Studio Portable chinh chu tu GitHub..." -ForegroundColor Cyan
  $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/obsproject/obs-studio/releases/latest' -Headers @{ 'User-Agent' = 'Nhip-Stream-Kit' }
  $asset = $rel.assets | Where-Object { $_.name -match 'Windows-(x64|64bit).*\\.zip$' -and $_.name -notmatch 'pdb|symbols' } | Select-Object -First 1
  if (-not $asset) {
    throw 'Khong tim thay goi OBS Windows x64 Portable tren GitHub Releases.'
  }

  $zipPath = Join-Path $env:TEMP $asset.name
  Write-Host "[2/3] Dang tai $($asset.name) (~$([Math]::Round($asset.size / 1MB, 1)) MB)..." -ForegroundColor Cyan
  if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    & curl.exe -L --fail --progress-bar -o $zipPath $asset.browser_download_url
    if ($LASTEXITCODE -ne 0) { throw "Tai OBS that bai (curl exit $LASTEXITCODE)." }
  } else {
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing
  }

  Write-Host "[3/3] Dang giai nen vao $portableDir..." -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $portableDir | Out-Null
  if (Get-Command tar.exe -ErrorAction SilentlyContinue) {
    & tar.exe -xf $zipPath -C $portableDir
    if ($LASTEXITCODE -ne 0) { Expand-Archive -LiteralPath $zipPath -DestinationPath $portableDir -Force }
  } else {
    Expand-Archive -LiteralPath $zipPath -DestinationPath $portableDir -Force
  }
  Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue

  # Bat che do Portable
  Set-Content -LiteralPath (Join-Path $portableDir 'portable_mode.txt') -Value 'portable' -Encoding ASCII
  $basicDir = Join-Path $portableDir 'config\\obs-studio\\basic'
  return @{ Exe = $portableExe; RootDir = $portableDir; BasicDir = $basicDir; IsPortable = $true }
}

function Write-Cleanup-Script {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $cleanupPath = Join-Path $desktop 'DON-DEP-KHI-VE.bat'
  $cleanupContent = @'
@echo off
chcp 65001 >nul
echo ============================================
echo   DON DEP DAU VET STREAM TRUOC KHI TRA MAY
echo ============================================
taskkill /F /IM obs64.exe >nul 2>&1
timeout /t 1 /nobreak >nul
if exist "%USERPROFILE%\\Desktop\\OBS-Nhip" rmdir /S /Q "%USERPROFILE%\\Desktop\\OBS-Nhip"
if exist "%USERPROFILE%\\Desktop\\Mo-OBS-Nhip.lnk" del /F /Q "%USERPROFILE%\\Desktop\\Mo-OBS-Nhip.lnk"
for /D %%D in ("%APPDATA%\\obs-studio\\basic\\profiles\\Nhip_*") do rmdir /S /Q "%%~fD"
for %%F in ("%APPDATA%\\obs-studio\\basic\\scenes\\Nhip_*") do del /F /Q "%%~fF"
cmd /c "echo off | clip"
echo.
echo [OK] Da dong OBS, xoa thu muc OBS-Nhip, profile Nhip va lam sach Clipboard!
echo [!] Nho dang xuat trinh duyet (YouTube / Facebook / TikTok / Nhip) truoc khi ve.
echo.
pause
'@
  [IO.File]::WriteAllText($cleanupPath, $cleanupContent, [Text.UTF8Encoding]::new($false))
  Write-Host "[OK] Da tao san nut don may tren Desktop: DON-DEP-KHI-VE.bat" -ForegroundColor Yellow
}
`;

export function buildAutoSetupBat(config: StreamKitConfig): string {
  const files = generateObsConfigFiles(config);
  const b64Basic = toBase64Utf8(files.basicIni);
  const b64Encoder = toBase64Utf8(files.streamEncoderJson);
  const b64Service = toBase64Utf8(files.serviceJson);
  const b64Scene = toBase64Utf8(files.sceneCollectionJson);

  const ps = `
${SHARED_PS_FIND_OR_INSTALL_OBS}

Write-Host '==================================================' -ForegroundColor Cyan
Write-Host '   NHIP - SETUP OBS NHANH CHO TIEM NET' -ForegroundColor Cyan
Write-Host '   Ho so: ${files.profileDisplayName}' -ForegroundColor Cyan
Write-Host '==================================================' -ForegroundColor Cyan

$obs = Find-Or-Install-Obs
$profileDir = Join-Path $obs.BasicDir 'profiles\\${files.profileSlug}'
$scenesDir = Join-Path $obs.BasicDir 'scenes'
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
New-Item -ItemType Directory -Force -Path $scenesDir | Out-Null

function Write-B64([string]$path, [string]$b64) {
  $bytes = [Convert]::FromBase64String($b64)
  [IO.File]::WriteAllBytes($path, $bytes)
}

Write-B64 (Join-Path $profileDir 'basic.ini') '${b64Basic}'
Write-B64 (Join-Path $profileDir 'streamEncoder.json') '${b64Encoder}'
Write-B64 (Join-Path $profileDir 'service.json') '${b64Service}'
Write-B64 (Join-Path $scenesDir '${files.collectionSlug}.json') '${b64Scene}'

# Lop bao ve kep: neu goi chon NVENC nhung may tiem net khong co card NVIDIA -> tu lui ve x264 tranh loi NVENC
try {
  $basicPath = Join-Path $profileDir 'basic.ini'
  $iniText = Get-Content -LiteralPath $basicPath -Raw -Encoding UTF8
  if ($iniText -match 'StreamEncoder=nvenc') {
    $gpus = @(Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop | Select-Object -ExpandProperty Name)
    $hasNvidia = ($gpus | Where-Object { $_ -match 'NVIDIA' }).Count -gt 0
    if ($gpus.Count -gt 0 -and -not $hasNvidia) {
      $iniText = $iniText -replace 'StreamEncoder=nvenc', 'StreamEncoder=x264' -replace 'Encoder=obs_nvenc_h264_tex', 'Encoder=obs_x264'
      [IO.File]::WriteAllText($basicPath, $iniText, [Text.UTF8Encoding]::new($false))
      Write-Host '[!] May khong co card NVIDIA -> da tu chuyen Encoder sang CPU x264 de tranh loi NVENC.' -ForegroundColor Yellow
    }
  }
} catch {}

Write-Host "[OK] Da ghi Profile '${files.profileDisplayName}' va Scene '${files.collectionDisplayName}'" -ForegroundColor Green
Write-Cleanup-Script

$obsWorkDir = Split-Path $obs.Exe
$argsList = @('--profile', '${files.profileDisplayName}', '--collection', '${files.collectionDisplayName}', '--disable-updater')
if ($obs.IsPortable) { $argsList += '--portable' }

Write-Host '[OK] Dang mo OBS Studio...' -ForegroundColor Green
Start-Process -FilePath $obs.Exe -WorkingDirectory $obsWorkDir -ArgumentList $argsList

Write-Host ''
Write-Host 'XONG! Vao OBS -> Settings -> Stream -> Dan Stream Key roi kiem tra Mic/Cam la len song.' -ForegroundColor Green
Start-Sleep -Seconds 3
`;

  return wrapPowerShellAsBat(ps);
}

export function buildCleanupBat(): string {
  return toCrlf(
    [
      '@echo off',
      'chcp 65001 >nul',
      'echo ============================================',
      'echo   DON DEP DAU VET STREAM TRUOC KHI TRA MAY',
      'echo ============================================',
      'taskkill /F /IM obs64.exe >nul 2>&1',
      'timeout /t 1 /nobreak >nul',
      'if exist "%USERPROFILE%\\Desktop\\OBS-Nhip" rmdir /S /Q "%USERPROFILE%\\Desktop\\OBS-Nhip"',
      'if exist "%USERPROFILE%\\Desktop\\Mo-OBS-Nhip.lnk" del /F /Q "%USERPROFILE%\\Desktop\\Mo-OBS-Nhip.lnk"',
      'for /D %%D in ("%APPDATA%\\obs-studio\\basic\\profiles\\Nhip_*") do rmdir /S /Q "%%~fD"',
      'for %%F in ("%APPDATA%\\obs-studio\\basic\\scenes\\Nhip_*") do del /F /Q "%%~fF"',
      'cmd /c "echo off | clip"',
      'echo.',
      'echo [OK] Da dong OBS, xoa thu muc OBS-Nhip, profile Nhip va lam sach Clipboard!',
      'echo [!] Nho dang xuat trinh duyet (YouTube / Facebook / TikTok / Nhip) truoc khi ve.',
      'echo.',
      'pause',
      ''
    ].join('\n')
  );
}

export function buildExportCurrentObsBat(): string {
  const ps = `
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$candidates = @(
  (Join-Path $desktop 'OBS-Nhip\\config\\obs-studio\\basic'),
  (Join-Path $env:APPDATA 'obs-studio\\basic')
)
$basicDir = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $basicDir) {
  throw 'Khong tim thay thu muc cau hinh OBS (Desktop\\OBS-Nhip hoac %APPDATA%\\obs-studio\\basic).'
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$stageDir = Join-Path $env:TEMP "nhip-obs-export-$stamp"
$outZip = Join-Path $desktop "obs-backup-$stamp.zip"
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

foreach ($sub in @('profiles', 'scenes')) {
  $src = Join-Path $basicDir $sub
  if (Test-Path -LiteralPath $src) {
    Copy-Item -LiteralPath $src -Destination (Join-Path $stageDir $sub) -Recurse -Force
  }
}

# Xoa stream key trong service.json truoc khi dong goi de tranh luu key bi mat
Get-ChildItem -Path $stageDir -Filter 'service.json' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    $j = Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($j.settings -and ($null -ne $j.settings.key)) {
      $j.settings.key = ''
      [IO.File]::WriteAllText($_.FullName, ($j | ConvertTo-Json -Depth 10), [Text.UTF8Encoding]::new($false))
    }
  } catch {}
}

if (Test-Path -LiteralPath $outZip) { Remove-Item -LiteralPath $outZip -Force }
Compress-Archive -Path (Join-Path $stageDir '*') -DestinationPath $outZip -Force
Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue

$sizeKb = [Math]::Round((Get-Item -LiteralPath $outZip).Length / 1KB, 1)
Write-Host "[OK] Da tao goi backup gon nhe: $outZip ($sizeKb KB)" -ForegroundColor Green
Write-Host 'Hay mo Nhip -> Stream -> Kho Backup OBS va tai file .zip nay len!' -ForegroundColor Cyan
pause
`;
  return wrapPowerShellAsBat(ps);
}

export function buildConfigZip(config: StreamKitConfig): Uint8Array {
  const files = generateObsConfigFiles(config);
  const setupBat = buildAutoSetupBat(config);
  const cleanupBat = buildCleanupBat();
  const readme = toCrlf(
    [
      'NHIP — BO CAU HINH OBS TIEM NET',
      '================================',
      `Ho so: ${files.profileDisplayName}`,
      `Scene: ${files.collectionDisplayName}`,
      '',
      'CACH 1 (NHANH NHAT — 1 CHAM):',
      '  Giai nen file zip nay, bam dup vao file "1-CAI-DAT-VA-MO-OBS.bat".',
      '  Script tu kiem tra hoac tai OBS Portable (khong can Admin) va mo san bo cau hinh.',
      '',
      'CACH 2 (NHAP TAY NEU QUAN CHAN FILE .BAT):',
      `  - Trong OBS -> Profile -> Import -> chon thu muc "basic\\profiles\\${files.profileSlug}"`,
      `  - Trong OBS -> Scene Collection -> Import -> chon file "basic\\scenes\\${files.collectionSlug}.json"`,
      '',
      'SAU KHI STREAM XONG:',
      '  Bam dup "2-DON-DEP-KHI-VE.bat" va dang xuat trinh duyet truoc khi tra may.',
      ''
    ].join('\n')
  );

  return buildStoreZip([
    { name: '1-CAI-DAT-VA-MO-OBS.bat', data: setupBat },
    { name: '2-DON-DEP-KHI-VE.bat', data: cleanupBat },
    { name: 'README-HUONG-DAN.txt', data: readme },
    { name: `basic/profiles/${files.profileSlug}/basic.ini`, data: files.basicIni },
    { name: `basic/profiles/${files.profileSlug}/streamEncoder.json`, data: files.streamEncoderJson },
    { name: `basic/profiles/${files.profileSlug}/service.json`, data: files.serviceJson },
    { name: `basic/scenes/${files.collectionSlug}.json`, data: files.sceneCollectionJson }
  ]);
}

export function buildBackupInstallerBundleZip(
  backup: Pick<StreamObsBackup, 'name' | 'fileName'>,
  rawBackupZipBytes: Uint8Array
): Uint8Array {
  const safeLabel = backup.name.replace(/['"`$]/g, '').slice(0, 60) || 'Backup OBS';
  const ps = `
${SHARED_PS_FIND_OR_INSTALL_OBS}

Write-Host '==================================================' -ForegroundColor Cyan
Write-Host '   NHIP - BUNG GOI BACKUP OBS CA NHAN' -ForegroundColor Cyan
Write-Host '   Goi: ${safeLabel}' -ForegroundColor Cyan
Write-Host '==================================================' -ForegroundColor Cyan

$scriptDir = $env:NHIP_DIR
$backupZip = Join-Path $scriptDir 'backup-obs.zip'
if (-not (Test-Path -LiteralPath $backupZip)) {
  throw 'Khong tim thay file backup-obs.zip cung thu muc. Hay giai nen tron goi zip truoc khi chay!'
}

$obs = Find-Or-Install-Obs
New-Item -ItemType Directory -Force -Path $obs.BasicDir | Out-Null

$tmpExtract = Join-Path $env:TEMP ("nhip-obs-restore-" + (Get-Random))
New-Item -ItemType Directory -Force -Path $tmpExtract | Out-Null
Expand-Archive -LiteralPath $backupZip -DestinationPath $tmpExtract -Force

# Tu dong nhan dien cau truc ben trong file zip backup (co thu muc basic/ hay profiles/+scenes/ truc tiep)
$srcBasic = $tmpExtract
if (Test-Path -LiteralPath (Join-Path $tmpExtract 'basic')) {
  $srcBasic = Join-Path $tmpExtract 'basic'
} elseif (Test-Path -LiteralPath (Join-Path $tmpExtract 'obs-studio\\basic')) {
  $srcBasic = Join-Path $tmpExtract 'obs-studio\\basic'
}

foreach ($sub in @('profiles', 'scenes')) {
  $from = Join-Path $srcBasic $sub
  if (Test-Path -LiteralPath $from) {
    $to = Join-Path $obs.BasicDir $sub
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    Copy-Item -Path (Join-Path $from '*') -Destination $to -Recurse -Force
    Write-Host "[OK] Da bung thu muc $sub" -ForegroundColor Green
  }
}

# Neu file zip chi chua truc tiep cac file .json scene
$rootJsons = Get-ChildItem -Path $tmpExtract -Filter '*.json' -File -ErrorAction SilentlyContinue
if ($rootJsons.Count -gt 0 -and -not (Test-Path -LiteralPath (Join-Path $srcBasic 'scenes'))) {
  $scenesTo = Join-Path $obs.BasicDir 'scenes'
  New-Item -ItemType Directory -Force -Path $scenesTo | Out-Null
  foreach ($f in $rootJsons) { Copy-Item -LiteralPath $f.FullName -Destination $scenesTo -Force }
  Write-Host "[OK] Da bung $($rootJsons.Count) file scene .json" -ForegroundColor Green
}

Remove-Item -LiteralPath $tmpExtract -Recurse -Force -ErrorAction SilentlyContinue
Write-Cleanup-Script

$obsWorkDir = Split-Path $obs.Exe
$argsList = @('--disable-updater')
if ($obs.IsPortable) { $argsList += '--portable' }

Write-Host '[OK] Dang mo OBS Studio...' -ForegroundColor Green
Start-Process -FilePath $obs.Exe -WorkingDirectory $obsWorkDir -ArgumentList $argsList
Start-Sleep -Seconds 3
`;

  const installerBat = wrapPowerShellAsBat(ps);
  const cleanupBat = buildCleanupBat();
  const readme = toCrlf(
    [
      'NHIP — BO CAI DAT TU BACKUP OBS CA NHAN',
      '=======================================',
      `Goi backup: ${safeLabel}`,
      '',
      'HUONG DAN:',
      '  1. Giai nen tron file zip nay ra mot thu muc (vi du tren Desktop).',
      '  2. Bam dup "1-BUNG-BACKUP-VA-MO-OBS.bat" — tu tai/tim OBS va bung nguyen bo profile + scene.',
      '  3. Truoc khi tra may, bam dup "2-DON-DEP-KHI-VE.bat".',
      ''
    ].join('\n')
  );

  return buildStoreZip([
    { name: '1-BUNG-BACKUP-VA-MO-OBS.bat', data: installerBat },
    { name: '2-DON-DEP-KHI-VE.bat', data: cleanupBat },
    { name: 'README-HUONG-DAN.txt', data: readme },
    { name: 'backup-obs.zip', data: rawBackupZipBytes }
  ]);
}
