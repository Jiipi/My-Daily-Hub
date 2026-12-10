import { describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { DEFAULT_STREAM_KIT_CONFIG } from '../src/shared/stream-kit';
import { parseGpuInfo, recommendStreamConfig } from '../src/shared/stream-recommend';
import {
  buildAutoSetupBat,
  buildBackupInstallerBundleZip,
  buildCleanupBat,
  buildConfigZip,
  buildExportCurrentObsBat,
  generateObsConfigFiles
} from '../src/server/domain/obs-kit-builder';
import { buildStoreZip, isValidZipMagicBytes } from '../src/server/domain/zip-builder';

function createTestEnv(): { env: Env; close: () => void } {
  resetSchemaReadyFlagForTests();
  const db = createSqliteDatabase(':memory:');
  return {
    env: {
      DB: db,
      APP_ENV: 'development',
      APP_ACCESS_PIN: '2468',
      PUBLIC_ORIGIN: 'http://localhost:8787'
    },
    close: () => db.close()
  };
}

async function loginAndGetCookie(env: Env): Promise<string> {
  const res = await app.fetch(
    new Request('http://localhost:8787/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' })
    }),
    env
  );
  expect(res.status).toBe(200);
  const rawCookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  expect(rawCookie.length).toBeGreaterThan(5);
  return rawCookie;
}

describe('Trạm Stream Tiệm Net — OBS Generator, ZIP Builder & API', () => {
  it('generates valid OBS config files for YouTube 16:9 and TikTok 9:16 with mic filters and overlays', () => {
    const ytFiles = generateObsConfigFiles({
      ...DEFAULT_STREAM_KIT_CONFIG,
      activePlatform: 'youtube',
      encoder: 'nvenc',
      resolution: '1080p',
      fps: 60,
      videoBitrateKbps: 6500,
      overlays: [
        {
          id: 'ov-1',
          name: 'Alert Box',
          kind: 'alert',
          url: 'https://streamelements.com/overlay/test-alert',
          width: 800,
          height: 450,
          enabled: true
        }
      ],
      updatedAt: new Date().toISOString()
    });

    expect(ytFiles.basicIni).toContain('BaseCX=1920');
    expect(ytFiles.basicIni).toContain('BaseCY=1080');
    expect(ytFiles.basicIni).toContain('VBitrate=6500');
    expect(ytFiles.basicIni).toContain('StreamEncoder=nvenc');
    expect(ytFiles.basicIni).toContain('NVENCPreset2=p5');
    expect(ytFiles.basicIni).toContain('Preset=veryfast');
    expect(ytFiles.basicIni).toContain('StreamAudioEncoder=aac');
    expect(ytFiles.basicIni).toContain('UseAdvanced=true');
    expect(JSON.parse(ytFiles.serviceJson).settings.key).toBe('');

    const ytScene = JSON.parse(ytFiles.sceneCollectionJson) as {
      DesktopAudioDevice1?: { volume: number; mixers: number };
      AuxAudioDevice1?: { mixers: number; filters?: Array<{ id: string; versioned_id: string }> };
      sources: Array<{ id: string; name: string; settings?: { url?: string } }>;
    };
    expect(ytScene.DesktopAudioDevice1?.volume).toBe(0.25);
    expect(ytScene.DesktopAudioDevice1?.mixers).toBe(255);
    expect(ytScene.AuxAudioDevice1?.mixers).toBe(255);
    expect(ytScene.AuxAudioDevice1?.filters?.map((f) => f.versioned_id)).toEqual([
      'noise_suppress_filter_v2',
      'noise_gate_filter',
      'compressor_filter',
      'limiter_filter'
    ]);
    expect(ytScene.AuxAudioDevice1?.filters?.[0]?.id).toBe('noise_suppress_filter');
    // Đảm bảo không bị nhân đôi mic/game audio trong sources gây vọng tiếng
    expect(ytScene.sources.some((s) => s.id === 'wasapi_input_capture' || s.id === 'wasapi_output_capture')).toBe(false);
    const browserSource = ytScene.sources.find((s) => s.id === 'browser_source');
    expect(browserSource?.settings?.url).toBe('https://streamelements.com/overlay/test-alert');

    const ttFiles = generateObsConfigFiles({
      ...DEFAULT_STREAM_KIT_CONFIG,
      activePlatform: 'tiktok',
      encoder: 'x264',
      resolution: '720p',
      fps: 30,
      videoBitrateKbps: 2800,
      updatedAt: new Date().toISOString()
    });
    expect(ttFiles.basicIni).toContain('BaseCX=1080');
    expect(ttFiles.basicIni).toContain('BaseCY=1920');
    expect(ttFiles.basicIni).toContain('OutputCX=720');
    expect(ttFiles.basicIni).toContain('OutputCY=1280');
    expect(ttFiles.basicIni).toContain('StreamEncoder=x264');
  });

  it('builds CRLF Windows scripts and valid Store ZIP bundles', () => {
    const cfg = { ...DEFAULT_STREAM_KIT_CONFIG, updatedAt: new Date().toISOString() };
    const setupBat = buildAutoSetupBat(cfg);
    expect(setupBat).toContain('@echo off\r\n');
    expect(setupBat).toContain('###NHIP_PS1_START###');
    expect(setupBat).toContain('Find-Or-Install-Obs');
    expect(setupBat).toContain('Win32_VideoController');
    expect(setupBat).toContain('Ensure-Skip-FirstRun-Wizard');
    expect(setupBat).toContain('FirstRun=true');
    expect(setupBat).toContain('DON-DEP-KHI-VE.bat');

    const cleanupBat = buildCleanupBat();
    expect(cleanupBat).toContain('taskkill /F /IM obs64.exe');
    expect(cleanupBat).toContain('echo off | clip');

    const exportBat = buildExportCurrentObsBat();
    expect(exportBat).toContain('Compress-Archive');
    expect(exportBat).toContain('service.json');

    const configZip = buildConfigZip(cfg);
    expect(isValidZipMagicBytes(configZip)).toBe(true);
    const zipText = new TextDecoder('latin1').decode(configZip);
    expect(zipText).toContain('1-CAI-DAT-VA-MO-OBS.bat');
    expect(zipText).toContain('basic/profiles/Nhip_YouTube/basic.ini');
    expect(zipText).toContain('basic/scenes/Nhip_YouTube.json');

    const sampleBackup = buildStoreZip([{ name: 'scenes/MyScene.json', data: '{"name":"MyScene"}' }]);
    const bundle = buildBackupInstallerBundleZip({ name: 'Bo OBS Valorant', fileName: 'val.zip' }, sampleBackup);
    expect(isValidZipMagicBytes(bundle)).toBe(true);
    const bundleText = new TextDecoder('latin1').decode(bundle);
    expect(bundleText).toContain('1-BUNG-BACKUP-VA-MO-OBS.bat');
    expect(bundleText).toContain('backup-obs.zip');
  });

  it('supports /api/stream auth gate, config persistence, script/zip downloads and backup CRUD', async () => {
    const { env, close } = createTestEnv();
    try {

    // Unauthenticated blocked
    const unauth = await app.fetch(new Request('http://localhost:8787/api/stream'), env);
    expect(unauth.status).toBe(401);

    const cookie = await loginAndGetCookie(env);
    const headers = { Cookie: cookie };

    // 1. Load default config & empty backups
    const initRes = await app.fetch(new Request('http://localhost:8787/api/stream', { headers }), env);
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      config: { activePlatform: string; videoBitrateKbps: number };
      backups: unknown[];
    };
    expect(initJson.config.activePlatform).toBe('youtube');
    expect(initJson.backups).toEqual([]);

    // 2. Reject unsafe overlay URL
    const badRes = await app.fetch(
      new Request('http://localhost:8787/api/stream/config', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...DEFAULT_STREAM_KIT_CONFIG,
          overlays: [
            {
              id: 'bad',
              name: 'XSS',
              kind: 'custom',
              url: 'javascript:alert(1)',
              width: 400,
              height: 200,
              enabled: true
            }
          ]
        })
      }),
      env
    );
    expect(badRes.status).toBe(400);

    // 3. Save customized config
    const saveRes = await app.fetch(
      new Request('http://localhost:8787/api/stream/config', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...DEFAULT_STREAM_KIT_CONFIG,
          activePlatform: 'facebook',
          videoBitrateKbps: 5500,
          notes: 'Chỉnh mic Windows 85%',
          overlays: [
            {
              id: 'ov-chat',
              name: 'Chat Box',
              kind: 'chat',
              url: 'https://streamelements.com/overlay/chat',
              width: 420,
              height: 600,
              enabled: true
            }
          ]
        })
      }),
      env
    );
    expect(saveRes.status).toBe(200);

    // 4. Download setup .bat & config .zip with query overrides
    const batRes = await app.fetch(
      new Request(
        'http://localhost:8787/api/stream/download/setup-bat?platform=tiktok&resolution=720p&fps=30',
        { headers }
      ),
      env
    );
    expect(batRes.status).toBe(200);
    expect(batRes.headers.get('content-disposition')).toContain('nhip-setup-obs-tiktok-720p30.bat');
    expect(await batRes.text()).toContain('Nhip TikTok 720p30');

    const zipRes = await app.fetch(
      new Request('http://localhost:8787/api/stream/download/config-zip', { headers }),
      env
    );
    expect(zipRes.status).toBe(200);
    const zipBytes = new Uint8Array(await zipRes.arrayBuffer());
    expect(isValidZipMagicBytes(zipBytes)).toBe(true);

    // 5. Reject non-ZIP upload
    const badForm = new FormData();
    badForm.append('file', new File([new TextEncoder().encode('not-a-zip')], 'fake.zip', { type: 'application/zip' }));
    badForm.append('name', 'Fake');
    const badUpload = await app.fetch(
      new Request('http://localhost:8787/api/stream/backups', {
        method: 'POST',
        headers,
        body: badForm
      }),
      env
    );
    expect(badUpload.status).toBe(400);

    // 6. Upload valid ZIP backup -> download bundle & raw -> patch -> delete
    const validZipBytes = buildStoreZip([
      { name: 'basic/scenes/NetCafe.json', data: JSON.stringify({ name: 'NetCafe', sources: [] }) }
    ]);
    const form = new FormData();
    form.append('file', new File([validZipBytes], 'obs-net-backup.zip', { type: 'application/zip' }));
    form.append('name', 'Bộ OBS Valorant');
    form.append('platform', 'youtube');
    form.append('note', 'Cam góc phải');
    form.append('isDefault', 'true');

    const upRes = await app.fetch(
      new Request('http://localhost:8787/api/stream/backups', {
        method: 'POST',
        headers,
        body: form
      }),
      env
    );
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as { backup: { id: string; isDefault: boolean; name: string } };
    expect(upJson.backup.name).toBe('Bộ OBS Valorant');
    expect(upJson.backup.isDefault).toBe(true);

    const bundleRes = await app.fetch(
      new Request(`http://localhost:8787/api/stream/backups/${upJson.backup.id}/download?mode=bundle`, {
        headers
      }),
      env
    );
    expect(bundleRes.status).toBe(200);
    expect(isValidZipMagicBytes(new Uint8Array(await bundleRes.arrayBuffer()))).toBe(true);

    const rawRes = await app.fetch(
      new Request(`http://localhost:8787/api/stream/backups/${upJson.backup.id}/download?mode=raw`, {
        headers
      }),
      env
    );
    expect(rawRes.status).toBe(200);
    expect((await rawRes.arrayBuffer()).byteLength).toBe(validZipBytes.byteLength);

    const delRes = await app.fetch(
      new Request(`http://localhost:8787/api/stream/backups/${upJson.backup.id}`, {
        method: 'DELETE',
        headers
      }),
      env
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { backups: unknown[] };
    expect(delJson.backups).toHaveLength(0);

    // 7. Speed probe endpoint (GET ping + POST upload + >2.5MB rejected)
    const pingRes = await app.fetch(
      new Request('http://localhost:8787/api/stream/speed-probe', { headers }),
      env
    );
    expect(pingRes.status).toBe(200);
    const upProbe = await app.fetch(
      new Request('http://localhost:8787/api/stream/speed-probe', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(64_000)
      }),
      env
    );
    expect(upProbe.status).toBe(200);
    expect(((await upProbe.json()) as { receivedBytes: number }).receivedBytes).toBe(64_000);

    const tooBigProbe = await app.fetch(
      new Request('http://localhost:8787/api/stream/speed-probe', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(2_600_000)
      }),
      env
    );
    expect(tooBigProbe.status).toBe(413);
    } finally {
      close();
    }
  });

  it('recommends optimal OBS config from GPU, CPU, screen and measured upload speed', () => {
    // 1. Strong net-cafe PC (RTX 3060 + 25 Mbps) -> NVENC HEVC 1080p60 6500 kbps + Audio 192 + Lanczos on YouTube
    const rtx = recommendStreamConfig(
      {
        gpuRaw: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
        cpuCores: 12,
        ramGb: 8,
        screenWidth: 1920,
        screenHeight: 1080,
        uploadMbps: 25,
        pingMs: 18
      },
      'youtube'
    );
    expect(rtx.gpu.displayName).toBe('NVIDIA GeForce RTX 3060');
    expect(rtx.encoder).toBe('nvenc_hevc');
    expect(rtx.resolution).toBe('1080p');
    expect(rtx.fps).toBe(60);
    expect(rtx.videoBitrateKbps).toBe(6500);
    expect(rtx.audioBitrateKbps).toBe(192);
    expect(rtx.scaleFilter).toBe('lanczos');
    expect(rtx.overlayFps).toBe(60);

    // 2. Strong PC (RTX 4060) but slow upload (6 Mbps) -> capped cleanly to 720p60 & ~3900 kbps
    const slowNet = recommendStreamConfig(
      {
        gpuRaw: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11, D3D11)',
        cpuCores: 16,
        ramGb: 8,
        screenWidth: 1920,
        screenHeight: 1080,
        uploadMbps: 6,
        pingMs: 25
      },
      'youtube'
    );
    expect(slowNet.encoder).toBe('nvenc_av1');
    expect(slowNet.encoderQuality).toBe('quality');
    expect(slowNet.resolution).toBe('720p');
    expect(slowNet.fps).toBe(60);
    expect(slowNet.videoBitrateKbps).toBeLessThanOrEqual(4000);

    // 3. Very old NVIDIA GTX 750 Ti -> falls back to x264 with warning
    const oldGpu = parseGpuInfo('ANGLE (NVIDIA, NVIDIA GeForce GTX 750 Ti Direct3D11)');
    expect(oldGpu.tier).toBe('very_old_nvidia');
    const oldRec = recommendStreamConfig(
      {
        gpuRaw: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 750 Ti Direct3D11)',
        cpuCores: 4,
        ramGb: 4,
        screenWidth: 1920,
        screenHeight: 1080,
        uploadMbps: 20,
        pingMs: 20
      },
      'facebook'
    );
    expect(oldRec.encoder).toBe('x264');
    expect(oldRec.encoderQuality).toBe('performance');
    expect(oldRec.resolution).toBe('720p');
    expect(oldRec.fps).toBe(30);
    expect(oldRec.warnings.length).toBeGreaterThan(0);

    // 4. AMD Radeon RX 6600 + 9 Mbps on TikTok 9:16 -> AMD AMF hardware encoder 1080p60 4500 kbps
    const amdTikTok = recommendStreamConfig(
      {
        gpuRaw: 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11)',
        cpuCores: 12,
        ramGb: 8,
        screenWidth: 1920,
        screenHeight: 1080,
        uploadMbps: 9,
        pingMs: 20
      },
      'tiktok'
    );
    expect(amdTikTok.encoder).toBe('amd');
    expect(amdTikTok.encoderQuality).toBe('quality');
    expect(amdTikTok.resolution).toBe('1080p');
    expect(amdTikTok.fps).toBe(60);
    expect(amdTikTok.videoBitrateKbps).toBe(4500);

    // 5. RTX 4070 + 4K monitor + 55 Mbps on YouTube -> AV1 + 4K60 + p6 + Lanczos + Audio 192 + Overlay 60
    const yt4kRec = recommendStreamConfig(
      {
        gpuRaw: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)',
        cpuCores: 16,
        ramGb: 8,
        screenWidth: 3840,
        screenHeight: 2160,
        uploadMbps: 55,
        pingMs: 12
      },
      'youtube'
    );
    expect(yt4kRec.encoder).toBe('nvenc_av1');
    expect(yt4kRec.encoderQuality).toBe('quality');
    expect(yt4kRec.scaleFilter).toBe('lanczos');
    expect(yt4kRec.resolution).toBe('2160p');
    expect(yt4kRec.fps).toBe(60);
    expect(yt4kRec.videoBitrateKbps).toBe(28000);
    expect(yt4kRec.audioBitrateKbps).toBe(192);
    expect(yt4kRec.overlayFps).toBe(60);

    // 6. Generate 4K 2160p60 AV1 OBS config + verify Lanczos, p6, ProcessPriority & FB H.264 guard
    const yt4k = generateObsConfigFiles({
      ...DEFAULT_STREAM_KIT_CONFIG,
      activePlatform: 'youtube',
      encoder: 'nvenc_av1',
      encoderQuality: 'quality',
      scaleFilter: 'lanczos',
      overlayFps: 60,
      highPriority: true,
      resolution: '2160p',
      fps: 60,
      videoBitrateKbps: 28000,
      audioBitrateKbps: 192,
      updatedAt: new Date().toISOString()
    });
    expect(yt4k.basicIni).toContain('BaseCX=3840');
    expect(yt4k.basicIni).toContain('BaseCY=2160');
    expect(yt4k.basicIni).toContain('ScaleType=lanczos');
    expect(yt4k.basicIni).toContain('StreamEncoder=nvenc_av1');
    expect(yt4k.basicIni).toContain('NVENCPreset2=p6');
    expect(yt4k.basicIni).toContain('ABitrate=192');
    expect(yt4k.basicIni).toContain('VBitrate=28000');

    // Facebook forces AV1 back to H.264 NVENC safely
    const fbGuard = generateObsConfigFiles({
      ...DEFAULT_STREAM_KIT_CONFIG,
      activePlatform: 'facebook',
      encoder: 'nvenc_av1',
      updatedAt: new Date().toISOString()
    });
    expect(fbGuard.basicIni).toContain('StreamEncoder=nvenc\r\n');
  });
});
