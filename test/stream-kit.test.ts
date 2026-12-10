import { describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { DEFAULT_STREAM_KIT_CONFIG } from '../src/shared/stream-kit';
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
    expect(JSON.parse(ytFiles.serviceJson).settings.key).toBe('');

    const ytScene = JSON.parse(ytFiles.sceneCollectionJson) as {
      sources: Array<{ id: string; name: string; filters?: Array<{ id: string }>; settings?: { url?: string } }>;
    };
    const mic = ytScene.sources.find((s) => s.id === 'wasapi_input_capture');
    expect(mic?.filters?.map((f) => f.id)).toEqual([
      'noise_suppress_filter_v2',
      'noise_gate_filter',
      'compressor_filter',
      'limiter_filter'
    ]);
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
    } finally {
      close();
    }
  });
});
