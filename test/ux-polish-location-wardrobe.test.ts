import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import {
  DEFAULT_PROFILE_DNA,
  ensureDatabaseReady,
  resetSchemaReadyFlagForTests
} from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import {
  DANANG_STARTER_CLOSET,
  STARTER_PHOTO_VERSION,
  classifyDaNangClimate,
  filterAndBuildOutfits,
  starterPhotoFileId,
  starterPhotoUrl
} from '../src/server/domain/danang-outfit';
import { buildOpenMeteoUrlForCoords } from '../src/server/domain/danang-weather';
import {
  VIETNAM_AREA_PRESETS,
  findNearestVietnamPreset,
  resolveEffectiveLocation
} from '../src/shared/city';
import type { ProfileDna, WardrobeItem, WeatherSnapshot } from '../src/shared/types';

function makeWeather(overrides: Partial<WeatherSnapshot> = {}): WeatherSnapshot {
  return {
    tempCurrentC: 27,
    tempMinC: 24,
    tempMaxC: 30,
    apparentTempC: 29,
    humidityPct: 72,
    maxRainProbPct: 15,
    precipSumMm: 0.4,
    uvIndexMax: 7,
    peakRainHours: [],
    hourlySample: [
      { hour: '08:00', tempC: 26, rainProb: 10, precipMm: 0 },
      { hour: '14:00', tempC: 30, rainProb: 15, precipMm: 0.2 }
    ],
    source: 'open_meteo_live',
    fetchedAt: '2026-12-15T00:00:00.000Z',
    ...overrides
  };
}

describe('UX Polish: GPS/Vietnam Location, Flat-Lay Wardrobe & Photo Replacement', () => {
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
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
    };
    cookie = await loginAsDevOwner(env);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    closeDb?.();
  });

  it('resolves GPS & Vietnam custom areas accurately and classifies climate by latitude/altitude', () => {
    const defaultLoc = resolveEffectiveLocation(undefined);
    expect(defaultLoc.name).toBe('Đà Nẵng');
    expect(defaultLoc.source).toBe('preset');
    expect(defaultLoc.latitude).toBeCloseTo(16.0544, 3);

    const hanoiLoc = resolveEffectiveLocation({
      city: 'danang',
      locationName: 'Hà Nội',
      latitude: 21.0285,
      longitude: 105.8542,
      locationSource: 'search'
    });
    expect(hanoiLoc.name).toBe('Hà Nội');
    expect(hanoiLoc.hasCoolSeason).toBe(true);
    expect(hanoiLoc.isSouthern).toBe(false);
    expect(buildOpenMeteoUrlForCoords(hanoiLoc.latitude, hanoiLoc.longitude)).toContain(
      'latitude=21.0285'
    );

    const dalatLoc = resolveEffectiveLocation({
      city: 'hcm',
      locationName: 'Đà Lạt, Lâm Đồng',
      latitude: 11.9404,
      longitude: 108.4583,
      locationSource: 'gps'
    });
    expect(dalatLoc.name).toBe('Đà Lạt, Lâm Đồng');
    expect(dalatLoc.hasCoolSeason).toBe(true);
    expect(dalatLoc.isSouthern).toBe(false);
    const dalatClimate = classifyDaNangClimate(
      makeWeather({ tempCurrentC: 18, tempMinC: 15, tempMaxC: 23, apparentTempC: 18 }),
      12,
      dalatLoc
    );
    expect(dalatClimate.mode).toBe('cool_humid');

    const nearestToCanTho = findNearestVietnamPreset(10.03, 105.78);
    expect(nearestToCanTho.name).toBe('Cần Thơ');
    expect(VIETNAM_AREA_PRESETS.length).toBeGreaterThanOrEqual(10);
  });

  it('PUT /api/location persists custom GPS/area and updates /api/weather/public + /api/location/search', async () => {
    const searchRes = await app.request(
      'http://localhost/api/location/search?q=Da%20Lat',
      { headers: { Cookie: cookie } },
      env
    );
    expect(searchRes.status).toBe(200);
    const searchData = (await searchRes.json()) as {
      results: Array<{ name: string; latitude: number; longitude: number }>;
    };
    expect(searchData.results.length).toBeGreaterThan(0);
    expect(searchData.results.some((r) => r.name.includes('Đà Lạt'))).toBe(true);

    const updateRes = await app.request(
      'http://localhost/api/location',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          locationName: 'Quận 1, TP. Hồ Chí Minh',
          latitude: 10.7756,
          longitude: 106.7019,
          locationSource: 'gps'
        })
      },
      env
    );
    expect(updateRes.status).toBe(200);
    const updateBody = (await updateRes.json()) as {
      ok: boolean;
      location: { name: string; source: string; latitude: number; longitude: number };
    };
    expect(updateBody.ok).toBe(true);
    expect(updateBody.location.name).toBe('Quận 1, TP. Hồ Chí Minh');
    expect(updateBody.location.source).toBe('gps');

    const publicWeatherRes = await app.request('http://localhost/api/weather/public', {}, env);
    expect(publicWeatherRes.status).toBe(200);
    const publicWeather = (await publicWeatherRes.json()) as {
      cityName: string;
      locationKey?: string;
    };
    expect(publicWeather.cityName).toBe('Quận 1, TP. Hồ Chí Minh');
    expect(publicWeather.locationKey).toContain('10.7756');

    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(briefingRes.status).toBe(200);
    const briefing = (await briefingRes.json()) as {
      cityName?: string;
      location?: { name: string; source: string };
    };
    expect(briefing.cityName).toBe('Quận 1, TP. Hồ Chí Minh');
    expect(briefing.location?.source).toBe('gps');

    // Reset back to Đà Nẵng preset for isolation
    const resetRes = await app.request(
      'http://localhost/api/location',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          locationName: 'Đà Nẵng',
          latitude: 16.0544,
          longitude: 108.2022,
          locationSource: 'preset'
        })
      },
      env
    );
    expect(resetRes.status).toBe(200);
  });

  it('ships 10 real RIFF/WEBP starter studio photos on disk and pairs formal tops with formal bottoms cleanly', () => {
    const starterDir = path.resolve(process.cwd(), 'public', 'wardrobe-starter');
    for (const seed of DANANG_STARTER_CLOSET) {
      const filePath = path.join(starterDir, `${seed.id}.webp`);
      expect(fs.existsSync(filePath)).toBe(true);
      const bytes = fs.readFileSync(filePath);
      expect(bytes.length).toBeGreaterThan(2000);
      expect(bytes.length).toBeLessThan(60 * 1024);
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
      expect(starterPhotoUrl(seed.id)).toBe(`/wardrobe-starter/${seed.id}.webp`);
    }

    const wardrobeItems: WardrobeItem[] = DANANG_STARTER_CLOSET.map((seed) => {
      const fileId = starterPhotoFileId(seed.id);
      return {
        id: seed.id,
        name: seed.name,
        category: seed.category,
        imageUrl: starterPhotoUrl(seed.id),
        imageFileId: fileId,
        bgRemoved: false,
        colorPrimary: seed.colorPrimary,
        material: seed.material,
        warmthLevel: seed.warmthLevel,
        waterSafe: seed.waterSafe,
        hemClearance: seed.hemClearance,
        formality: seed.formality,
        climateModes: seed.climateModes,
        status: 'active',
        washUntilDateVn: null,
        isCleanToday: true,
        wearCount: 0,
        lastWornDateVn: null,
        createdAt: '2026-12-15T00:00:00.000Z'
      };
    });

    const dna: ProfileDna = {
      ...DEFAULT_PROFILE_DNA,
      updatedAt: '2026-12-15T00:00:00.000Z'
    };

    const { outfitPicks } = filterAndBuildOutfits({
      allItems: wardrobeItems,
      todayVn: '2026-12-15',
      climateMode: 'dry_warm',
      weather: makeWeather(),
      dna,
      calendarEvents: [
        {
          id: 'ev-meet',
          dateVn: '2026-12-15',
          eventUid: 'ev-meet',
          timeSlot: '09:00-10:30',
          privateTitle: 'Họp sản phẩm với team',
          sanitizedCategory: 'work_meeting',
          locationMode: 'indoor',
          formality: 'smart_casual'
        }
      ]
    });

    expect(outfitPicks.length).toBeGreaterThanOrEqual(1);
    const primary = outfitPicks[0];
    const bottom = primary.items.find((it) => it.category === 'bottom');
    expect(bottom?.id).not.toBe('seed-bottom-short-black');
    const shoes = primary.items.find((it) => it.category === 'shoes');
    expect(shoes?.id).not.toBe('seed-shoes-sandal');
  });

  it('migrates legacy file-seed-* SVG rows to starter-photo-v4, replaces photo, and deletes untouched demo items safely', async () => {
    // 1. Seed starter wardrobe -> should write starter-photo-v4-* + /wardrobe-starter/*.webp
    const seedRes = await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      {
        method: 'POST',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(seedRes.status).toBe(200);
    const seedJson = (await seedRes.json()) as { ok: boolean; count: number; added: number };
    expect(seedJson.ok).toBe(true);
    expect(seedJson.count).toBe(DANANG_STARTER_CLOSET.length);

    const sampleItem = await env.DB.prepare(
      `SELECT id, image_file_id, image_url, bg_removed FROM wardrobe_items WHERE id = 'seed-top-linen-cream'`
    ).first<{ id: string; image_file_id: string; image_url: string; bg_removed: number }>();
    expect(sampleItem?.image_file_id).toBe(`starter-${STARTER_PHOTO_VERSION}-seed-top-linen-cream`);
    expect(sampleItem?.image_url).toBe('/wardrobe-starter/seed-top-linen-cream.webp');
    expect(sampleItem?.bg_removed).toBe(0);

    // 2. Simulate legacy SVG row (file-v2-seed-top-linen-cream) and confirm bootstrap auto-migrates it
    await env.DB.prepare(
      `UPDATE wardrobe_items SET image_file_id = 'file-v2-seed-top-linen-cream', image_url = '/api/media/file-v2-seed-top-linen-cream', bg_removed = 1 WHERE id = 'seed-top-linen-cream'`
    ).run();
    resetSchemaReadyFlagForTests();
    await ensureDatabaseReady(env.DB);
    const migrated = await env.DB.prepare(
      `SELECT image_file_id, image_url, bg_removed FROM wardrobe_items WHERE id = 'seed-top-linen-cream'`
    ).first<{ image_file_id: string; image_url: string; bg_removed: number }>();
    expect(migrated?.image_file_id).toBe(starterPhotoFileId('seed-top-linen-cream'));
    expect(migrated?.image_url).toBe(starterPhotoUrl('seed-top-linen-cream'));
    expect(migrated?.bg_removed).toBe(0);

    // 3. Replace photo on one starter item with real user WebP image
    const minimalWebpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
      0x4c, 0x0d, 0x00, 0x00, 0x00, 0x2f, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10, 0x11, 0x11, 0x88,
      0x88, 0xfe, 0x07, 0x00
    ]);
    const form = new FormData();
    form.append('image', new File([minimalWebpBytes], 'garment.webp', { type: 'image/webp' }));
    form.append('bgRemoved', '0');

    const replaceRes = await app.request(
      'http://localhost/api/wardrobe/items/seed-top-linen-cream/image',
      {
        method: 'POST',
        headers: { Cookie: cookie },
        body: form
      },
      env
    );
    expect(replaceRes.status).toBe(200);
    const replacedBody = (await replaceRes.json()) as {
      ok: boolean;
      imageUrl: string;
      imageFileId: string;
    };
    expect(replacedBody.ok).toBe(true);
    expect(replacedBody.imageFileId).toMatch(/^item-/);
    expect(replacedBody.imageUrl).toBe(`/api/media/${replacedBody.imageFileId}`);

    const mediaRes = await app.request(
      `http://localhost/api/media/${encodeURIComponent(replacedBody.imageFileId)}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('content-type')).toBe('image/webp');

    // 4. DELETE /api/wardrobe/seed-demo should delete ONLY the 9 untouched demo items and preserve the 1 custom-photo item
    const clearRes = await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(clearRes.status).toBe(200);
    const clearBody = (await clearRes.json()) as { ok: boolean; deletedCount: number };
    expect(clearBody.ok).toBe(true);
    expect(clearBody.deletedCount).toBe(DANANG_STARTER_CLOSET.length - 1);

    const listAfterClear = await app.request(
      'http://localhost/api/wardrobe/items',
      { headers: { Cookie: cookie } },
      env
    );
    const listData = (await listAfterClear.json()) as { items: WardrobeItem[] };
    expect(listData.items.some((i) => i.id === 'seed-top-linen-cream')).toBe(true);
    expect(listData.items.some((i) => i.id === 'seed-top-polo-navy')).toBe(false);
  });

  it('creates 3-second no-photo swatch items via POST /api/wardrobe/items/quick', async () => {
    const quickRes = await app.request(
      'http://localhost/api/wardrobe/items/quick',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Áo Polo Navy Uniqlo',
          category: 'top',
          colorPrimary: 'Xanh Navy',
          swatchHex: '#1F2D45',
          material: 'linen',
          waterSafe: false,
          hemClearance: 'normal'
        })
      },
      env
    );
    expect(quickRes.status).toBe(201);
    const body = (await quickRes.json()) as { ok: boolean; id: string; item: WardrobeItem };
    expect(body.ok).toBe(true);
    expect(body.item.imageFileId).toBe('swatch:#1F2D45');
    expect(body.item.imageUrl).toBe('');
    expect(body.item.climateModes).toContain('extreme_heat');
  });

  it('extracts garment metadata from public URLs and blocks SSRF private/loopback addresses', async () => {
    // 1. SSRF rejection checks
    for (const blockedUrl of [
      'http://127.0.0.1/secret.jpg',
      'http://localhost:3100/api/health',
      'http://169.254.169.254/latest/meta-data/',
      'http://192.168.1.10/item.png'
    ]) {
      const badRes = await app.request(
        'http://localhost/api/wardrobe/extract-url',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ url: blockedUrl })
        },
        env
      );
      expect(badRes.status).toBe(400);
    }

    // 2. Public product page OG extraction
    const fakeJpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u === 'https://shop.example.com/p/ao-khoac-gio-reu') {
        return new Response(
          `<html><head>
            <meta property="og:title" content="Áo Khoác Gió Chống Nước Xanh Rêu | Example Shop" />
            <meta property="og:image" content="https://cdn.example.com/img/jacket.jpg" />
          </head><body></body></html>`,
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      if (u === 'https://cdn.example.com/img/jacket.jpg') {
        return new Response(fakeJpegBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' }
        });
      }
      return new Response('not found', { status: 404 });
    });

    const okRes = await app.request(
      'http://localhost/api/wardrobe/extract-url',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ url: 'https://shop.example.com/p/ao-khoac-gio-reu' })
      },
      env
    );
    expect(okRes.status).toBe(200);
    const extracted = (await okRes.json()) as {
      title: string;
      imageDataUrl: string | null;
      sourceHost: string;
      guessed: { category: string; material: string; waterSafe: boolean };
    };
    expect(extracted.sourceHost).toBe('shop.example.com');
    expect(extracted.title).toContain('Áo Khoác Gió');
    expect(extracted.imageDataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect(extracted.guessed.category).toBe('outerwear');
    expect(extracted.guessed.waterSafe).toBe(true);
  });
});
