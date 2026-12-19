import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import {
  formatCompactNumberVi,
  parseSocialProfileUrl,
  SOCIAL_PLATFORM_IDS
} from '../src/shared/social-platforms';
import { parseYoutubeSocialAtomFeed } from '../src/server/domain/social-sync';
import type {
  SocialAccountView,
  SocialMetricSnapshot,
  SocialOverviewResponse,
  SocialPostItem
} from '../src/shared/types';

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
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
    };
    cookie = await loginAsDevOwner(env);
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

  it('hỗ trợ YouTube Atom views/likes, Channel Kit bền qua sync, thêm/xoá snapshot đơn lẻ và details/perPlatformOverrides', async () => {
    // 1. Unit test parseYoutubeSocialAtomFeed extracting real views & likes
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
        <entry>
          <yt:videoId>dQw4w9WgXcQ</yt:videoId>
          <title>Xây Hub Cá Nhân Trong 1 Tuần</title>
          <published>2026-12-15T08:00:00+00:00</published>
          <media:group>
            <media:thumbnail url="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"/>
            <media:community>
              <media:starRating count="640" average="4.95"/>
              <media:statistics views="12850"/>
            </media:community>
          </media:group>
        </entry>
      </feed>`;
    const parsedVideos = parseYoutubeSocialAtomFeed(sampleXml, 'Hưng Builder');
    expect(parsedVideos).toHaveLength(1);
    expect(parsedVideos[0].videoId).toBe('dQw4w9WgXcQ');
    expect(parsedVideos[0].viewsCount).toBe(12850);
    expect(parsedVideos[0].likesCount).toBe(640);

    // 2. Mock YouTube 0-key channel OG + Atom feed AND GitHub languagesPct/totalForks
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://www.youtube.com/@hungbuilder') {
        return new Response(
          `<html><head>
            <meta property="og:title" content="Hưng Builder - YouTube" />
            <meta property="og:image" content="https://yt3.googleusercontent.com/avatar.jpg" />
            <meta property="og:description" content="Kênh chia sẻ lập trình & tối giản" />
          </head><body>{"externalId":"UC1234567890123456789012"}</body></html>`,
          { status: 200, headers: { 'Content-Type': 'text/html' } }
        );
      }
      if (url === 'https://www.youtube.com/feeds/videos.xml?channel_id=UC1234567890123456789012') {
        return new Response(sampleXml, { status: 200, headers: { 'Content-Type': 'application/atom+xml' } });
      }
      if (url === 'https://api.github.com/users/devkit') {
        return jsonRes({
          login: 'devkit',
          name: 'Dev Kit',
          avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
          bio: 'TypeScript engineer',
          followers: 50,
          following: 12,
          public_repos: 3,
          blog: 'https://devkit.vn',
          location: 'Da Nang',
          created_at: '2022-01-10T00:00:00Z'
        });
      }
      if (url.startsWith('https://api.github.com/users/devkit/repos')) {
        return jsonRes([
          {
            name: 'repo-a',
            html_url: 'https://github.com/devkit/repo-a',
            description: 'Main app',
            stargazers_count: 30,
            forks_count: 7,
            language: 'TypeScript',
            pushed_at: '2026-12-14T10:00:00Z'
          },
          {
            name: 'repo-b',
            html_url: 'https://github.com/devkit/repo-b',
            description: 'Tooling',
            stargazers_count: 10,
            forks_count: 3,
            language: 'TypeScript',
            pushed_at: '2026-12-11T10:00:00Z'
          },
          {
            name: 'repo-c',
            html_url: 'https://github.com/devkit/repo-c',
            description: 'Scripts',
            stargazers_count: 5,
            forks_count: 2,
            language: 'Python',
            pushed_at: '2026-12-09T10:00:00Z'
          }
        ]);
      }
      return new Response('not found', { status: 404 });
    });

    // 3. Create YouTube channel & save Channel Kit -> verify sync preserves Channel Kit + populates OG avatar/feed views
    const ytRes = await call('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify({
        platform: 'youtube',
        displayName: 'Hưng Builder',
        handle: '@hungbuilder'
      })
    });
    expect(ytRes.status).toBe(201);
    const ytAcc = ((await ytRes.json()) as { account: SocialAccountView }).account;

    const kitPatch = await call(`/api/socials/accounts/${ytAcc.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        extraKit: {
          weeklyTargetPosts: 3,
          bestPostTimes: ['11:30', '19:30'],
          pillars: ['Build in public', 'DevOps'],
          hashtagSets: [{ id: 'hs-1', name: 'Tech VN', tags: '#laptrinh #danang' }],
          ctaTemplate: 'Đăng ký kênh để xem tập tiếp theo!',
          quickLinks: [{ label: 'Canva Thumbnail', url: 'https://www.canva.com/' }]
        }
      })
    });
    expect(kitPatch.status).toBe(200);
    const patchedYt = ((await kitPatch.json()) as { account: SocialAccountView }).account;
    expect(patchedYt.extra.weeklyTargetPosts).toBe(3);
    expect(patchedYt.extra.hashtagSets?.[0]?.name).toBe('Tech VN');

    const ytSync = await call(`/api/socials/accounts/${ytAcc.id}/sync`, { method: 'POST' });
    expect(ytSync.status).toBe(200);
    const ytSynced = ((await ytSync.json()) as { ok: boolean; account: SocialAccountView }).account;
    expect(ytSynced.avatarUrl).toBe('https://yt3.googleusercontent.com/avatar.jpg');
    expect(ytSynced.extra.recentItems?.[0]?.viewsCount).toBe(12850);
    expect(ytSynced.extra.recentItems?.[0]?.likesCount).toBe(640);
    expect(ytSynced.extra.recentItems?.[0]?.metricLabel).toContain('xem');
    // Crucial: extraKit MUST survive sync!
    expect(ytSynced.extra.weeklyTargetPosts).toBe(3);
    expect(ytSynced.extra.ctaTemplate).toBe('Đăng ký kênh để xem tập tiếp theo!');
    expect(ytSynced.extra.hashtagSets).toHaveLength(1);

    // 4. GitHub enriched languagesPct & totalForks
    const gh2Res = await call('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', displayName: 'Dev Kit', handle: 'devkit' })
    });
    const gh2Acc = ((await gh2Res.json()) as { account: SocialAccountView }).account;
    const gh2Sync = await call(`/api/socials/accounts/${gh2Acc.id}/sync`, { method: 'POST' });
    const gh2Synced = ((await gh2Sync.json()) as { account: SocialAccountView }).account;
    expect(gh2Synced.extra.totalForks).toBe(12);
    expect(gh2Synced.extra.languagesPct?.[0]?.name).toBe('TypeScript');
    expect(gh2Synced.extra.languagesPct?.[0]?.pct).toBe(67);

    // 5. Single snapshot upsert with note & delete
    const snapRes = await call(`/api/socials/accounts/${ytAcc.id}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({
        dateVn: '2026-12-10',
        metricPrimary: 1500,
        metricSecondary: 42000,
        metricTertiary: 25,
        note: 'Video lên đề xuất'
      })
    });
    expect(snapRes.status).toBe(201);
    const snapBody = (await snapRes.json()) as { ok: boolean; snapshot: SocialMetricSnapshot };
    expect(snapBody.snapshot.note).toBe('Video lên đề xuất');

    const delSnapRes = await call(`/api/socials/snapshots/${snapBody.snapshot.id}`, {
      method: 'DELETE'
    });
    expect(delSnapRes.status).toBe(200);

    // 6. Campaign with details (hook) + perPlatformOverrides + default 4-step checklist + PATCH details/shares
    const camp2 = await call('/api/socials/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Chiến dịch kiểm thử chi tiết',
        captionDraft: 'Caption gốc chung',
        platforms: ['youtube', 'threads'],
        status: 'drafting',
        details: {
          hook: '3 giây mở đầu cực cuốn'
        },
        perPlatformOverrides: {
          threads: {
            captionDraft: 'Caption rút gọn riêng cho Threads dưới 500 ký tự',
            format: 'thread'
          }
        }
      })
    });
    expect(camp2.status).toBe(201);
    const camp2Body = (await camp2.json()) as { posts: SocialPostItem[] };
    const ytPost = camp2Body.posts.find((p) => p.platform === 'youtube')!;
    const thPost = camp2Body.posts.find((p) => p.platform === 'threads')!;
    expect(ytPost.captionDraft).toBe('Caption gốc chung');
    expect(ytPost.details.hook).toBe('3 giây mở đầu cực cuốn');
    expect(ytPost.details.checklist?.length).toBeGreaterThanOrEqual(4);
    expect(thPost.captionDraft).toBe('Caption rút gọn riêng cho Threads dưới 500 ký tự');

    const patchPost = await call(`/api/socials/posts/${ytPost.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        views: 2000,
        likes: 120,
        comments: 30,
        shares: 50,
        details: {
          hook: 'Hook đã tinh chỉnh',
          scriptOutline: '1. Intro\n2. Demo',
          checklist: [{ id: 'c1', label: 'Quay xong', done: true }],
          notes: 'Giữ chân tốt'
        }
      })
    });
    expect(patchPost.status).toBe(200);
    const patchedPost = ((await patchPost.json()) as { post: SocialPostItem }).post;
    expect(patchedPost.shares).toBe(50);
    expect(patchedPost.details.hook).toBe('Hook đã tinh chỉnh');
    expect(patchedPost.details.checklist?.[0]?.done).toBe(true);
  });
});
