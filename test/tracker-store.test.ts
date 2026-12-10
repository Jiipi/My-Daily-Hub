import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import type {
  TrackerDocsResponse,
  TrackerExportV2,
  TrackerImportResult
} from '../src/shared/types';

describe('Nhịp Phase 2 — Tracker Document Store (/api/tracker/*) Tests', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = {
      DB: db,
      APP_ENV: 'development',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
      APP_ACCESS_PIN: '2468'
    };

    const loginRes = await app.request(
      'http://localhost/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '2468' })
      },
      env
    );
    expect(loginRes.status).toBe(200);
    cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterAll(() => {
    closeDb?.();
  });

  it('protects all /api/tracker/* endpoints behind PIN session auth', async () => {
    const endpoints = [
      { url: 'http://localhost/api/tracker/docs', method: 'GET' },
      { url: 'http://localhost/api/tracker/docs/road', method: 'PUT' },
      { url: 'http://localhost/api/tracker/import', method: 'POST' },
      { url: 'http://localhost/api/tracker/export', method: 'GET' },
      { url: 'http://localhost/api/tracker/backup', method: 'GET' }
    ];
    for (const ep of endpoints) {
      const res = await app.request(ep.url, { method: ep.method }, env);
      expect(res.status).toBe(401);
    }
  });

  it('exports safe empty lo-trinh-90-ngay v2 defaults before any docs are saved', async () => {
    const res = await app.request(
      'http://localhost/api/tracker/export',
      { headers: { Cookie: cookie } },
      env
    );
    expect(res.status).toBe(200);
    const exported = (await res.json()) as TrackerExportV2;
    expect(exported.app).toBe('lo-trinh-90-ngay');
    expect(exported.version).toBe(2);
    expect(typeof exported.exportedAt).toBe('string');
    expect(exported.days).toEqual({});
    expect(exported.road).toEqual({ done: {} });
    expect(exported.apps).toEqual({ list: [] });
    expect(exported.prefs).toEqual({
      grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
      start: 0,
      targets: { sg: 0, pc: 0, moto: 0 }
    });
  });

  it('enforces strict per-type Valibot validation on PUT /api/tracker/docs/:id and returns docs metadata', async () => {
    // Reject invalid doc IDs
    const badIds = ['unknown', 'd-2026-02-30', 'd-2026-13-01', 'd-abc', 'day-2026-12-09'];
    for (const badId of badIds) {
      const res = await app.request(
        `http://localhost/api/tracker/docs/${badId}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({})
        },
        env
      );
      expect(res.status).toBe(400);
    }

    // Reject cross-type and invalid payloads
    const badDocPayloads: Array<{ id: string; body: unknown }> = [
      { id: 'd-2026-12-09', body: { done: { 'w1-0': true } } }, // road payload sent to day
      { id: 'd-2026-12-09', body: { deep: -1 } },
      { id: 'd-2026-12-09', body: { type: 'weekend' } },
      { id: 'road', body: { wake: true } },
      { id: 'road', body: { done: { 'w1-0': 'yes' } } },
      {
        id: 'apps',
        body: {
          list: [
            { id: 'a1', co: 'Acme', role: 'Dev', track: 'blockchain', date: '2026-12-09', status: 'sent' }
          ]
        }
      },
      {
        id: 'apps',
        body: {
          list: [
            { id: 'a1', co: 'Acme', role: 'Dev', track: 'web', date: '2026-02-30', status: 'sent' }
          ]
        }
      },
      { id: 'prefs', body: { grab: [], start: 0, targets: { sg: 0, pc: 0, moto: 0 } } },
      {
        id: 'prefs',
        body: { grab: [{ from: '2026-12-01', days: [7] }], start: 0, targets: { sg: 0, pc: 0, moto: 0 } }
      }
    ];

    for (const testCase of badDocPayloads) {
      const res = await app.request(
        `http://localhost/api/tracker/docs/${testCase.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify(testCase.body)
        },
        env
      );
      expect(res.status).toBe(400);
    }

    // Valid PUTs for each doc type
    const putDay = await app.request(
      'http://localhost/api/tracker/docs/d-2026-12-09',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          type: 'free',
          wake: true,
          deep: 3.5,
          commit: 2,
          content: 2,
          stream: true,
          lang: true,
          gym: true,
          money: 450000,
          sleep: true,
          r1: 'Hoàn thành API planner'
        })
      },
      env
    );
    expect(putDay.status).toBe(200);

    const putRoad = await app.request(
      'http://localhost/api/tracker/docs/road',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ done: { 'w1-0': true, 'w1-2': true } })
      },
      env
    );
    expect(putRoad.status).toBe(200);

    const putApps = await app.request(
      'http://localhost/api/tracker/docs/apps',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          list: [
            {
              id: 'cv-1',
              co: 'DaNang Tech Lab',
              role: 'Fullstack Engineer',
              track: 'web',
              date: '2026-12-09',
              status: 'sent'
            }
          ]
        })
      },
      env
    );
    expect(putApps.status).toBe(200);

    const putPrefs = await app.request(
      'http://localhost/api/tracker/docs/prefs',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
          start: 5_000_000,
          targets: { sg: 15_000_000, pc: 25_000_000, moto: 40_000_000 }
        })
      },
      env
    );
    expect(putPrefs.status).toBe(200);

    const docsRes = await app.request(
      'http://localhost/api/tracker/docs',
      { headers: { Cookie: cookie } },
      env
    );
    expect(docsRes.status).toBe(200);
    const docsJson = (await docsRes.json()) as TrackerDocsResponse;

    expect(Object.keys(docsJson.docs).sort()).toEqual(['apps', 'd-2026-12-09', 'prefs', 'road']);
    expect(Object.keys(docsJson.updatedAtById).sort()).toEqual([
      'apps',
      'd-2026-12-09',
      'prefs',
      'road'
    ]);
    expect(docsJson.totalBytes).toBeGreaterThan(100);
  });

  it('rejects oversized tracker payloads exceeding the 2MB storage cap with 413', async () => {
    // Craft a >2MB request body
    const hugeBody = JSON.stringify({
      done: { 'w1-0': true },
      pad: 'x'.repeat(2 * 1024 * 1024 + 100)
    });
    const res = await app.request(
      'http://localhost/api/tracker/docs/road',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: hugeBody
      },
      env
    );
    expect(res.status).toBe(413);
  });

  it('counts overwritten days accurately on POST /api/tracker/import and round-trips 1:1 via GET /api/tracker/export', async () => {
    // Reject non lo-trinh-90-ngay payload
    const badImport = await app.request(
      'http://localhost/api/tracker/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ app: 'wrong-app', days: {} })
      },
      env
    );
    expect(badImport.status).toBe(400);

    // Note: d-2026-12-09 already exists from previous test!
    // Importing 2026-12-09 (existing), 2026-12-10 (new), 2026-12-11 (new) => importedDays: 3, overwrittenDays: 1
    const v2Payload = {
      app: 'lo-trinh-90-ngay' as const,
      version: 2,
      exportedAt: '2026-12-11T10:00:00.000Z',
      days: {
        '2026-12-09': {
          wake: true,
          deep: 3,
          commit: 2,
          content: 2,
          stream: false,
          vlong: 0,
          vshort: 1,
          photo: false,
          lang: true,
          gym: true,
          money: 300000,
          sleep: true,
          r1: 'Đạt ngày đủ',
          r2: 'Không bị phân tâm',
          r3: 'Mai học tiếng Nhật'
        },
        '2026-12-10': {
          type: 'grab' as const,
          wake: true,
          lang: true,
          photo: true,
          vshort: 1,
          money: 520000,
          r1: 'Chạy Grab đủ KPI'
        },
        '2026-12-11': {
          wake: true,
          deep: 4,
          commit: 3,
          content: 2.5,
          stream: true,
          lang: true,
          money: 200000
        }
      },
      road: {
        done: { 'w1-0': true, 'w1-1': true, 'w2-0': true }
      },
      apps: {
        list: [
          {
            id: 'app-1',
            co: 'Acme Saigon',
            role: 'Backend Node.js',
            track: 'web' as const,
            date: '2026-12-10',
            status: 'interview' as const
          },
          {
            id: 'app-2',
            co: 'CloudVN',
            role: 'Platform DevOps',
            track: 'devops' as const,
            date: '2026-12-11',
            status: 'sent' as const
          }
        ]
      },
      prefs: {
        grab: [
          { from: '2000-01-01', days: [0, 2, 3, 6] },
          { from: '2026-12-10', days: [0, 3, 6] }
        ],
        start: 8_500_000,
        targets: { sg: 18_000_000, pc: 30_000_000, moto: 45_000_000 }
      }
    };

    const import1 = await app.request(
      'http://localhost/api/tracker/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(v2Payload)
      },
      env
    );
    expect(import1.status).toBe(200);
    const import1Json = (await import1.json()) as TrackerImportResult;
    expect(import1Json).toEqual({
      ok: true,
      importedDays: 3,
      overwrittenDays: 1,
      appCount: 2
    });

    // Re-importing same 3 days reports overwrittenDays: 3
    const import2 = await app.request(
      'http://localhost/api/tracker/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(v2Payload)
      },
      env
    );
    expect(import2.status).toBe(200);
    const import2Json = (await import2.json()) as TrackerImportResult;
    expect(import2Json).toEqual({
      ok: true,
      importedDays: 3,
      overwrittenDays: 3,
      appCount: 2
    });

    // 1:1 round-trip export verification
    const exportRes = await app.request(
      'http://localhost/api/tracker/export',
      { headers: { Cookie: cookie } },
      env
    );
    expect(exportRes.status).toBe(200);
    const exported = (await exportRes.json()) as TrackerExportV2;

    expect(exported.app).toBe('lo-trinh-90-ngay');
    expect(exported.version).toBe(2);
    expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
    expect(exported.days).toEqual(v2Payload.days);
    expect(exported.road).toEqual(v2Payload.road);
    expect(exported.apps).toEqual(v2Payload.apps);
    expect(exported.prefs).toEqual(v2Payload.prefs);
  });

  it('keeps legacy /api/tracker/backup GET & POST working identically', async () => {
    const emptyRes = await app.request(
      'http://localhost/api/tracker/backup',
      { headers: { Cookie: cookie } },
      env
    );
    expect(emptyRes.status).toBe(200);
    const emptyJson = (await emptyRes.json()) as { exists: boolean };
    expect(emptyJson.exists).toBe(false);

    const snapshot = {
      app: 'lo-trinh-90-ngay',
      version: 2,
      days: { '2026-12-09': { wake: true } },
      apps: { list: [{ id: 'b1', co: 'BackupCo', role: '', track: 'web', date: '2026-12-09', status: 'sent' }] }
    };

    const saveRes = await app.request(
      'http://localhost/api/tracker/backup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(snapshot)
      },
      env
    );
    expect(saveRes.status).toBe(200);
    expect(await saveRes.json()).toMatchObject({ ok: true, dayCount: 1, appCount: 1 });

    const loadRes = await app.request(
      'http://localhost/api/tracker/backup',
      { headers: { Cookie: cookie } },
      env
    );
    expect(loadRes.status).toBe(200);
    const loadJson = (await loadRes.json()) as { exists: boolean; payload: typeof snapshot };
    expect(loadJson.exists).toBe(true);
    expect(loadJson.payload.days['2026-12-09'].wake).toBe(true);
  });

  it('guards against unloaded/multi-device overwrites via X-Base-Updated-At (409) and strips unknown fields on import', async () => {
    // 1. Read current updatedAtById for 'apps'
    const docsRes = await app.request(
      'http://localhost/api/tracker/docs',
      { headers: { Cookie: cookie } },
      env
    );
    const docsJson = (await docsRes.json()) as TrackerDocsResponse;
    const currentAppsTs = docsJson.updatedAtById.apps;
    expect(typeof currentAppsTs).toBe('string');

    // 2. Unloaded client sends X-Base-Updated-At: NONE when 'apps' already exists -> 409 STALE_WRITE_REJECTED
    const unloadedWrite = await app.request(
      'http://localhost/api/tracker/docs/apps',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-Base-Updated-At': 'NONE'
        },
        body: JSON.stringify({ list: [] })
      },
      env
    );
    expect(unloadedWrite.status).toBe(409);
    const unloadedErr = (await unloadedWrite.json()) as { error: string };
    expect(unloadedErr.error).toBe('STALE_WRITE_REJECTED');

    // 3. Stale device sends outdated timestamp -> 409 CONFLICT_MODIFIED_ELSEWHERE
    const staleDeviceWrite = await app.request(
      'http://localhost/api/tracker/docs/apps',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-Base-Updated-At': '1999-01-01T00:00:00.000Z'
        },
        body: JSON.stringify({ list: [] })
      },
      env
    );
    expect(staleDeviceWrite.status).toBe(409);
    const staleErr = (await staleDeviceWrite.json()) as { error: string };
    expect(staleErr.error).toBe('CONFLICT_MODIFIED_ELSEWHERE');

    // Verify existing CV list was NOT wiped!
    const verifyRes = await app.request(
      'http://localhost/api/tracker/export',
      { headers: { Cookie: cookie } },
      env
    );
    const verifyExport = (await verifyRes.json()) as TrackerExportV2;
    expect(verifyExport.apps.list).toHaveLength(2);

    // 4. Matching X-Base-Updated-At succeeds cleanly
    const validCasWrite = await app.request(
      'http://localhost/api/tracker/docs/apps',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-Base-Updated-At': currentAppsTs
        },
        body: JSON.stringify({ list: verifyExport.apps.list })
      },
      env
    );
    expect(validCasWrite.status).toBe(200);

    // 5. Import accepts extra unknown fields without rejecting the file, and reports specific field path on real type error
    const importWithExtraFields = await app.request(
      'http://localhost/api/tracker/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          app: 'lo-trinh-90-ngay',
          version: 2,
          legacyNote: 'extra root field',
          days: {
            '2026-12-12': {
              wake: true,
              lang: true,
              extraUnknownField: 'should-be-stripped'
            }
          },
          apps: {
            list: [
              {
                id: 'app-extra',
                co: 'FPT Da Nang',
                role: 'SWE',
                track: 'web',
                date: '2026-12-12',
                status: 'sent',
                customTag: 'referral'
              }
            ],
            extraMeta: 123
          }
        })
      },
      env
    );
    expect(importWithExtraFields.status).toBe(200);

    const invalidFieldImport = await app.request(
      'http://localhost/api/tracker/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          app: 'lo-trinh-90-ngay',
          days: {
            '2026-12-12': {
              deep: -99
            }
          }
        })
      },
      env
    );
    expect(invalidFieldImport.status).toBe(400);
    const invalidFieldJson = (await invalidFieldImport.json()) as { message: string };
    expect(invalidFieldJson.message).toContain('days.2026-12-12.deep');
  });
});
