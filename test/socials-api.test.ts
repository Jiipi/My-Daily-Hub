import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import {
  formatCompactNumberVi,
  parseSocialProfileUrl,
  SOCIAL_PLATFORM_IDS
} from '../src/shared/social-platforms';
import type { SocialAccountView, SocialOverviewResponse, SocialPostItem } from '../src/shared/types';

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Mạng xã hội 10 nền tảng (/api/socials)', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  async function call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('Cookie', cookie);
    if (init.body && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    return app.request(`http://localhost${path}`, { ...init, headers }, env);
  }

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

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    closeDb?.();
  });

  it('chặn truy cập khi chưa đăng nhập PIN (401)', async () => {
    const res = await app.request('http://localhost/api/socials/overview', {}, env);
    expect(res.status).toBe(401);
  });

  it('nhận diện chính xác URL profile cho đủ cả 10 nền tảng & định dạng số gọn', () => {
    expect(SOCIAL_PLATFORM_IDS).toHaveLength(10);
    expect(parseSocialProfileUrl('https://youtube.com/@hungdev')?.platform).toBe('youtube');
    expect(parseSocialProfileUrl('https://www.tiktok.com/@hungdaily')?.platform).toBe('tiktok');
    expect(parseSocialProfileUrl('https://www.facebook.com/hung.page')?.platform).toBe('facebook');
    expect(parseSocialProfileUrl('https://instagram.com/hung.ig')?.platform).toBe('instagram');
    expect(parseSocialProfileUrl('https://discord.gg/myhubvn')?.platform).toBe('discord');
    expect(parseSocialProfileUrl('https://www.threads.net/@hungthreads')?.platform).toBe('threads');
    expect(parseSocialProfileUrl('https://www.linkedin.com/in/tranngochung')?.platform).toBe('linkedin');
    expect(parseSocialProfileUrl('https://www.reddit.com/u/hungdev')?.platform).toBe('reddit');
    expect(parseSocialProfileUrl('https://github.com/octocat')?.platform).toBe('github');
    expect(parseSocialProfileUrl('https://www.pinterest.com/hungpins/')?.platform).toBe('pinterest');
    expect(formatCompactNumberVi(1_520_000)).toBe('1,52 Tr');
    expect(formatCompactNumberVi(14_500)).toBe('14,5K');
  });

  it('tạo tài khoản GitHub/Discord/TikTok, mã hoá credential (không lộ bí mật), đồng bộ live & batch check-in', async () => {
    const webhookCalls: Array<{ url: string; body: string }> = [];
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.github.com/users/octocat') {
        return jsonRes({
          login: 'octocat',
          name: 'The Octocat',
          avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
          bio: 'Open source builder',
          followers: 1200,
          public_repos: 18
        });
      }
      if (url.startsWith('https://api.github.com/users/octocat/repos')) {
        return jsonRes([
          {
            name: 'my-daily-hub',
            html_url: 'https://github.com/octocat/my-daily-hub',
            description: 'Personal command center',
            stargazers_count: 85,
            language: 'TypeScript',
            pushed_at: '2026-12-14T10:00:00Z'
          },
          {
            name: 'obs-kit',
            html_url: 'https://github.com/octocat/obs-kit',
            description: 'OBS portable kit',
            stargazers_count: 42,
            language: 'PowerShell',
            pushed_at: '2026-12-10T10:00:00Z'
          }
        ]);
      }
      if (url.startsWith('https://discord.com/api/v10/invites/myhubvn')) {
        return jsonRes({
          code: 'myhubvn',
          approximate_member_count: 340,
          approximate_presence_count: 48,
          guild: { id: '1234567890', name: 'Nhịp Community', description: 'Cộng đồng dev Đà Nẵng', icon: 'abc123' }
        });
      }
      if (url === 'https://discord.com/api/webhooks/1234567890/secretToken_999') {
        webhookCalls.push({ url, body: String(init?.body ?? '') });
        return new Response(null, { status: 204 });
      }
      return new Response('not found', { status: 404 });
    });

    // 1. Tạo tài khoản GitHub kèm PAT -> không lộ PAT trong JSON
    const ghRes = await call('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify({
        platform: 'github',
        displayName: 'GitHub Chính',
        handle: 'octocat',
        role: 'portfolio',
        credential: 'ghp_superSecretToken12345'
      })
    });
    expect(ghRes.status).toBe(201);
    const ghBody = (await ghRes.json()) as { account: SocialAccountView };
    expect(ghBody.account.hasCredential).toBe(true);
    expect(JSON.stringify(ghBody)).not.toContain('ghp_superSecretToken12345');

    // 2. Đồng bộ live GitHub -> kéo Stars (127), Followers (1200), Repos (18) & Top Repos
    const syncRes = await call(`/api/socials/accounts/${ghBody.account.id}/sync`, { method: 'POST' });
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as { ok: boolean; account: SocialAccountView };
    expect(syncBody.ok).toBe(true);
    expect(syncBody.account.metricPrimary).toBe(127);
    expect(syncBody.account.metricSecondary).toBe(1200);
    expect(syncBody.account.metricTertiary).toBe(18);
    expect(syncBody.account.extra.recentItems?.[0]?.title).toBe('my-daily-hub');

    // 3. Tạo tài khoản Discord có Invite + Webhook -> đồng bộ số thành viên
    const dcRes = await call('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify({
        platform: 'discord',
        displayName: 'Server Nhịp',
        handle: 'myhubvn',
        role: 'community',
        credential: 'https://discord.com/api/webhooks/1234567890/secretToken_999'
      })
    });
    expect(dcRes.status).toBe(201);
    const dcBody = (await dcRes.json()) as { account: SocialAccountView };
    expect(JSON.stringify(dcBody)).not.toContain('secretToken_999');

    const dcSync = await call(`/api/socials/accounts/${dcBody.account.id}/sync`, { method: 'POST' });
    const dcSyncBody = (await dcSync.json()) as { ok: boolean; account: SocialAccountView };
    expect(dcSyncBody.ok).toBe(true);
    expect(dcSyncBody.account.metricPrimary).toBe(340);
    expect(dcSyncBody.account.metricSecondary).toBe(48);

    // 4. Tạo kênh TikTok + Batch Check-in 2 mốc ngày -> tính delta7d chuẩn xác
    const ttRes = await call('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify({
        platform: 'tiktok',
        displayName: 'TikTok Dev Đà Nẵng',
        handle: '@hungdev',
        metricPrimary: 1000
      })
    });
    const ttAcc = ((await ttRes.json()) as { account: SocialAccountView }).account;

    const batchOld = await call('/api/socials/snapshots/batch', {
      method: 'POST',
      body: JSON.stringify({
        dateVn: '2026-12-01',
        entries: [{ accountId: ttAcc.id, metricPrimary: 1000, metricSecondary: 5200 }]
      })
    });
    expect(batchOld.status).toBe(200);

    const batchNow = await call('/api/socials/snapshots/batch', {
      method: 'POST',
      body: JSON.stringify({
        dateVn: '2026-12-15',
        entries: [{ accountId: ttAcc.id, metricPrimary: 1350, metricSecondary: 7400 }]
      })
    });
    expect(batchNow.status).toBe(200);

    // 5. Tạo chiến dịch tái chế 1 ý tưởng -> 4 nền tảng (đẩy sang Lịch) + bắn Discord Webhook
    const campRes = await call('/api/socials/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Review setup bàn làm việc 2026',
        captionDraft: 'Chia sẻ góc làm việc tối giản + công cụ Nhịp',
        scheduledDateVn: '2026-12-18',
        scheduledTime: '20:00',
        status: 'scheduled',
        platforms: ['youtube', 'tiktok', 'threads', 'linkedin'],
        pushToCalendar: true
      })
    });
    expect(campRes.status).toBe(201);
    const campBody = (await campRes.json()) as { campaignGroupId: string; posts: SocialPostItem[] };
    expect(campBody.posts).toHaveLength(4);
    expect(campBody.posts[0].calendarEventId).toMatch(/^ev-soc-/);

    const notifyRes = await call(`/api/socials/posts/${campBody.posts[0].id}/notify-discord`, {
      method: 'POST',
      body: JSON.stringify({})
    });
    expect(notifyRes.status).toBe(200);
    expect(webhookCalls).toHaveLength(1);
    expect(webhookCalls[0].body).toContain('Review setup bàn làm việc 2026');

    // 6. Kiểm tra tổng quan Overview
    const ovRes = await call('/api/socials/overview');
    expect(ovRes.status).toBe(200);
    const ov = (await ovRes.json()) as SocialOverviewResponse;
    expect(ov.accounts).toHaveLength(3);
    expect(ov.summary.coveredPlatforms).toBe(3);
    expect(ov.summary.scheduledPostsCount).toBe(4);
    const ttView = ov.accounts.find((a) => a.id === ttAcc.id)!;
    expect(ttView.metricPrimary).toBe(1350);
    expect(ttView.deltaPrimary7d).toBe(350);
  });
});
