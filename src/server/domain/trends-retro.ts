import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  ContentRetroLog,
  ContentRetroSummary,
  GoogleTrendNicheItem,
  GoogleTrendsVnDigest,
  ProfileDna
} from '../../shared/types';
import { getCityConfig } from '../../shared/city';
import { getVnDateParts } from '../../shared/date-vn';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import { scrubSensitiveText } from '../privacy/airlock';
import { fetchTextWithLimits } from '../privacy/safe-fetch';

export const GOOGLE_TRENDS_VN_RSS_URL = 'https://trends.google.com/trending/rss?geo=VN';
export const MAX_NICHE_TRENDS = 2;

export interface RawGoogleTrendEntry {
  title: string;
  approxTraffic: string;
  newsTitle: string | null;
  newsUrl: string | null;
  publishedAt: string;
}

function decodeXml(str: string): string {
  const trimmed = str.trim();
  const withoutCdata = trimmed.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1');
  return withoutCdata
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .trim();
}

export function parseGoogleTrendsRss(xml: string): RawGoogleTrendEntry[] {
  const entries: RawGoogleTrendEntry[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && entries.length < 25) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const trafficMatch = block.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/i);
    const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const newsTitleMatch = block.match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/i);
    const newsUrlMatch = block.match(/<ht:news_item_url>([\s\S]*?)<\/ht:news_item_url>/i);

    if (!titleMatch) continue;
    const title = decodeXml(titleMatch[1]).slice(0, 140);
    if (!title) continue;

    entries.push({
      title,
      approxTraffic: trafficMatch ? decodeXml(trafficMatch[1]).slice(0, 32) : 'Đang thịnh hành',
      newsTitle: newsTitleMatch ? decodeXml(newsTitleMatch[1]).slice(0, 180) : null,
      newsUrl: sanitizeHttpUrl(newsUrlMatch ? decodeXml(newsUrlMatch[1]) : null),
      publishedAt: pubMatch ? decodeXml(pubMatch[1]) : new Date().toISOString()
    });
  }

  return entries;
}

function normalizeSearchable(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const PILLAR_SYNONYM_CLUSTERS: Array<{ trigger: RegExp; keywords: string[] }> = [
  {
    trigger: /cong nghe|tech|goc lam viec|setup|ai|lap trinh|it|devops/,
    keywords: [
      'ai',
      'gemini',
      'openai',
      'chatgpt',
      'claude',
      'apple',
      'iphone',
      'macbook',
      'laptop',
      'android',
      'samsung',
      'nvidia',
      'ban phim',
      'man hinh',
      'cong nghe',
      'phan mem',
      'lap trinh',
      'startup',
      'chip',
      'robot',
      'google',
      'microsoft'
    ]
  },
  {
    trigger: /game|giai tri|anime|phim|stream/,
    keywords: [
      'steam',
      'game',
      'gta',
      'elden',
      'nintendo',
      'switch',
      'playstation',
      'ps5',
      'xbox',
      'valorant',
      'lmht',
      'lien minh',
      'anime',
      'one piece',
      'frieren',
      'phim',
      'netflix',
      'esports',
      'sale'
    ]
  },
  {
    trigger: /da nang|tp\.?\s*hcm|sai gon|ho chi minh|doi song|cong viec|toi gian|tai chinh|thoi tiet/,
    keywords: [
      'da nang',
      'tp hcm',
      'tphcm',
      'sai gon',
      'ho chi minh',
      'mien trung',
      'con bao',
      'mua bao',
      'mua lon',
      'ngap lut',
      'nang nong',
      'du lich',
      'ca phe',
      'thoi tiet',
      'tien luong',
      'viec lam',
      'tuyen dung',
      'tiet kiem',
      'tai chinh',
      'chi tieu',
      'xe may',
      'grab',
      'thoi trang',
      'toi gian'
    ]
  }
];

function extractPillarKeywords(pillar: string): string[] {
  const norm = normalizeSearchable(pillar);
  const tokens = norm
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !['cua', 'cho', 'tai', 'voi', 'cac', 'nhung'].includes(t));

  const expanded = new Set<string>(tokens);
  for (const cluster of PILLAR_SYNONYM_CLUSTERS) {
    if (cluster.trigger.test(norm)) {
      for (const kw of cluster.keywords) expanded.add(kw);
    }
  }
  return Array.from(expanded);
}

/**
 * Lọc nghiêm ngặt theo 3 trụ cột nội dung trong Profile DNA.
 * Cố ý khóa trần TỐI ĐA 2 xu hướng để giữ sự tỉnh táo (anti-doomscrolling).
 */
export function filterTrendsByContentPillars(
  rawEntries: ReadonlyArray<RawGoogleTrendEntry>,
  dna: ProfileDna
): GoogleTrendNicheItem[] {
  const pillars = dna.contentDna.pillars.filter((p) => p.trim().length > 0);
  if (pillars.length === 0) return [];

  const pillarMatchers = pillars.map((pillar) => ({
    pillar,
    keywords: extractPillarKeywords(pillar)
  }));

  const scored: Array<{
    entry: RawGoogleTrendEntry;
    matchedPillar: string;
    score: number;
  }> = [];

  for (const entry of rawEntries) {
    const haystack = normalizeSearchable(`${entry.title} ${entry.newsTitle ?? ''}`);
    let bestScore = 0;
    let bestPillar = '';

    for (const pm of pillarMatchers) {
      let score = 0;
      for (const kw of pm.keywords) {
        if (kw.length <= 2) {
          const re = new RegExp(`(?:^|[^a-z0-9])${kw}(?:$|[^a-z0-9])`);
          if (re.test(haystack)) score += 2;
        } else if (haystack.includes(kw)) {
          score += kw.includes(' ') ? 4 : 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestPillar = pm.pillar;
      }
    }

    if (bestScore > 0) {
      scored.push({ entry, matchedPillar: bestPillar, score: bestScore });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const cityName = getCityConfig(dna.climatePrefs.city).name;
  return scored.slice(0, MAX_NICHE_TRENDS).map((s, idx) => ({
    id: `gtrend-${idx + 1}-${normalizeSearchable(s.entry.title).replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`,
    title: s.entry.title,
    approxTraffic: s.entry.approxTraffic,
    matchedPillar: s.matchedPillar,
    newsTitle: s.entry.newsTitle,
    newsUrl: s.entry.newsUrl,
    suggestedAngle: `Lấy góc nhìn thực tế cá nhân tại ${cityName} về "${s.entry.title}" gắn với trụ cột "${s.matchedPillar}" — tránh đưa tin lại kiểu báo chí.`,
    publishedAt: s.entry.publishedAt
  }));
}

function buildLocalVnTrendsFallback(nowIso: string): RawGoogleTrendEntry[] {
  return [
    {
      title: 'Thời tiết & nhịp sống hằng ngày',
      approxTraffic: '',
      newsTitle: 'Gợi ý mẫu khi chưa kết nối được nguồn Google Trends VN',
      newsUrl: null,
      publishedAt: nowIso
    },
    {
      title: 'Công cụ AI Gemini cho công việc cá nhân',
      approxTraffic: '',
      newsTitle: 'Gợi ý mẫu về cách ứng dụng AI vào quy trình làm việc và sáng tạo nội dung',
      newsUrl: null,
      publishedAt: nowIso
    },
    {
      title: 'Steam Sale & Top Game Indie đáng chơi',
      approxTraffic: '',
      newsTitle: 'Gợi ý mẫu về các tựa game đáng chú ý tuần này',
      newsUrl: null,
      publishedAt: nowIso
    },
    {
      title: 'Kết quả bóng đá đêm qua (ngoài ngách)',
      approxTraffic: '200K+ lượt tìm',
      newsTitle: 'Tin thể thao giải trí đại chúng',
      newsUrl: null,
      publishedAt: nowIso
    }
  ];
}

export async function loadOrRefreshGoogleTrendsVn(
  env: Env,
  dna: ProfileDna,
  force = false
): Promise<GoogleTrendsVnDigest> {
  const { dateVn } = getVnDateParts();

  if (!force) {
    const cached = await env.DB.prepare(
      `SELECT items_json, created_at FROM trend_digests
       WHERE digest_type = 'google_trends_vn' AND period_key = ?`
    )
      .bind(dateVn)
      .first<{ items_json: string; created_at: string }>();

    if (cached) {
      try {
        const parsed = JSON.parse(cached.items_json) as {
          source: 'google_trends_rss' | 'local_simulation';
          trends: GoogleTrendNicheItem[];
        };
        return {
          dateVn,
          source: parsed.source,
          generatedAt: cached.created_at,
          trends: parsed.trends.slice(0, MAX_NICHE_TRENDS)
        };
      } catch {
        // Recompute if malformed
      }
    }
  }

  let rawEntries: RawGoogleTrendEntry[] = [];
  let source: 'google_trends_rss' | 'local_simulation' = 'local_simulation';

  try {
    const res = await fetchTextWithLimits(
      GOOGLE_TRENDS_VN_RSS_URL,
      {
        headers: {
          Accept: 'application/rss+xml, application/xml, text/xml'
        }
      },
      { timeoutMs: 3500, maxBytes: 512 * 1024 }
    );

    if (res.ok) {
      const bodyText = res.text;
      if (
        (res.contentType.includes('xml') ||
          res.contentType.includes('rss') ||
          bodyText.trimStart().startsWith('<?xml')) &&
        bodyText.includes('<item>')
      ) {
        const parsed = parseGoogleTrendsRss(bodyText);
        if (parsed.length > 0) {
          rawEntries = parsed;
          source = 'google_trends_rss';
        }
      }
    }
  } catch {
    // Lùi về dữ liệu giả lập VN phía dưới khi offline hoặc bị giới hạn mạng
  }

  const nowIso = new Date().toISOString();
  let matchedTrends = filterTrendsByContentPillars(rawEntries, dna);

  // Nếu nguồn live đang toàn tin giải trí/bóng đá không khớp trụ cột, vẫn giữ rỗng (trung thực, không bịa)
  // Chỉ dùng fallback khi KHÔNG lấy được nguồn live
  if (source === 'local_simulation') {
    matchedTrends = filterTrendsByContentPillars(buildLocalVnTrendsFallback(nowIso), dna);
  }

  await env.DB.prepare(
    `INSERT INTO trend_digests (id, digest_type, period_key, items_json, created_at)
     VALUES (?, 'google_trends_vn', ?, ?, ?)
     ON CONFLICT(digest_type, period_key) DO UPDATE SET
       items_json = excluded.items_json,
       created_at = excluded.created_at`
  )
    .bind(`td-gtrends-${dateVn}`, dateVn, JSON.stringify({ source, trends: matchedTrends }), nowIso)
    .run();

  return {
    dateVn,
    source,
    generatedAt: nowIso,
    trends: matchedTrends
  };
}

interface RetroRow {
  id: string;
  idea_id: string | null;
  title: string;
  platform: 'youtube' | 'tiktok' | 'reels';
  ctr_pct: number;
  retention_30s_pct: number;
  lesson_learned: string;
  published_date_vn: string;
  created_at: string;
}

function mapRetroRow(r: RetroRow): ContentRetroLog {
  return {
    id: r.id,
    ideaId: r.idea_id,
    title: r.title,
    platform: r.platform,
    ctrPct: Math.round(r.ctr_pct * 10) / 10,
    retention30sPct: Math.round(r.retention_30s_pct * 10) / 10,
    lessonLearned: r.lesson_learned,
    publishedDateVn: r.published_date_vn,
    createdAt: r.created_at
  };
}

export async function loadContentRetroSummary(db: HubDatabase): Promise<ContentRetroSummary> {
  const { results } = await db
    .prepare(
      `SELECT id, idea_id, title, platform, ctr_pct, retention_30s_pct, lesson_learned, published_date_vn, created_at
       FROM content_retro_logs
       ORDER BY published_date_vn DESC, created_at DESC
       LIMIT 30`
    )
    .all<RetroRow>();

  const logs = results.map(mapRetroRow);
  const totalLogs = logs.length;

  if (totalLogs === 0) {
    return {
      logs: [],
      totalLogs: 0,
      avgCtrPct: 0,
      avgRetention30sPct: 0,
      bestRetentionTitle: null
    };
  }

  const avgCtrPct =
    Math.round((logs.reduce((acc, l) => acc + l.ctrPct, 0) / totalLogs) * 10) / 10;
  const avgRetention30sPct =
    Math.round((logs.reduce((acc, l) => acc + l.retention30sPct, 0) / totalLogs) * 10) / 10;
  const best = [...logs].sort((a, b) => b.retention30sPct - a.retention30sPct)[0];

  return {
    logs,
    totalLogs,
    avgCtrPct,
    avgRetention30sPct,
    bestRetentionTitle: best?.title ?? null
  };
}

export async function createContentRetroLog(
  db: HubDatabase,
  input: {
    ideaId?: string | null;
    title: string;
    platform: 'youtube' | 'tiktok' | 'reels';
    ctrPct: number;
    retention30sPct: number;
    lessonLearned: string;
    publishedDateVn?: string;
  }
): Promise<ContentRetroLog> {
  const id = `retro-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const publishedDateVn = input.publishedDateVn ?? getVnDateParts().dateVn;
  const cleanTitle = scrubSensitiveText(input.title).slice(0, 180);
  const cleanLesson = scrubSensitiveText(input.lessonLearned).slice(0, 360);

  let validIdeaId: string | null = null;
  if (input.ideaId) {
    const exists = await db
      .prepare(`SELECT id FROM content_bridge_ideas WHERE id = ?`)
      .bind(input.ideaId)
      .first<{ id: string }>();
    if (exists) validIdeaId = exists.id;
  }

  await db
    .prepare(
      `INSERT INTO content_retro_logs
       (id, idea_id, title, platform, ctr_pct, retention_30s_pct, lesson_learned, published_date_vn, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      validIdeaId,
      cleanTitle,
      input.platform,
      input.ctrPct,
      input.retention30sPct,
      cleanLesson,
      publishedDateVn,
      nowIso
    )
    .run();

  return {
    id,
    ideaId: validIdeaId,
    title: cleanTitle,
    platform: input.platform,
    ctrPct: Math.round(input.ctrPct * 10) / 10,
    retention30sPct: Math.round(input.retention30sPct * 10) / 10,
    lessonLearned: cleanLesson,
    publishedDateVn,
    createdAt: nowIso
  };
}

export async function deleteContentRetroLog(db: HubDatabase, id: string): Promise<void> {
  await db.prepare(`DELETE FROM content_retro_logs WHERE id = ?`).bind(id).run();
}
