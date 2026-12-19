import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { DEV_LOCAL_DEFAULT_PASSWORD, DEV_LOCAL_EMAIL } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { ensureDatabaseReady, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { issueMobileAuthTicket } from '../src/server/auth/google-auth';
import {
  clearVideoTicketsForTests,
  setYtDlpRunnerForTests
} from '../src/server/domain/video-download';
import { loginAsDevOwner } from './helpers/auth-session';

const FAKE_MP4 = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00
]);

describe('Mobile Auth (Bearer + OAuth Ticket), NLP Task Server & 2-Tier Video MP4 Engine', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let ownerCookie = '';

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = { DB: db, APP_ENV: 'development', PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn' };
    await ensureDatabaseReady(db, false);
    ownerCookie = await loginAsDevOwner(env);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setYtDlpRunnerForTests(undefined);
    clearVideoTicketsForTests();
  });

  afterAll(() => {
    closeDb?.();
  });

  it('POST /api/auth/mobile/login trả sessionToken và cho phép xác thực qua Authorization: Bearer', async () => {
    const loginRes = await app.request(
      'http://localhost/api/auth/mobile/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: DEV_LOCAL_EMAIL,
          password: DEV_LOCAL_DEFAULT_PASSWORD
        })
      },
      env
    );
    expect(loginRes.status).toBe(200);
    const body = (await loginRes.json()) as { ok: boolean; sessionToken: string };
    expect(body.ok).toBe(true);
    expect(body.sessionToken.length).toBeGreaterThanOrEqual(32);

    const mitsRes = await app.request(
      'http://localhost/api/mits',
      {
        headers: { Authorization: `Bearer ${body.sessionToken}` }
      },
      env
    );
    expect(mitsRes.status).toBe(200);
  });

  it('Google OAuth mobile handoff ticket chỉ dùng được đúng 1 lần rồi hết hiệu lực', async () => {
    const userRow = await env.DB.prepare(`SELECT id FROM auth_users LIMIT 1`).first<{ id: string }>();
    expect(userRow?.id).toBeTruthy();

    const ticket = await issueMobileAuthTicket(env, userRow!.id);
    const first = await app.request(
      'http://localhost/api/auth/mobile/exchange',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket })
      },
      env
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { ok: boolean; sessionToken: string };
    expect(firstBody.ok).toBe(true);
    expect(firstBody.sessionToken.length).toBeGreaterThanOrEqual(32);

    // Dùng lại cùng ticket lần 2 -> phải bị từ chối 401
    const replay = await app.request(
      'http://localhost/api/auth/mobile/exchange',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket })
      },
      env
    );
    expect(replay.status).toBe(401);
  });

  it('POST /api/tasks với parseNaturalLanguage=true tự phân tích ngày, khung giờ và ưu tiên tiếng Việt', async () => {
    const res = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie
        },
        body: JSON.stringify({
          title: 'mai 9h họp nhóm !2',
          parseNaturalLanguage: true
        })
      },
      env
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      task: {
        title: string;
        dueDateVn: string | null;
        scheduledStart: string | null;
        scheduledEnd: string | null;
        priority: number;
      };
    };
    expect(body.task.title).toBe('họp nhóm');
    expect(body.task.dueDateVn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.task.scheduledStart).toMatch(/T09:00$/);
    expect(body.task.scheduledEnd).toMatch(/T10:00$/);
    expect(body.task.priority).toBe(2);
  });

  it('POST /api/video/prepare chặn truy cập chưa đăng nhập và chặn địa chỉ SSRF nội bộ', async () => {
    const unauth = await app.request(
      'http://localhost/api/video/prepare',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://x.com/nhip/status/1800000000000000001' })
      },
      env
    );
    expect(unauth.status).toBe(401);

    const ssrf1 = await app.request(
      'http://localhost/api/video/prepare',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({ url: 'http://127.0.0.1:3100/api/health' })
      },
      env
    );
    expect(ssrf1.status).toBe(400);

    const ssrf2 = await app.request(
      'http://localhost/api/video/prepare',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({ url: 'https://169.254.169.254/latest/meta-data' })
      },
      env
    );
    expect(ssrf2.status).toBe(400);
  });

  it('Tầng 1 (yt-dlp runner) tạo ticket và stream MP4 kèm hỗ trợ Range 206 cho Android DownloadManager', async () => {
    setYtDlpRunnerForTests(async ({ outputPath }) => {
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      await fs.writeFile(outputPath, FAKE_MP4);
      return { ok: true, title: 'Demo TikTok Video', sizeBytes: FAKE_MP4.byteLength };
    });

    const prepRes = await app.request(
      'http://localhost/api/video/prepare',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          url: 'https://www.tiktok.com/@chef.vn/video/7312345678901234567',
          titleHint: 'Mì Quảng Đà Nẵng'
        })
      },
      env
    );
    expect(prepRes.status).toBe(200);
    const prep = (await prepRes.json()) as {
      ok: boolean;
      downloadUrl: string;
      fileName: string;
      engine: string;
      sizeBytes: number;
    };
    expect(prep.ok).toBe(true);
    expect(prep.engine).toBe('yt-dlp');
    expect(prep.fileName).toMatch(/^nhip-tiktok-.*\.mp4$/);
    expect(prep.sizeBytes).toBe(FAKE_MP4.byteLength);

    // Tải trực tiếp không cần Cookie (như Android DownloadManager) bằng capability ticket
    const fullStream = await app.request(`http://localhost${prep.downloadUrl}`, {}, env);
    expect(fullStream.status).toBe(200);
    expect(fullStream.headers.get('content-type')).toBe('video/mp4');
    expect(fullStream.headers.get('content-disposition')).toContain('attachment;');
    const bytes = new Uint8Array(await fullStream.arrayBuffer());
    expect(bytes.byteLength).toBe(FAKE_MP4.byteLength);

    // Kiểm tra Range request 206 Partial Content
    const partial = await app.request(
      `http://localhost${prep.downloadUrl}`,
      { headers: { Range: 'bytes=0-3' } },
      env
    );
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toBe(`bytes 0-3/${FAKE_MP4.byteLength}`);
    expect((await partial.arrayBuffer()).byteLength).toBe(4);
  });

  it('Tầng 2 (Direct Extractor fallback khi không có yt-dlp) tách và stream MP4 từ X/Twitter', async () => {
    setYtDlpRunnerForTests(null);
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.vxtwitter.com/Twitter/status/1800000000000000001') {
        return new Response(
          JSON.stringify({
            text: 'Clip ngắn review Đà Nẵng',
            media_extended: [{ type: 'video', url: 'https://video.twimg.com/ext_tw_video/demo.mp4' }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://video.twimg.com/ext_tw_video/demo.mp4') {
        return new Response(FAKE_MP4, {
          status: 200,
          headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(FAKE_MP4.byteLength) }
        });
      }
      return new Response('not found', { status: 404 });
    });

    const prepRes = await app.request(
      'http://localhost/api/video/prepare',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({ url: 'https://x.com/nhip/status/1800000000000000001' })
      },
      env
    );
    expect(prepRes.status).toBe(200);
    const prep = (await prepRes.json()) as { downloadUrl: string; engine: string };
    expect(prep.engine).toBe('direct');

    const streamRes = await app.request(`http://localhost${prep.downloadUrl}`, {}, env);
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('content-type')).toBe('video/mp4');
    expect((await streamRes.arrayBuffer()).byteLength).toBe(FAKE_MP4.byteLength);
  });
});
