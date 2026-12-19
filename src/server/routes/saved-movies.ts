import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import {
  buildMovieCanonicalKey,
  normalizeMovieNetwork
} from '../../shared/movie-catalog';
import {
  CreateSavedMovieSchema,
  UpdateSavedMovieSchema
} from '../../shared/schemas';
import type {
  MovieKind,
  MoviePosterSource,
  MovieRegion,
  MovieWatchStatus,
  SavedMovie
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import {
  downloadMoviePosterBytes,
  optimizePosterUrl,
  searchMovieCatalog
} from '../domain/movie-metadata';
import {
  deleteStoredMedia,
  MAX_LINK_THUMBNAIL_BYTES,
  storeLinkThumbnail
} from '../storage/media-store';

export const savedMovieRoutes = new Hono<{ Bindings: Env }>();

const SOFT_DELETE_RETENTION_DAYS = 30;

interface SavedMovieRow {
  id: string;
  external_source: string;
  external_id: string | null;
  canonical_key: string;
  title: string;
  original_title: string | null;
  year: number | null;
  kind: MovieKind;
  region: MovieRegion;
  network: string;
  poster_url: string | null;
  poster_file_id: string | null;
  poster_source: MoviePosterSource;
  watch_status: MovieWatchStatus;
  is_favorite: number;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapMovieRow(row: SavedMovieRow): SavedMovie {
  const posterUrl =
    row.poster_url?.startsWith('/api/media/')
      ? row.poster_url
      : sanitizeHttpUrl(row.poster_url);

  return {
    id: row.id,
    externalSource: row.external_source,
    externalId: row.external_id,
    canonicalKey: row.canonical_key,
    title: row.title,
    originalTitle: row.original_title,
    year: row.year,
    kind: row.kind,
    region: row.region,
    network: row.network,
    posterUrl,
    posterSource: row.poster_source,
    watchStatus: row.watch_status,
    isFavorite: row.is_favorite === 1,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function purgeOldSoftDeletedMovies(env: Env): Promise<void> {
  const db = env.DB;
  const cutoff = new Date(Date.now() - SOFT_DELETE_RETENTION_DAYS * 86_400_000).toISOString();
  const expired = await db
    .prepare(`SELECT id, poster_file_id, poster_url FROM saved_movies WHERE deleted_at IS NOT NULL AND deleted_at < ?`)
    .bind(cutoff)
    .all<{ id: string; poster_file_id: string | null; poster_url: string | null }>();

  if (expired.results.length === 0) return;
  for (const row of expired.results) {
    if (row.poster_file_id) {
      await deleteStoredMedia(env, row.poster_file_id, row.poster_url ?? undefined).catch(() => undefined);
    }
  }
  await db
    .prepare(`DELETE FROM saved_movies WHERE deleted_at IS NOT NULL AND deleted_at < ?`)
    .bind(cutoff)
    .run();
}

savedMovieRoutes.get('/movies', async (c) => {
  await purgeOldSoftDeletedMovies(c.env);
  const rows = await c.env.DB.prepare(
    `SELECT * FROM saved_movies WHERE deleted_at IS NULL ORDER BY is_favorite DESC, created_at DESC`
  ).all<SavedMovieRow>();
  return c.json({ movies: rows.results.map(mapMovieRow) });
});

savedMovieRoutes.get('/movies/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  if (q.length < 2) {
    return c.json({ results: [], source: 'empty' });
  }
  const res = await searchMovieCatalog(c.env, q.slice(0, 120));
  return c.json(res);
});

savedMovieRoutes.post('/movies', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateSavedMovieSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_MOVIE', message: 'Thông tin phim chưa hợp lệ.' }, 400);
  }

  const input = parsed.output;
  const canonicalKey = buildMovieCanonicalKey({
    externalSource: input.externalSource,
    externalId: input.externalId,
    title: input.title,
    year: input.year
  });
  const nowIso = new Date().toISOString();

  // Kiểm tra trùng (hoặc khôi phục nếu phim từng bị xoá mềm)
  const existing = await c.env.DB.prepare(
    `SELECT * FROM saved_movies WHERE canonical_key = ?`
  )
    .bind(canonicalKey)
    .first<SavedMovieRow>();

  if (existing && !existing.deleted_at) {
    return c.json({ ok: true, duplicate: true, restored: false, movie: mapMovieRow(existing) });
  }

  if (existing && existing.deleted_at) {
    await c.env.DB.prepare(
      `UPDATE saved_movies SET deleted_at = NULL, updated_at = ? WHERE id = ?`
    )
      .bind(nowIso, existing.id)
      .run();
    const restoredRow = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
      .bind(existing.id)
      .first<SavedMovieRow>();
    return c.json({ ok: true, duplicate: false, restored: true, movie: mapMovieRow(restoredRow!) });
  }

  // Tải ảnh poster về lưu trực tiếp trên máy chủ để không lo hỏng link ảnh ngoài
  let posterUrl: string | null = optimizePosterUrl(input.posterUrl);
  let posterFileId: string | null = null;
  let posterSource: MoviePosterSource = posterUrl ? 'auto' : 'none';

  if (posterUrl) {
    const posterBytes = await downloadMoviePosterBytes(posterUrl);
    if (posterBytes) {
      try {
        const stored = await storeLinkThumbnail(c.env, posterBytes);
        posterFileId = stored.fileId;
        posterUrl = stored.imageUrl;
        posterSource = 'auto';
      } catch {
        // Giữ URL ngoài đã được làm sạch nếu kho ảnh đầy hoặc lỗi tạm thời
      }
    }
  }

  const id = `mov-${crypto.randomUUID()}`;
  const cleanNetwork = normalizeMovieNetwork(input.network, input.kind);

  await c.env.DB.prepare(
    `INSERT INTO saved_movies
     (id, external_source, external_id, canonical_key, title, original_title, year, kind, region, network,
      poster_url, poster_file_id, poster_source, watch_status, is_favorite, note, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  )
    .bind(
      id,
      input.externalSource,
      input.externalId ?? null,
      canonicalKey,
      input.title,
      input.originalTitle ?? null,
      input.year ?? null,
      input.kind,
      input.region,
      cleanNetwork,
      posterUrl,
      posterFileId,
      posterSource,
      input.watchStatus,
      input.isFavorite ? 1 : 0,
      input.note ?? null,
      nowIso,
      nowIso
    )
    .run();

  const created = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();

  return c.json({ ok: true, duplicate: false, restored: false, movie: mapMovieRow(created!) }, 201);
});

savedMovieRoutes.patch('/movies/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT * FROM saved_movies WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<SavedMovieRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phim này.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateSavedMovieSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PATCH', message: 'Thông tin cập nhật chưa hợp lệ.' }, 400);
  }

  const p = parsed.output;
  const nowIso = new Date().toISOString();
  const nextTitle = p.title ?? existing.title;
  const nextOrig = p.originalTitle !== undefined ? p.originalTitle : existing.original_title;
  const nextYear = p.year !== undefined ? p.year : existing.year;
  const nextKind = p.kind ?? existing.kind;
  const nextRegion = p.region ?? existing.region;
  const rawNetwork = p.network !== undefined ? p.network : existing.network;
  const nextNetwork = normalizeMovieNetwork(rawNetwork, nextKind);
  const nextStatus = p.watchStatus ?? existing.watch_status;
  const nextFav = p.isFavorite !== undefined ? (p.isFavorite ? 1 : 0) : existing.is_favorite;
  const nextNote = p.note !== undefined ? p.note : existing.note;

  // Cập nhật lại canonical_key khi phim thêm thủ công đổi tên hoặc năm phát hành (tránh lệch chống trùng)
  let nextCanonicalKey = existing.canonical_key;
  if (
    existing.external_source === 'manual' &&
    (nextTitle !== existing.title || nextYear !== existing.year)
  ) {
    const candidateKey = buildMovieCanonicalKey({
      externalSource: 'manual',
      externalId: null,
      title: nextTitle,
      year: nextYear
    });
    if (candidateKey !== existing.canonical_key) {
      const collision = await c.env.DB.prepare(
        `SELECT id FROM saved_movies WHERE canonical_key = ? AND id != ?`
      )
        .bind(candidateKey, id)
        .first<{ id: string }>();
      if (!collision) {
        nextCanonicalKey = candidateKey;
      }
    }
  }

  await c.env.DB.prepare(
    `UPDATE saved_movies
     SET canonical_key = ?, title = ?, original_title = ?, year = ?, kind = ?, region = ?, network = ?,
         watch_status = ?, is_favorite = ?, note = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextCanonicalKey,
      nextTitle,
      nextOrig,
      nextYear,
      nextKind,
      nextRegion,
      nextNetwork,
      nextStatus,
      nextFav,
      nextNote,
      nowIso,
      id
    )
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();
  return c.json({ ok: true, movie: mapMovieRow(updated!) });
});

savedMovieRoutes.delete('/movies/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id FROM saved_movies WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string }>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phim này.' }, 404);
  }
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE saved_movies SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(nowIso, nowIso, id)
    .run();
  return c.json({ ok: true });
});

savedMovieRoutes.post('/movies/:id/restore', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phim để hoàn tác.' }, 404);
  }
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE saved_movies SET deleted_at = NULL, updated_at = ? WHERE id = ?`)
    .bind(nowIso, id)
    .run();
  const restored = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();
  return c.json({ ok: true, movie: mapMovieRow(restored!) });
});

savedMovieRoutes.post('/movies/:id/poster', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT * FROM saved_movies WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<SavedMovieRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phim này.' }, 404);
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ error: 'INVALID_FORM', message: 'Không đọc được ảnh tải lên.' }, 400);
  }

  const image = form.get('image');
  if (!(image instanceof File)) {
    return c.json({ error: 'IMAGE_REQUIRED', message: 'Hãy chọn hoặc dán một file ảnh.' }, 400);
  }
  if (image.size === 0 || image.size > MAX_LINK_THUMBNAIL_BYTES) {
    return c.json({ error: 'IMAGE_TOO_LARGE', message: 'Ảnh poster tối đa 400 KB.' }, 400);
  }

  let stored: { fileId: string; imageUrl: string };
  try {
    stored = await storeLinkThumbnail(c.env, new Uint8Array(await image.arrayBuffer()));
  } catch {
    return c.json({ error: 'INVALID_IMAGE', message: 'Định dạng ảnh chưa hợp lệ (chỉ nhận JPG, PNG, WebP).' }, 400);
  }

  if (existing.poster_file_id) {
    await deleteStoredMedia(c.env, existing.poster_file_id, existing.poster_url ?? undefined);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE saved_movies SET poster_url = ?, poster_file_id = ?, poster_source = 'manual', updated_at = ? WHERE id = ?`
  )
    .bind(stored.imageUrl, stored.fileId, nowIso, id)
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();
  return c.json({ ok: true, movie: mapMovieRow(updated!) });
});

savedMovieRoutes.delete('/movies/:id/poster', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT * FROM saved_movies WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<SavedMovieRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phim này.' }, 404);
  }

  if (existing.poster_file_id) {
    await deleteStoredMedia(c.env, existing.poster_file_id, existing.poster_url ?? undefined);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE saved_movies SET poster_url = NULL, poster_file_id = NULL, poster_source = 'none', updated_at = ? WHERE id = ?`
  )
    .bind(nowIso, id)
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM saved_movies WHERE id = ?`)
    .bind(id)
    .first<SavedMovieRow>();
  return c.json({ ok: true, movie: mapMovieRow(updated!) });
});
