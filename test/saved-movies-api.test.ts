import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import {
  buildMovieCanonicalKey,
  inferMovieRegion,
  normalizeMovieNetwork
} from '../src/shared/movie-catalog';
import {
  isAllowedMovieHost,
  optimizePosterUrl
} from '../src/server/domain/movie-metadata';
import type { MovieSearchCandidate, SavedMovie } from '../src/shared/types';

// Ảnh JPEG tối thiểu hợp lệ để qua kiểm tra magic bytes của storeLinkThumbnail
const FAKE_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01
]);

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function installFetchMock(handler: FetchHandler) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push(url);
    return handler(url, init);
  });
  return calls;
}

const defaultMovieMock: FetchHandler = (url) => {
  // 1. IMDb Suggestion cho "Nữ hoàng nước mắt" -> "nu hoang nuoc mat"
  if (url.startsWith('https://v3.sg.media-imdb.com/suggestion/x/nu%20hoang%20nuoc%20mat.json')) {
    return jsonResponse({
      d: [
        {
          id: 'tt27668559',
          l: 'Queen of Tears',
          q: 'TV series',
          qid: 'tvSeries',
          y: 2024,
          s: 'Kim Soo-hyun, Kim Ji-won',
          i: {
            imageUrl: 'https://m.media-amazon.com/images/M/MV5BQUEEN._V1_.jpg',
            width: 1000,
            height: 1500
          }
        }
      ]
    });
  }

  // 2. Wikipedia tiếng Việt
  if (url.startsWith('https://vi.wikipedia.org/w/api.php')) {
    return jsonResponse({
      query: {
        pages: {
          '101': {
            title: 'Nữ hoàng nước mắt',
            pageprops: { wikibase_item: 'Q116976613' }
          }
        }
      }
    });
  }

  // 3. Wikidata CirrusSearch & wbgetentities
  if (url.startsWith('https://www.wikidata.org/w/api.php')) {
    const u = new URL(url);
    if (u.searchParams.get('list') === 'search') {
      return jsonResponse({
        query: { search: [{ title: 'Q116976613' }] }
      });
    }
    const ids = u.searchParams.get('ids') ?? '';
    if (ids.includes('Q116976613')) {
      return jsonResponse({
        entities: {
          Q116976613: {
            id: 'Q116976613',
            labels: {
              vi: { value: 'Nữ hoàng nước mắt' },
              en: { value: 'Queen of Tears' }
            },
            claims: {
              P345: [{ mainsnak: { datavalue: { value: 'tt27668559' } } }],
              P495: [{ mainsnak: { datavalue: { value: { id: 'Q884' } } } }],
              P449: [{ mainsnak: { datavalue: { value: { id: 'Q486319' } } } }]
            }
          }
        }
      });
    }
    if (ids.includes('Q486319')) {
      return jsonResponse({
        entities: {
          Q486319: {
            id: 'Q486319',
            labels: { vi: { value: 'tvN' }, en: { value: 'tvN' } }
          }
        }
      });
    }
    return jsonResponse({ entities: {} });
  }

  // 4. TVmaze lookup theo IMDb ID (có redirect 301 giống môi trường thực tế)
  if (url === 'https://api.tvmaze.com/lookup/shows?imdb=tt27668559') {
    return new Response(null, {
      status: 301,
      headers: { Location: 'https://api.tvmaze.com/shows/67530' }
    });
  }
  if (url === 'https://api.tvmaze.com/shows/67530') {
    return jsonResponse({
      name: 'Queen of Tears',
      language: 'Korean',
      premiered: '2024-03-09',
      network: { name: 'tvN', country: { code: 'KR' } },
      webChannel: null
    });
  }

  // 5. AniList GraphQL
  if (url === 'https://graphql.anilist.co') {
    return jsonResponse({ data: { Page: { media: [] } } });
  }

  // 6. Tải ảnh Poster Amazon đã tối ưu kích thước _V1_UX500_.jpg
  if (url === 'https://m.media-amazon.com/images/M/MV5BQUEEN._V1_UX500_.jpg') {
    return new Response(FAKE_JPEG, {
      status: 200,
      headers: { 'Content-Type': 'image/jpeg' }
    });
  }

  return new Response('not found', { status: 404 });
};

describe('Tủ Phim (/api/movies) — tự lấy poster, phân loại Quốc gia & Đài truyền hình', () => {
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
    const res = await app.request('http://localhost/api/movies', {}, env);
    expect(res.status).toBe(401);
  });

  it('nhận diện chuẩn Khu vực Quốc gia, Đài phát sóng và tối ưu URL poster', () => {
    expect(inferMovieRegion({ countryCodes: ['KR'] })).toBe('han_quoc');
    expect(inferMovieRegion({ network: 'Tencent QQ' })).toBe('trung_quoc');
    expect(inferMovieRegion({ network: 'VTV3' })).toBe('viet_nam');
    expect(inferMovieRegion({ language: 'Japanese' })).toBe('nhat_ban');
    expect(inferMovieRegion({ countryCodes: ['US'] })).toBe('au_my');
    expect(inferMovieRegion({ network: 'GMM 25' })).toBe('thai_lan');

    expect(normalizeMovieNetwork('Tencent QQ', 'series')).toBe('Tencent Video (WeTV)');
    expect(normalizeMovieNetwork('CCTV-8', 'series')).toBe('CCTV');
    expect(normalizeMovieNetwork('VTV3', 'series')).toBe('VTV');
    expect(normalizeMovieNetwork('HBO Max', 'series')).toBe('HBO / Max');
    expect(normalizeMovieNetwork(null, 'movie')).toBe('Chiếu rạp');

    expect(
      optimizePosterUrl('https://m.media-amazon.com/images/M/MV5BTEST._V1_.jpg')
    ).toBe('https://m.media-amazon.com/images/M/MV5BTEST._V1_UX500_.jpg');

    expect(isAllowedMovieHost('https://m.media-amazon.com/images/M/MV5BTEST.jpg')).toBe(true);
    expect(isAllowedMovieHost('https://evil.example.com/poster.jpg')).toBe(false);
    expect(buildMovieCanonicalKey({ externalSource: 'imdb', externalId: 'tt27668559', title: 'X' })).toBe(
      'imdb:tt27668559'
    );
  });

  it('tìm phim tiếng Việt tự ghép đúng Tên Việt + Tên gốc + Poster + Hàn Quốc + đài tvN', async () => {
    installFetchMock(defaultMovieMock);

    const res = await call('/api/movies/search?q=' + encodeURIComponent('Nữ hoàng nước mắt'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: MovieSearchCandidate[]; source: string };
    expect(body.results.length).toBeGreaterThan(0);

    const top = body.results[0];
    expect(top.externalId).toBe('tt27668559');
    expect(top.title).toBe('Nữ hoàng nước mắt');
    expect(top.originalTitle).toBe('Queen of Tears');
    expect(top.year).toBe(2024);
    expect(top.kind).toBe('series');
    expect(top.region).toBe('han_quoc');
    expect(top.network).toBe('tvN');
    expect(top.posterUrl).toBe('https://m.media-amazon.com/images/M/MV5BQUEEN._V1_UX500_.jpg');
  });

  it('lưu phim tự tải bản sao ảnh poster về /api/media/, chống trùng, sửa đài/trạng thái, xoá & hoàn tác', async () => {
    installFetchMock(defaultMovieMock);

    // 1. Lưu phim từ kết quả tìm kiếm
    const createRes = await call('/api/movies', {
      method: 'POST',
      body: JSON.stringify({
        externalSource: 'imdb',
        externalId: 'tt27668559',
        title: 'Nữ hoàng nước mắt',
        originalTitle: 'Queen of Tears',
        year: 2024,
        kind: 'series',
        region: 'han_quoc',
        network: 'tvN',
        posterUrl: 'https://m.media-amazon.com/images/M/MV5BQUEEN._V1_.jpg',
        watchStatus: 'watching',
        isFavorite: true,
        note: 'Phim Hàn cuốn nhất đầu năm'
      })
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      ok: true;
      duplicate: boolean;
      movie: SavedMovie;
    };
    expect(createdBody.duplicate).toBe(false);
    expect(createdBody.movie.posterUrl).toMatch(/^\/api\/media\/link-/);
    expect(createdBody.movie.posterSource).toBe('auto');
    expect(createdBody.movie.region).toBe('han_quoc');
    expect(createdBody.movie.network).toBe('tvN');

    // Kiểm tra file ảnh poster đã lưu thật sự tải được qua /api/media/:fileId
    const mediaRes = await call(createdBody.movie.posterUrl!);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('Content-Type')).toBe('image/jpeg');

    // 2. Gửi trùng cùng mã IMDb -> báo duplicate: true, không tạo bản ghi thứ 2
    const dupRes = await call('/api/movies', {
      method: 'POST',
      body: JSON.stringify({
        externalSource: 'imdb',
        externalId: 'tt27668559',
        title: 'Queen of Tears',
        kind: 'series',
        region: 'han_quoc',
        network: 'Netflix'
      })
    });
    expect(dupRes.status).toBe(200);
    const dupBody = (await dupRes.json()) as { duplicate: boolean; movie: SavedMovie };
    expect(dupBody.duplicate).toBe(true);
    expect(dupBody.movie.id).toBe(createdBody.movie.id);

    // 3. Cập nhật đài phát sóng và trạng thái xem (PATCH)
    const patchRes = await call(`/api/movies/${createdBody.movie.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        network: 'Netflix',
        watchStatus: 'watched'
      })
    });
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as { movie: SavedMovie };
    expect(patchedBody.movie.network).toBe('Netflix');
    expect(patchedBody.movie.watchStatus).toBe('watched');

    // 4. Tải ảnh poster thủ công (POST /api/movies/:id/poster)
    const form = new FormData();
    form.append('image', new File([FAKE_JPEG], 'custom-poster.jpg', { type: 'image/jpeg' }));
    const uploadRes = await call(`/api/movies/${createdBody.movie.id}/poster`, {
      method: 'POST',
      body: form
    });
    expect(uploadRes.status).toBe(200);
    const uploadedBody = (await uploadRes.json()) as { movie: SavedMovie };
    expect(uploadedBody.movie.posterSource).toBe('manual');
    expect(uploadedBody.movie.posterUrl).toMatch(/^\/api\/media\/link-/);

    // 5. Xoá mềm (DELETE) -> danh sách trống -> Hoàn tác (POST /restore) -> quay lại nguyên vẹn
    const delRes = await call(`/api/movies/${createdBody.movie.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);

    const listAfterDel = (await (await call('/api/movies')).json()) as { movies: SavedMovie[] };
    expect(listAfterDel.movies).toHaveLength(0);

    const restoreRes = await call(`/api/movies/${createdBody.movie.id}/restore`, {
      method: 'POST'
    });
    expect(restoreRes.status).toBe(200);

    const listAfterRestore = (await (await call('/api/movies')).json()) as {
      movies: SavedMovie[];
    };
    expect(listAfterRestore.movies).toHaveLength(1);
    expect(listAfterRestore.movies[0].title).toBe('Nữ hoàng nước mắt');
  });

  it('tìm phim truyền hình VTV chưa có mã IMDb ("Mùa hè năm ấy") và giữ đúng thứ tự liên quan tiếng Việt', async () => {
    installFetchMock((url) => {
      if (url.startsWith('https://v3.sg.media-imdb.com/suggestion/x/')) {
        return jsonResponse({ d: [] });
      }
      if (url.startsWith('https://vi.wikipedia.org/w/api.php')) {
        const u = new URL(url);
        if (u.searchParams.get('generator') === 'prefixsearch') {
          return jsonResponse({
            query: {
              pages: {
                '20034573': {
                  index: 1,
                  title: 'Mùa hè năm ấy',
                  extract:
                    'Mùa hè năm ấy (tên cũ: Bạn đời hoàn hảo) là một bộ phim truyền hình Việt Nam do VFC sản xuất, phát sóng trên VTV3 năm 2026.',
                  pageprops: { wikibase_item: 'Q141443510' }
                }
              }
            }
          });
        }
        return jsonResponse({
          query: {
            pages: {
              '20034573': {
                index: 1,
                title: 'Mùa hè năm ấy',
                extract:
                  'Mùa hè năm ấy là một bộ phim truyền hình Việt Nam phát sóng trên VTV3 năm 2026.',
                pageprops: { wikibase_item: 'Q141443510' }
              },
              '19961244': {
                index: 2,
                title: 'Danh sách phim VTV phát sóng năm 2026',
                extract: 'Danh sách các bộ phim phát sóng trên VTV.',
                pageprops: { wikibase_item: 'Q136994951' }
              },
              '12311615': {
                index: 3,
                title: 'Vĩnh biệt mùa hè',
                extract: 'Vĩnh biệt mùa hè là bộ phim điện ảnh Việt Nam năm 1992.',
                pageprops: { wikibase_item: 'Q39073157' }
              }
            }
          }
        });
      }
      if (url.startsWith('https://www.wikidata.org/w/api.php')) {
        const u = new URL(url);
        if (u.searchParams.get('list') === 'search') {
          return jsonResponse({ query: { search: [] } });
        }
        return jsonResponse({
          entities: {
            Q141443510: {
              id: 'Q141443510',
              labels: { vi: { value: 'Mùa hè năm ấy' }, en: { value: 'That Summer' } },
              descriptions: { vi: { value: 'phim truyền hình Việt Nam năm 2026' } },
              claims: {}
            },
            Q136994951: {
              id: 'Q136994951',
              labels: { vi: { value: 'Danh sách phim VTV phát sóng năm 2026' } },
              claims: {}
            },
            Q39073157: {
              id: 'Q39073157',
              labels: { vi: { value: 'Vĩnh biệt mùa hè' }, en: { value: 'Farewell Summer' } },
              claims: {
                P345: [{ mainsnak: { datavalue: { value: 'tt11188104' } } }],
                P495: [{ mainsnak: { datavalue: { value: { id: 'Q881' } } } }]
              }
            }
          }
        });
      }
      if (url.startsWith('https://v3.sg.media-imdb.com/suggestion/t/tt11188104')) {
        return jsonResponse({
          d: [{ id: 'tt11188104', l: 'Farewell Summer', qid: 'movie', y: 1992 }]
        });
      }
      if (url === 'https://graphql.anilist.co') {
        return jsonResponse({ data: { Page: { media: [] } } });
      }
      return new Response('not found', { status: 404 });
    });

    const res = await call('/api/movies/search?q=' + encodeURIComponent('mùa hè năm ấy'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: MovieSearchCandidate[] };
    expect(body.results.length).toBeGreaterThanOrEqual(2);
    // Phim "Mùa hè năm ấy" phải lên vị trí #1 (không bị lọc vì thiếu IMDb và không bị đảo ngược sau Vĩnh biệt mùa hè)
    expect(body.results[0].title).toBe('Mùa hè năm ấy');
    expect(body.results[0].externalSource).toBe('wikipedia');
    expect(body.results[0].kind).toBe('series');
    expect(body.results[0].region).toBe('viet_nam');
    expect(body.results[0].network).toBe('VTV');
    expect(body.results[0].year).toBe(2026);
    // Bài "Danh sách phim VTV..." phải bị loại
    expect(body.results.some((r) => r.title.startsWith('Danh sách'))).toBe(false);
  });
});
