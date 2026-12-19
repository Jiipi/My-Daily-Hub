import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { ensureDatabaseReady, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import { cleanFacebookTitle, readOpenGraph } from '../src/server/domain/link-metadata';
import type { SavedLink, SavedLinkList } from '../src/shared/types';

// Ảnh JPEG nhỏ nhất đủ để qua kiểm tra byte đầu file
const FAKE_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Giả lập mạng: mỗi URL ngoài trả về dữ liệu cố định, mọi URL lạ trả 404 */
function installFetchMock(handler: FetchHandler) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(url);
    return handler(url, init);
  });
  return calls;
}

const defaultHandler: FetchHandler = (url, init) => {
  if (url.startsWith('https://www.youtube.com/oembed')) {
    const target = new URL(url).searchParams.get('url') ?? '';
    if (target.includes('FAILFAILFAI')) return new Response('', { status: 404 });
    return jsonResponse({ title: 'Lạc Trôi (Official MV)', author_name: 'Sơn Tùng M-TP Official' });
  }
  if (url === 'https://vt.tiktok.com/ZSabc123/') {
    return new Response(null, {
      status: 301,
      headers: { Location: 'https://www.tiktok.com/@chef.vn/video/7312345678901234567?_r=1' }
    });
  }
  if (url.startsWith('https://www.tiktok.com/oembed')) {
    return jsonResponse({
      title: 'Cách làm mì Quảng chuẩn vị',
      author_name: 'Bếp Việt',
      author_unique_id: 'chef.vn',
      thumbnail_url: 'https://p16-sign-sg.tiktokcdn.com/obj/thumb.jpeg'
    });
  }
  if (url.startsWith('https://www.tiktok.com/@chef.vn/video/7312345678901234567')) {
    const ua = new Headers(init?.headers).get('User-Agent') ?? '';
    expect(ua).toContain('facebookexternalhit');
    return new Response(
      '<html><head><meta property="og:image" content="https://p16-common-sign.tiktokcdn.com/share-card.jpeg?a=1&amp;b=2"/></head></html>',
      { status: 200, headers: { 'Content-Type': 'text/html' } }
    );
  }
  if (url === 'https://p16-common-sign.tiktokcdn.com/share-card.jpeg?a=1&b=2') {
    return new Response(FAKE_JPEG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }
  if (url === 'https://p16-sign-sg.tiktokcdn.com/obj/thumb.jpeg') {
    return new Response(FAKE_JPEG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }
  if (url.startsWith('https://www.facebook.com/groups/kin/')) {
    const ua = new Headers(init?.headers).get('User-Agent') ?? '';
    expect(ua).toContain('facebookexternalhit');
    return new Response('<html><head><meta property="og:title" content="Log in or sign up to view"/></head></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' }
    });
  }
  if (url.startsWith('https://www.facebook.com/somepage/posts/')) {
    return new Response(
      '<html><head><meta content="Bài hay về &quot;deep work&quot; &amp; nhịp sống" property="og:title"/>' +
        '<meta property="og:image" content="https://scontent.xx.fbcdn.net/v/t1/abc.jpg?x=1&amp;y=2"/></head></html>',
      { status: 200, headers: { 'Content-Type': 'text/html' } }
    );
  }
  if (url === 'https://scontent.xx.fbcdn.net/v/t1/abc.jpg?x=1&y=2') {
    return new Response(FAKE_JPEG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }
  if (url === 'https://www.instagram.com/reel/C8xYz123AbC/') {
    return new Response(
      '<html><head><meta property="og:title" content="Bếp Đà Nẵng (@bepdanang) on Instagram: &quot;Cách pha cà phê muối ngon&quot;"/>' +
        '<meta property="og:image" content="https://scontent.cdninstagram.com/v/reel-cover.jpg"/></head></html>',
      { status: 200, headers: { 'Content-Type': 'text/html' } }
    );
  }
  if (url === 'https://scontent.cdninstagram.com/v/reel-cover.jpg') {
    return new Response(FAKE_JPEG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }
  if (url === 'https://api.vxtwitter.com/Twitter/status/1800000000000000001') {
    return jsonResponse({
      text: 'Tips tối ưu workflow Android cực mượt',
      user_name: 'Hung Dev',
      user_screen_name: 'hungdev',
      media_extended: [{ type: 'video', thumbnail_url: 'https://pbs.twimg.com/ext_tw_video_thumb/thumb.jpg' }]
    });
  }
  if (url === 'https://pbs.twimg.com/ext_tw_video_thumb/thumb.jpg') {
    return new Response(FAKE_JPEG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }
  return new Response('not found', { status: 404 });
};

describe('Đã lưu — kho link YouTube / Facebook / TikTok', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  async function call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('Cookie', cookie);
    if (init.body && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
    return app.request(`http://localhost${path}`, { ...init, headers }, env);
  }

  async function save(url: string, extra: Record<string, unknown> = {}) {
    const res = await call('/api/saved-links', { method: 'POST', body: JSON.stringify({ url, ...extra }) });
    return { status: res.status, body: (await res.json()) as { duplicate?: boolean; restored?: boolean; link: SavedLink; error?: string } };
  }

  async function listAll() {
    const res = await call('/api/saved-links');
    return (await res.json()) as { links: SavedLink[]; lists: SavedLinkList[] };
  }

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = { DB: db, APP_ENV: 'development', PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn' };
    cookie = await loginAsDevOwner(env);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    closeDb?.();
  });

  it('cần đăng nhập', async () => {
    const res = await app.request('http://localhost/api/saved-links', {}, env);
    expect(res.status).toBe(401);
  });

  it('lưu link YouTube: lấy tên, kênh và ảnh bìa i.ytimg.com, bỏ tham số theo dõi', async () => {
    installFetchMock(defaultHandler);
    const { status, body } = await save('Nghe bài này https://youtu.be/Llw9Q6akRo4?si=track123');
    expect(status).toBe(201);
    expect(body.link).toMatchObject({
      platform: 'youtube',
      url: 'https://www.youtube.com/watch?v=Llw9Q6akRo4',
      title: 'Lạc Trôi (Official MV)',
      authorName: 'Sơn Tùng M-TP Official',
      thumbnailUrl: 'https://i.ytimg.com/vi/Llw9Q6akRo4/hqdefault.jpg',
      thumbnailSource: 'auto',
      metaStatus: 'ok',
      isFavorite: false
    });
  });

  it('lưu trùng (kể cả qua YouTube Music) trả về bản đã có, không gọi mạng', async () => {
    const calls = installFetchMock(defaultHandler);
    const { status, body } = await save('https://music.youtube.com/watch?v=Llw9Q6akRo4&si=x');
    expect(status).toBe(200);
    expect(body.duplicate).toBe(true);
    expect(calls).toHaveLength(0);
    expect((await listAll()).links).toHaveLength(1);
  });

  it('TikTok link rút gọn: đi theo chuyển hướng, tải ảnh bìa ngang (thẻ chia sẻ) về lưu trên máy chủ', async () => {
    const calls = installFetchMock(defaultHandler);
    const { body } = await save('https://vt.tiktok.com/ZSabc123/');
    expect(body.link).toMatchObject({
      platform: 'tiktok',
      url: 'https://www.tiktok.com/@chef.vn/video/7312345678901234567',
      canonicalKey: 'tt:7312345678901234567',
      title: 'Cách làm mì Quảng chuẩn vị',
      authorName: '@chef.vn',
      thumbnailSource: 'auto'
    });
    expect(body.link.thumbnailUrl).toMatch(/^\/api\/media\/link-/);
    expect(calls.some((u) => u.includes('share-card.jpeg'))).toBe(true);
    expect(calls.some((u) => u.includes('obj/thumb.jpeg'))).toBe(false);
    const img = await call(body.link.thumbnailUrl!);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/jpeg');

    // Lưu lại bằng link đầy đủ → nhận ra trùng
    installFetchMock(defaultHandler);
    const again = await save('https://www.tiktok.com/@chef.vn/video/7312345678901234567?lang=vi');
    expect(again.body.duplicate).toBe(true);
  });

  it('Facebook bài công khai: đọc og:title/og:image và giải mã ký tự HTML', async () => {
    installFetchMock(defaultHandler);
    const { body } = await save('https://www.facebook.com/somepage/posts/pfbid0xyz123?__cft__[0]=AZ&__tn__=R');
    expect(body.link.title).toBe('Bài hay về "deep work" & nhịp sống');
    expect(body.link.url).toBe('https://www.facebook.com/somepage/posts/pfbid0xyz123');
    expect(body.link.thumbnailUrl).toMatch(/^\/api\/media\//);
  });

  it('Facebook nhóm kín: không lấy được thì vẫn lưu với tên tạm, chờ dán ảnh tay', async () => {
    installFetchMock(defaultHandler);
    const { status, body } = await save('https://www.facebook.com/groups/kin/posts/123456789/', {
      note: 'Công thức nấu ăn'
    });
    expect(status).toBe(201);
    expect(body.link).toMatchObject({
      platform: 'facebook',
      title: 'Bài viết Facebook',
      thumbnailUrl: null,
      thumbnailSource: 'none',
      metaStatus: 'failed',
      note: 'Công thức nấu ăn'
    });

    const form = new FormData();
    form.append('image', new Blob([FAKE_JPEG], { type: 'image/jpeg' }), 'shot.jpg');
    const up = await call(`/api/saved-links/${body.link.id}/thumbnail`, { method: 'POST', body: form });
    expect(up.status).toBe(200);
    const upBody = (await up.json()) as { link: SavedLink };
    expect(upBody.link.thumbnailSource).toBe('manual');
    expect(upBody.link.thumbnailUrl).toMatch(/^\/api\/media\//);

    const bad = new FormData();
    bad.append('image', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }), 'x.png');
    const badRes = await call(`/api/saved-links/${body.link.id}/thumbnail`, { method: 'POST', body: bad });
    expect(badRes.status).toBe(400);
  });

  it('nền tảng không trả lời vẫn lưu được, dùng tên gợi ý từ tab trình duyệt', async () => {
    installFetchMock(() => {
      throw new Error('network down');
    });
    const { status, body } = await save('https://www.youtube.com/watch?v=FAILFAILFAI', {
      titleHint: '(3) Mưa Tháng Sáu - Văn Mai Hương - YouTube'
    });
    expect(status).toBe(201);
    expect(body.link.title).toBe('Mưa Tháng Sáu - Văn Mai Hương');
    expect(body.link.thumbnailUrl).toBe('https://i.ytimg.com/vi/FAILFAILFAI/hqdefault.jpg');
    expect(body.link.metaStatus).toBe('ok');
  });

  it('chặn link không hợp lệ', async () => {
    installFetchMock(defaultHandler);
    expect((await save('javascript:alert(1)')).status).toBe(400);
    expect((await save('chỉ là chữ')).status).toBe(400);
  });

  it('danh sách, yêu thích, ghi chú, đổi tên; xoá danh sách không mất link', async () => {
    installFetchMock(defaultHandler);
    const created = await call('/api/saved-link-lists', { method: 'POST', body: JSON.stringify({ name: 'Nhạc chill' }) });
    expect(created.status).toBe(201);
    const { list } = (await created.json()) as { list: SavedLinkList };

    const dup = await call('/api/saved-link-lists', { method: 'POST', body: JSON.stringify({ name: 'nhạc CHILL' }) });
    expect(dup.status).toBe(409);

    const yt = (await listAll()).links.find((l) => l.platform === 'youtube' && l.title.startsWith('Lạc Trôi'))!;
    const patched = await call(`/api/saved-links/${yt.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isFavorite: true, note: 'Nghe lúc chạy Grab', title: 'Lạc Trôi', listIds: [list.id, 'list-khong-ton-tai'] })
    });
    expect(patched.status).toBe(200);
    const after = ((await patched.json()) as { link: SavedLink }).link;
    expect(after).toMatchObject({ isFavorite: true, note: 'Nghe lúc chạy Grab', title: 'Lạc Trôi', listIds: [list.id] });

    let all = await listAll();
    expect(all.lists.find((l) => l.id === list.id)?.linkCount).toBe(1);

    // Làm mới không ghi đè tên tự đặt
    installFetchMock(defaultHandler);
    const refreshed = await call(`/api/saved-links/${yt.id}/refresh`, { method: 'POST' });
    expect(((await refreshed.json()) as { link: SavedLink }).link.title).toBe('Lạc Trôi');

    const del = await call(`/api/saved-link-lists/${list.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    all = await listAll();
    expect(all.lists).toHaveLength(0);
    const stillThere = all.links.find((l) => l.id === yt.id)!;
    expect(stillThere.listIds).toEqual([]);
    expect(stillThere.isFavorite).toBe(true);
  });

  it('xoá rồi hoàn tác; lưu lại link đã xoá thì khôi phục bản cũ', async () => {
    const before = (await listAll()).links;
    const target = before.find((l) => l.platform === 'tiktok')!;

    expect((await call(`/api/saved-links/${target.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await listAll()).links.some((l) => l.id === target.id)).toBe(false);

    const restored = await call(`/api/saved-links/${target.id}/restore`, { method: 'POST' });
    expect(restored.status).toBe(200);
    expect((await listAll()).links.some((l) => l.id === target.id)).toBe(true);

    await call(`/api/saved-links/${target.id}`, { method: 'DELETE' });
    const calls = installFetchMock(defaultHandler);
    const resaved = await save(target.url);
    expect(resaved.body.restored).toBe(true);
    expect(resaved.body.link.id).toBe(target.id);
    expect(calls).toHaveLength(0);
  });

  it('ghi lần mở gần nhất', async () => {
    const link = (await listAll()).links[0];
    expect((await call(`/api/saved-links/${link.id}/opened`, { method: 'POST' })).status).toBe(200);
    const updated = (await listAll()).links.find((l) => l.id === link.id)!;
    expect(updated.lastOpenedAt).not.toBeNull();
  });

  it('lưu Instagram Reels & X (Twitter): tự lấy tiêu đề, tác giả và ảnh bìa lưu về máy chủ', async () => {
    installFetchMock(defaultHandler);
    const ig = await save('https://www.instagram.com/reel/C8xYz123AbC/?igsh=abc');
    expect(ig.status).toBe(201);
    expect(ig.body.link).toMatchObject({
      platform: 'instagram',
      title: 'Cách pha cà phê muối ngon',
      authorName: '@bepdanang',
      thumbnailSource: 'auto',
      metaStatus: 'ok'
    });
    expect(ig.body.link.thumbnailUrl).toMatch(/^\/api\/media\/link-/);

    const x = await save('https://x.com/hungdev/status/1800000000000000001?s=20');
    expect(x.status).toBe(201);
    expect(x.body.link).toMatchObject({
      platform: 'x',
      title: 'Tips tối ưu workflow Android cực mượt',
      authorName: '@hungdev',
      thumbnailSource: 'auto'
    });
    expect(x.body.link.thumbnailUrl).toMatch(/^\/api\/media\/link-/);
  });

  it('nâng cấp an toàn bảng saved_links cũ (4 nền tảng) sang 9 nền tảng mà không mất liên kết thể loại', async () => {
    const legacyDb = createSqliteDatabase(':memory:');
    try {
      const now = new Date().toISOString();
      await legacyDb.batch([
        legacyDb.prepare(
          `CREATE TABLE saved_links (
            id TEXT PRIMARY KEY,
            platform TEXT NOT NULL CHECK (platform IN ('youtube', 'facebook', 'tiktok', 'other')),
            url TEXT NOT NULL,
            canonical_key TEXT NOT NULL UNIQUE,
            external_id TEXT,
            title TEXT NOT NULL,
            title_custom INTEGER NOT NULL DEFAULT 0 CHECK (title_custom IN (0, 1)),
            author_name TEXT,
            note TEXT,
            thumbnail_url TEXT,
            thumbnail_file_id TEXT,
            thumbnail_source TEXT NOT NULL DEFAULT 'none' CHECK (thumbnail_source IN ('auto', 'manual', 'none')),
            is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
            meta_status TEXT NOT NULL DEFAULT 'ok' CHECK (meta_status IN ('ok', 'partial', 'failed')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            last_opened_at TEXT,
            deleted_at TEXT
          )`
        ),
        legacyDb.prepare(
          `CREATE TABLE saved_link_lists (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE COLLATE NOCASE,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
          )`
        ),
        legacyDb.prepare(
          `CREATE TABLE saved_link_list_items (
            link_id TEXT NOT NULL REFERENCES saved_links(id) ON DELETE CASCADE,
            list_id TEXT NOT NULL REFERENCES saved_link_lists(id) ON DELETE CASCADE,
            PRIMARY KEY (link_id, list_id)
          )`
        ),
        legacyDb
          .prepare(
            `INSERT INTO saved_links (id, platform, url, canonical_key, title, created_at, updated_at)
             VALUES ('link-old', 'youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'yt:dQw4w9WgXcQ', 'Bài cũ', ?, ?)`
          )
          .bind(now, now),
        legacyDb
          .prepare(`INSERT INTO saved_link_lists (id, name, sort_order, created_at) VALUES ('list-old', 'Nhạc', 0, ?)`)
          .bind(now),
        legacyDb.prepare(`INSERT INTO saved_link_list_items (link_id, list_id) VALUES ('link-old', 'list-old')`)
      ]);

      await ensureDatabaseReady(legacyDb, false);

      // Xác nhận dữ liệu cũ + liên kết thể loại vẫn nguyên vẹn
      const attached = await legacyDb
        .prepare(`SELECT link_id, list_id FROM saved_link_list_items WHERE link_id = 'link-old'`)
        .first<{ link_id: string; list_id: string }>();
      expect(attached).toEqual({ link_id: 'link-old', list_id: 'list-old' });

      // Xác nhận đã chèn được nền tảng mới (instagram, threads, x, reddit, pinterest)
      await legacyDb
        .prepare(
          `INSERT INTO saved_links (id, platform, url, canonical_key, title, created_at, updated_at)
           VALUES ('link-ig', 'instagram', 'https://www.instagram.com/reel/AbCdEf12/', 'ig:AbCdEf12', 'Reels mới', ?, ?)`
        )
        .bind(now, now)
        .run();
      const igRow = await legacyDb
        .prepare(`SELECT platform FROM saved_links WHERE id = 'link-ig'`)
        .first<{ platform: string }>();
      expect(igRow?.platform).toBe('instagram');
    } finally {
      legacyDb.close();
    }
  });

  it('chỉ tải từ tên miền được phép (không đi theo chuyển hướng ra ngoài)', async () => {
    const calls = installFetchMock((url) => {
      if (url === 'https://fb.watch/evil/') {
        return new Response(null, { status: 302, headers: { Location: 'http://169.254.169.254/latest/meta-data' } });
      }
      return new Response('', { status: 404 });
    });
    const { status, body } = await save('https://fb.watch/evil/');
    expect(status).toBe(201);
    expect(body.link.url).toBe('https://fb.watch/evil/');
    expect(calls.some((u) => u.includes('169.254'))).toBe(false);
  });
});

describe('cleanFacebookTitle', () => {
  it('bỏ số lượt xem, cảm xúc và đuôi | Facebook', () => {
    expect(
      cleanFacebookTitle('2,8 triệu lượt xem · 1,3K cảm xúc | How to share with just friends. | Facebook')
    ).toBe('How to share with just friends.');
    expect(cleanFacebookTitle('Facebook')).toBeNull();
    expect(cleanFacebookTitle('Bếp nhà Mơ | Facebook')).toBe('Bếp nhà Mơ');
  });
});

describe('readOpenGraph', () => {
  it('đọc thẻ og bất kể thứ tự thuộc tính, lấy giá trị đầu tiên', () => {
    const og = readOpenGraph(
      `<meta property="og:title" content="A &#039;b&#x27;"><meta content='x.jpg' property='og:image'><meta property="og:title" content="sau">`
    );
    expect(og['og:title']).toBe("A 'b'");
    expect(og['og:image']).toBe('x.jpg');
  });
});
