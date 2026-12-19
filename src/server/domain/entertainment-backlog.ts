import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  BacklogPickResult,
  EntertainmentBacklogItem,
  EntertainmentBacklogOverview,
  EntertainmentBacklogStatus,
  EntertainmentDurationBucket,
  EntertainmentMediaType,
  EntertainmentMoodTag,
  MediaSearchCandidate,
  MediaSearchResponse
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import { fetchJsonWithLimits } from '../privacy/safe-fetch';
import { loadActiveLearnedRulesByDomain } from './memory-engine';

export const MAX_BACKLOG_QUEUED = 20;
const MEDIA_CACHE_TTL_MS = 5 * 60 * 1000; // 5 phút (bảo vệ ngưỡng 30 req/phút của AniList)
const NEGATIVE_CACHE_TTL_MS = 90 * 1000; // 90 giây cache kết quả rỗng để giảm tải API
let anilistBackoffUntilMs = 0;

interface BacklogRow {
  id: string;
  title: string;
  media_type: EntertainmentMediaType;
  duration_bucket: EntertainmentDurationBucket;
  mood_tag: EntertainmentMoodTag;
  poster_url: string | null;
  external_source: string | null;
  external_id: string | null;
  notes: string | null;
  status: EntertainmentBacklogStatus;
  completed_at: string | null;
  created_at: string;
}

function mapBacklogRow(row: BacklogRow): EntertainmentBacklogItem {
  return {
    id: row.id,
    title: row.title,
    mediaType: row.media_type,
    durationBucket: row.duration_bucket,
    moodTag: row.mood_tag,
    posterUrl: sanitizeHttpUrl(row.poster_url),
    externalSource: row.external_source,
    externalId: row.external_id,
    notes: row.notes ?? '',
    status: row.status,
    completedAt: row.completed_at,
    createdAt: row.created_at
  };
}

export async function loadEntertainmentBacklog(
  db: HubDatabase
): Promise<EntertainmentBacklogOverview> {
  const { results } = await db
    .prepare(
      `SELECT id, title, media_type, duration_bucket, mood_tag, poster_url, external_source, external_id,
              notes, status, completed_at, created_at
       FROM entertainment_backlog
       ORDER BY CASE status WHEN 'queued' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, created_at DESC`
    )
    .all<BacklogRow>();

  const items = results.map(mapBacklogRow);
  const queuedCount = items.filter((i) => i.status === 'queued').length;
  const completedCount = items.filter((i) => i.status === 'completed').length;

  return {
    items,
    queuedCount,
    completedCount,
    maxQueued: MAX_BACKLOG_QUEUED
  };
}

export async function addBacklogItem(
  db: HubDatabase,
  input: {
    title: string;
    mediaType: EntertainmentMediaType;
    durationBucket: EntertainmentDurationBucket;
    moodTag: EntertainmentMoodTag;
    posterUrl?: string | null;
    externalSource?: string | null;
    externalId?: string | null;
    notes?: string;
  }
): Promise<EntertainmentBacklogItem> {
  const id = `ent-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const safePoster = sanitizeHttpUrl(input.posterUrl);

  await db
    .prepare(
      `INSERT INTO entertainment_backlog
       (id, title, media_type, duration_bucket, mood_tag, poster_url, external_source, external_id, notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`
    )
    .bind(
      id,
      input.title.trim(),
      input.mediaType,
      input.durationBucket,
      input.moodTag,
      safePoster,
      input.externalSource ?? null,
      input.externalId ?? null,
      (input.notes ?? '').trim(),
      nowIso
    )
    .run();

  const row = await db
    .prepare(
      `SELECT id, title, media_type, duration_bucket, mood_tag, poster_url, external_source, external_id,
              notes, status, completed_at, created_at
       FROM entertainment_backlog WHERE id = ?`
    )
    .bind(id)
    .first<BacklogRow>();

  return mapBacklogRow(row!);
}

export async function updateBacklogStatus(
  db: HubDatabase,
  id: string,
  status: EntertainmentBacklogStatus
): Promise<EntertainmentBacklogItem | null> {
  const existing = await db
    .prepare(`SELECT id FROM entertainment_backlog WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) return null;

  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  await db
    .prepare(`UPDATE entertainment_backlog SET status = ?, completed_at = ? WHERE id = ?`)
    .bind(status, completedAt, id)
    .run();

  const row = await db
    .prepare(
      `SELECT id, title, media_type, duration_bucket, mood_tag, poster_url, external_source, external_id,
              notes, status, completed_at, created_at
       FROM entertainment_backlog WHERE id = ?`
    )
    .bind(id)
    .first<BacklogRow>();

  return row ? mapBacklogRow(row) : null;
}

export async function deleteBacklogItem(db: HubDatabase, id: string): Promise<void> {
  await db.prepare(`DELETE FROM entertainment_backlog WHERE id = ?`).bind(id).run();
}

export async function seedStarterBacklog(db: HubDatabase): Promise<{ seeded: number }> {
  const nowIso = new Date().toISOString();
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM entertainment_backlog WHERE status = 'queued'`)
    .first<{ cnt: number }>();

  const remainingSlots = Math.max(0, MAX_BACKLOG_QUEUED - (countRow?.cnt ?? 0));
  if (remainingSlots === 0) return { seeded: 0 };

  const starters: Array<{
    id: string;
    title: string;
    mediaType: EntertainmentMediaType;
    durationBucket: EntertainmentDurationBucket;
    moodTag: EntertainmentMoodTag;
    notes: string;
  }> = [
    {
      id: 'seed-ent-frieren',
      title: 'Frieren: Beyond Journey’s End (1 tập)',
      mediaType: 'anime',
      durationBucket: '30m',
      moodTag: 'chill',
      notes: 'Nhịp nhẹ nhàng, chữa lành sau ngày làm việc dài.'
    },
    {
      id: 'seed-ent-balatro',
      title: 'Balatro (1–2 run nhanh)',
      mediaType: 'game',
      durationBucket: '30m',
      moodTag: 'engaging',
      notes: 'Vào chơi ngay trong 10 giây, dễ dừng đúng giờ ngủ.'
    },
    {
      id: 'seed-ent-dandadan',
      title: 'Dandadan / Solo Leveling (2 tập liền)',
      mediaType: 'anime',
      durationBucket: '60m',
      moodTag: 'engaging',
      notes: 'Nhịp nhanh, hình ảnh mãn nhãn cho tối rảnh 1 tiếng.'
    },
    {
      id: 'seed-ent-dave-diver',
      title: 'Dave the Diver (buổi lặn thư giãn)',
      mediaType: 'game',
      durationBucket: '60m',
      moodTag: 'chill',
      notes: 'Vừa săn cá vừa quản lý quán sushi cực kỳ thư giãn.'
    },
    {
      id: 'seed-ent-perfect-days',
      title: 'Perfect Days (2023)',
      mediaType: 'movie',
      durationBucket: '2h_plus',
      moodTag: 'chill',
      notes: 'Phim điện ảnh tối giản về niềm vui đời thường cuối tuần.'
    },
    {
      id: 'seed-ent-dune2',
      title: 'Dune: Part Two / Interstellar',
      mediaType: 'movie',
      durationBucket: '2h_plus',
      moodTag: 'engaging',
      notes: 'Dành cho tối cuối tuần có trọn 2 tiếng rưỡi tắt điện thoại.'
    }
  ];

  const batchSlice = starters.slice(0, remainingSlots);
  const batchRes = await db.batch(
    batchSlice.map((item) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO entertainment_backlog
           (id, title, media_type, duration_bucket, mood_tag, notes, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)`
        )
        .bind(
          item.id,
          item.title,
          item.mediaType,
          item.durationBucket,
          item.moodTag,
          item.notes,
          nowIso
        )
    )
  );

  const inserted = batchRes.reduce((acc, r) => acc + Number(r.meta.changes ?? 0), 0);
  return { seeded: inserted };
}

interface SavedMoviePickRow {
  id: string;
  title: string;
  kind: 'movie' | 'series' | 'anime';
  poster_url: string | null;
  external_source: string;
  external_id: string | null;
  is_favorite: number;
  note: string | null;
  created_at: string;
}

function mapSavedMovieToBacklogCandidate(row: SavedMoviePickRow): EntertainmentBacklogItem {
  const durationBucket: EntertainmentDurationBucket =
    row.kind === 'anime' ? '30m' : row.kind === 'series' ? '60m' : '2h_plus';
  const noteText = (row.note ?? '').trim();
  const moodTag: EntertainmentMoodTag = /cuốn|kịch tính|gay cấn|trinh thám|hành động|kinh dị|thriller/i.test(
    noteText
  )
    ? 'engaging'
    : /chữa lành|nhẹ|chill|thư giãn|đời thường|slice|hài|tình cảm/i.test(noteText)
      ? 'chill'
      : row.is_favorite === 1 || row.kind === 'movie'
        ? 'engaging'
        : 'chill';
  const posterUrl = row.poster_url?.startsWith('/api/media/')
    ? row.poster_url
    : sanitizeHttpUrl(row.poster_url);

  return {
    id: row.id,
    title: row.title,
    mediaType: row.kind === 'anime' ? 'anime' : 'movie',
    durationBucket,
    moodTag,
    posterUrl,
    externalSource: row.external_source,
    externalId: row.external_id,
    notes: noteText || 'Từ Tủ Phim đã lưu của bạn',
    status: 'queued',
    completedAt: null,
    createdAt: row.created_at
  };
}

export async function pickOneBacklogItem(
  db: HubDatabase,
  input: {
    durationBucket: EntertainmentDurationBucket;
    moodTag: EntertainmentMoodTag;
    excludeIds?: string[];
    mediaTypes?: EntertainmentMediaType[];
  }
): Promise<BacklogPickResult> {
  const [queuedRows, savedMovieRows, fbRows, learnedRules] = await Promise.all([
    db
      .prepare(
        `SELECT id, title, media_type, duration_bucket, mood_tag, poster_url, external_source, external_id,
                notes, status, completed_at, created_at
         FROM entertainment_backlog
         WHERE status = 'queued'
         ORDER BY created_at ASC`
      )
      .all<BacklogRow>(),
    db
      .prepare(
        `SELECT id, title, kind, poster_url, external_source, external_id, is_favorite, note, created_at
         FROM saved_movies
         WHERE deleted_at IS NULL AND watch_status IN ('want', 'watching')
         ORDER BY CASE watch_status WHEN 'watching' THEN 0 ELSE 1 END, is_favorite DESC, created_at DESC`
      )
      .all<SavedMoviePickRow>(),
    db
      .prepare(
        `SELECT target_ref_id, vote, reason_tag
         FROM ai_feedback_events
         WHERE domain = 'entertainment'
         ORDER BY created_at DESC LIMIT 40`
      )
      .all<{ target_ref_id: string | null; vote: number; reason_tag: string | null }>(),
    loadActiveLearnedRulesByDomain(db, ['entertainment'], 6)
  ]);

  const excludeSet = new Set(input.excludeIds ?? []);
  const allowedMedia =
    input.mediaTypes && input.mediaTypes.length > 0 ? new Set(input.mediaTypes) : null;
  const savedMovieIds = new Set(savedMovieRows.results.map((r) => r.id));
  const savedMovieTitles = new Set(
    savedMovieRows.results.map((r) => r.title.trim().toLowerCase())
  );

  const mappedSavedMovies = savedMovieRows.results.map(mapSavedMovieToBacklogCandidate);
  const mappedBacklog = queuedRows.results
    .map(mapBacklogRow)
    .filter((b) => !savedMovieTitles.has(b.title.trim().toLowerCase()));

  const allQueued = [...mappedSavedMovies, ...mappedBacklog].filter((item) =>
    allowedMedia ? allowedMedia.has(item.mediaType) : true
  );
  const candidates = allQueued.filter((item) => !excludeSet.has(item.id));

  if (candidates.length === 0) {
    return {
      item: null,
      matchQuality: 'empty',
      reason:
        allQueued.length === 0
          ? 'Danh sách giải trí đang trống — thêm tối đa 20 tựa hoặc nạp 6 tựa mẫu để chốt nhanh buổi tối.'
          : 'Bạn đã lướt qua hết các tựa khớp bộ lọc hiện tại — bấm chọn lại từ đầu hoặc đổi quỹ thời gian.',
      remainingMatches: 0
    };
  }

  const penaltyByItem = new Map<string, number>();
  for (const fb of fbRows.results) {
    if (!fb.target_ref_id) continue;
    const prev = penaltyByItem.get(fb.target_ref_id) ?? 0;
    penaltyByItem.set(fb.target_ref_id, prev + (fb.vote === 1 ? 15 : -25));
  }

  const preferFastPaced = learnedRules.some((r) =>
    /nhịp cuốn nhanh|tránh mở đầu lê thê|30–60 phút/i.test(r.ruleText)
  );

  const durationOrder: Record<EntertainmentDurationBucket, number> = {
    '30m': 1,
    '60m': 2,
    '2h_plus': 3
  };

  const scored = candidates.map((item) => {
    let score = 100;
    const exactDuration = item.durationBucket === input.durationBucket;
    const exactMood = item.moodTag === input.moodTag;

    if (exactDuration) score += 50;
    else {
      // Ưu tiên món ngắn hơn quỹ thời gian thay vì dài vượt giờ ngủ
      const diff = durationOrder[item.durationBucket] - durationOrder[input.durationBucket];
      score += diff < 0 ? 20 : -20 * diff;
    }

    if (exactMood) score += 40;
    if (savedMovieIds.has(item.id)) score += 30;
    score += penaltyByItem.get(item.id) ?? 0;

    if (preferFastPaced && (item.durationBucket === '30m' || item.moodTag === 'engaging')) {
      score += 8;
    }

    return { item, score, isExact: exactDuration && exactMood };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const exactMatchesCount = scored.filter((s) => s.isExact).length;

  const durationLabel: Record<EntertainmentDurationBucket, string> = {
    '30m': '30 phút',
    '60m': '60 phút',
    '2h_plus': '2 giờ+'
  };
  const moodLabel: Record<EntertainmentMoodTag, string> = {
    chill: 'Nhẹ đầu / Chill',
    engaging: 'Cuốn hút / Tập trung'
  };

  const reason = best.isExact
    ? `Khớp 100% quỹ ${durationLabel[input.durationBucket]} & trạng thái ${moodLabel[input.moodTag]} — mở ngay đỡ tốn 20 phút lướt chọn.`
    : `Chưa còn tựa khớp tuyệt đối, đây là lựa chọn gần nhất (${durationLabel[best.item.durationBucket]} · ${moodLabel[best.item.moodTag]}) không làm lố giờ nghỉ.`;

  return {
    item: best.item,
    matchQuality: best.isExact ? 'exact' : 'close_fallback',
    reason,
    remainingMatches: Math.max(0, (best.isExact ? exactMatchesCount : scored.length) - 1)
  };
}

const LOCAL_MEDIA_CATALOG: MediaSearchCandidate[] = [
  {
    externalSource: 'local_simulation',
    externalId: 'sim-anime-frieren',
    title: 'Sousou no Frieren (Frieren: Beyond Journey’s End)',
    mediaType: 'anime',
    suggestedDuration: '30m',
    suggestedMood: 'chill',
    posterUrl: null,
    subtitle: 'Anime · ~24 phút/tập · Điểm cao, nhịp sâu lắng'
  },
  {
    externalSource: 'local_simulation',
    externalId: 'sim-anime-dandadan',
    title: 'Dandadan',
    mediaType: 'anime',
    suggestedDuration: '30m',
    suggestedMood: 'engaging',
    posterUrl: null,
    subtitle: 'Anime · ~24 phút/tập · Hành động hài nhịp nhanh'
  },
  {
    externalSource: 'local_simulation',
    externalId: 'sim-anime-apothecary',
    title: 'Kusuriya no Hitorigoto (The Apothecary Diaries)',
    mediaType: 'anime',
    suggestedDuration: '30m',
    suggestedMood: 'engaging',
    posterUrl: null,
    subtitle: 'Anime · ~24 phút/tập · Trinh thám nhẹ thông minh'
  },
  {
    externalSource: 'local_simulation',
    externalId: 'sim-movie-perfect-days',
    title: 'Perfect Days (2023)',
    mediaType: 'movie',
    suggestedDuration: '2h_plus',
    suggestedMood: 'chill',
    posterUrl: null,
    subtitle: 'Phim điện ảnh · 124 phút · Đời thường tối giản Tokyo'
  },
  {
    externalSource: 'local_simulation',
    externalId: 'sim-movie-interstellar',
    title: 'Interstellar (2014)',
    mediaType: 'movie',
    suggestedDuration: '2h_plus',
    suggestedMood: 'engaging',
    posterUrl: null,
    subtitle: 'Phim điện ảnh · 169 phút · Khoa học viễn tưởng kinh điển'
  },
  {
    externalSource: 'local_simulation',
    externalId: 'sim-movie-spiderverse',
    title: 'Spider-Man: Across the Spider-Verse',
    mediaType: 'movie',
    suggestedDuration: '2h_plus',
    suggestedMood: 'engaging',
    posterUrl: null,
    subtitle: 'Hoạt hình điện ảnh · 140 phút · Cuốn từ phút đầu'
  }
];

function inferDurationFromMinutes(minutes: number | null | undefined, mediaType: EntertainmentMediaType): EntertainmentDurationBucket {
  if (mediaType === 'anime') {
    if (!minutes || minutes <= 35) return '30m';
    if (minutes <= 75) return '60m';
    return '2h_plus';
  }
  if (!minutes) return '2h_plus';
  if (minutes <= 45) return '30m';
  if (minutes <= 85) return '60m';
  return '2h_plus';
}

export async function searchExternalMediaMetadata(
  env: Env,
  input: { query: string; mediaType: EntertainmentMediaType }
): Promise<MediaSearchResponse> {
  const cleanQuery = input.query.trim().replace(/\s+/g, ' ');
  if (cleanQuery.length < 2) {
    return { results: [], source: 'local_simulation', attribution: null };
  }

  const nowIso = new Date().toISOString();
  const cacheKey = `${input.mediaType}:${cleanQuery.toLowerCase()}`;

  // 1. Luôn kiểm tra cache SQLite 5 phút trước (bảo vệ AniList 30 req/min)
  const cached = await env.DB.prepare(
    `SELECT payload_json, expires_at FROM media_lookup_cache WHERE cache_key = ?`
  )
    .bind(cacheKey)
    .first<{ payload_json: string; expires_at: string }>();

  if (cached && cached.expires_at > nowIso) {
    try {
      const parsed = JSON.parse(cached.payload_json) as {
        results: MediaSearchCandidate[];
        attribution: string | null;
      };
      return {
        results: parsed.results,
        source: 'cache',
        attribution: parsed.attribution
      };
    } catch {
      // Ignore malformed cache row
    }
  }

  // 2. Tra cứu AniList GraphQL cho Anime (miễn phí, không cần key, timeout 3.5s + tôn trọng 429 Retry-After)
  if (input.mediaType === 'anime' && Date.now() >= anilistBackoffUntilMs) {
    try {
      const graphql = `
        query ($search: String) {
          Page(page: 1, perPage: 5) {
            media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
              id
              title { romaji english }
              episodes
              duration
              averageScore
              genres
              coverImage { large }
            }
          }
        }
      `;
      const res = await fetchJsonWithLimits<{
        data?: {
          Page?: {
            media?: Array<{
              id: number;
              title?: { romaji?: string; english?: string };
              episodes?: number | null;
              duration?: number | null;
              averageScore?: number | null;
              genres?: string[];
              coverImage?: { large?: string | null };
            }>;
          };
        };
      }>(
        'https://graphql.anilist.co',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({ query: graphql, variables: { search: cleanQuery } })
        },
        { timeoutMs: 3500, maxBytes: 512 * 1024 }
      );

      if (res.status === 429) {
        const retryAfterSec = Number(res.headers.get('retry-after') ?? '');
        const backoffMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(300, retryAfterSec) * 1000
            : 60_000;
        anilistBackoffUntilMs = Date.now() + backoffMs;
      } else if (res.ok && res.data) {
        const mediaList = res.data.data?.Page?.media ?? [];
        const attribution = 'Nguồn metadata Anime: AniList GraphQL (cache 5 phút)';
        if (mediaList.length > 0) {
          const results: MediaSearchCandidate[] = mediaList.map((m) => {
            const title = (m.title?.english || m.title?.romaji || 'Anime').slice(0, 140);
            const genres = (m.genres ?? []).map((g) => g.toLowerCase());
            const isChill = genres.some(
              (g) =>
                g.includes('slice of life') || g.includes('iyashikei') || g.includes('comedy')
            );
            const scoreStr = m.averageScore ? `★ ${m.averageScore}%` : '';
            const epStr = m.episodes ? `${m.episodes} tập` : 'Đang chiếu';
            return {
              externalSource: 'anilist',
              externalId: String(m.id),
              title,
              mediaType: 'anime',
              suggestedDuration: inferDurationFromMinutes(m.duration, 'anime'),
              suggestedMood: isChill ? 'chill' : 'engaging',
              posterUrl: sanitizeHttpUrl(m.coverImage?.large ?? null),
              subtitle: [epStr, m.duration ? `${m.duration} phút/tập` : null, scoreStr]
                .filter(Boolean)
                .join(' · ')
            };
          });

          const expiresAt = new Date(Date.now() + MEDIA_CACHE_TTL_MS).toISOString();
          await env.DB.prepare(
            `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at)
             VALUES (?, ?, ?)`
          )
            .bind(cacheKey, JSON.stringify({ results, attribution }), expiresAt)
            .run();

          return { results, source: 'anilist', attribution };
        } else {
          // Negative caching 90s cho từ khóa không tìm thấy để tránh spam AniList
          const expiresAt = new Date(Date.now() + NEGATIVE_CACHE_TTL_MS).toISOString();
          await env.DB.prepare(
            `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at)
             VALUES (?, ?, ?)`
          )
            .bind(cacheKey, JSON.stringify({ results: [], attribution }), expiresAt)
            .run();
        }
      }
    } catch {
      // Lùi về Local-First simulation khi offline hoặc đụng giới hạn tốc độ
    }
  }

  // 3. Tra cứu TMDB cho Phim khi có TMDB_API_KEY (tuân thủ yêu cầu ghi nhận nguồn TMDB)
  const tmdbKey = env.TMDB_API_KEY?.trim();
  if (input.mediaType === 'movie' && tmdbKey) {
    try {
      const url = `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanQuery)}&language=vi-VN&include_adult=false&page=1`;
      const res = await fetchJsonWithLimits<{
        results?: Array<{
          id: number;
          title?: string;
          original_title?: string;
          release_date?: string;
          vote_average?: number;
          poster_path?: string | null;
        }>;
      }>(url, {}, { timeoutMs: 3500, maxBytes: 512 * 1024 });

      if (res.ok && res.data) {
        const movieList = (res.data.results ?? []).slice(0, 5);
        const attribution =
          'Dữ liệu phim được cung cấp bởi TMDB (themoviedb.org) · không được TMDB bảo trợ chính thức.';
        if (movieList.length > 0) {
          const results: MediaSearchCandidate[] = movieList.map((m) => {
            const year = m.release_date ? m.release_date.slice(0, 4) : '';
            const rating = m.vote_average ? `★ ${m.vote_average.toFixed(1)}/10` : '';
            return {
              externalSource: 'tmdb',
              externalId: String(m.id),
              title: (m.title || m.original_title || 'Phim').slice(0, 140),
              mediaType: 'movie',
              suggestedDuration: '2h_plus',
              suggestedMood: 'engaging',
              posterUrl: m.poster_path
                ? sanitizeHttpUrl(`https://image.tmdb.org/t/p/w342${m.poster_path}`)
                : null,
              subtitle: ['TMDB', year, rating].filter(Boolean).join(' · ')
            };
          });

          const expiresAt = new Date(Date.now() + MEDIA_CACHE_TTL_MS).toISOString();
          await env.DB.prepare(
            `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at)
             VALUES (?, ?, ?)`
          )
            .bind(cacheKey, JSON.stringify({ results, attribution }), expiresAt)
            .run();

          return { results, source: 'tmdb', attribution };
        } else {
          const expiresAt = new Date(Date.now() + NEGATIVE_CACHE_TTL_MS).toISOString();
          await env.DB.prepare(
            `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at)
             VALUES (?, ?, ?)`
          )
            .bind(cacheKey, JSON.stringify({ results: [], attribution }), expiresAt)
            .run();
        }
      }
    } catch {
      // Lùi về Local-First simulation
    }
  }

  // 4. Local-First fallback (hoạt động mượt khi không có mạng hoặc chưa điền TMDB_API_KEY)
  const qLower = cleanQuery.toLowerCase();
  const matchedLocal = LOCAL_MEDIA_CATALOG.filter(
    (item) =>
      item.mediaType === input.mediaType &&
      (item.title.toLowerCase().includes(qLower) || item.subtitle.toLowerCase().includes(qLower))
  );

  const fallbackResults: MediaSearchCandidate[] =
    matchedLocal.length > 0
      ? matchedLocal
      : [
          {
            externalSource: 'local_simulation',
            externalId: `local-${crypto.randomUUID().slice(0, 6)}`,
            title: cleanQuery.slice(0, 140),
            mediaType: input.mediaType,
            suggestedDuration: input.mediaType === 'anime' ? '30m' : input.mediaType === 'game' ? '60m' : '2h_plus',
            suggestedMood: 'engaging',
            posterUrl: null,
            subtitle:
              input.mediaType === 'movie'
                ? 'Chế độ giả lập cục bộ (thêm TMDB_API_KEY để tự tải poster phim)'
                : 'Chế độ giả lập cục bộ · Sẵn sàng thêm nhanh vào Backlog ≤ 20'
          }
        ];

  return {
    results: fallbackResults,
    source: 'local_simulation',
    attribution:
      input.mediaType === 'movie' && !tmdbKey
        ? 'Đang chạy cục bộ (chưa cấu hình TMDB_API_KEY — vẫn lưu & chọn bình thường).'
        : null
  };
}

export async function purgeExpiredMediaLookupCache(db: HubDatabase): Promise<void> {
  await db
    .prepare(`DELETE FROM media_lookup_cache WHERE expires_at <= ?`)
    .bind(new Date().toISOString())
    .run();
}
