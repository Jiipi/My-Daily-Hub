import type { Env } from '../env';
import {
  inferMovieRegion,
  MOVIE_KIND_LABELS,
  MOVIE_REGION_META,
  normalizeMovieNetwork
} from '../../shared/movie-catalog';
import type {
  MovieKind,
  MovieRegion,
  MovieSearchCandidate
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import {
  MAX_LINK_THUMBNAIL_BYTES,
  sniffLinkThumbnailMime
} from '../storage/media-store';

const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000; // 30 phút
const EMPTY_CACHE_TTL_MS = 90 * 1000;
const FETCH_TIMEOUT_MS = 3500;
const MAX_JSON_BYTES = 384 * 1024;
const MAX_REDIRECTS = 3;

const HUB_UA = 'MyDailyHub/0.2 (https://hub.tranngochung.id.vn)';

const ALLOWED_MOVIE_HOST_SUFFIXES = [
  'media-imdb.com',
  'media-amazon.com',
  'imdb.com',
  'wikipedia.org',
  'wikidata.org',
  'wikimedia.org',
  'tvmaze.com',
  'anilist.co',
  's4.anilist.co',
  'themoviedb.org',
  'tmdb.org',
  'mzstatic.com',
  'itunes.apple.com'
];

const COUNTRY_QID_TO_ISO: Record<string, string> = {
  Q884: 'KR',
  Q148: 'CN',
  Q865: 'TW',
  Q8646: 'HK',
  Q881: 'VN',
  Q17: 'JP',
  Q869: 'TH',
  Q30: 'US',
  Q145: 'GB',
  Q16: 'CA',
  Q408: 'AU',
  Q664: 'NZ',
  Q142: 'FR',
  Q183: 'DE',
  Q29: 'ES',
  Q38: 'IT',
  Q34: 'SE',
  Q20: 'NO',
  Q35: 'DK',
  Q27: 'IE',
  Q55: 'NL',
  Q31: 'BE',
  Q668: 'IN',
  Q928: 'PH',
  Q252: 'ID',
  Q833: 'MY',
  Q334: 'SG',
  Q43: 'TR'
};

const NETWORK_QID_TO_NAME: Record<string, string> = {
  Q907311: 'Netflix',
  Q333424: 'tvN',
  Q483524: 'tvN',
  Q482999: 'SBS',
  Q483160: 'KBS2',
  Q113583: 'KBS2',
  Q197943: 'MBC',
  Q485825: 'JTBC',
  Q111974966: 'ENA',
  Q28700585: 'TVING',
  Q105421737: 'Coupang Play',
  Q491604: 'OCN',
  Q17052046: 'Tencent Video (WeTV)',
  Q15935324: 'iQIYI',
  Q54820413: 'iQIYI',
  Q848051: 'Youku',
  Q17008064: 'Mango TV',
  Q689432: 'Mango TV',
  Q207922: 'CCTV',
  Q3077576: 'CCTV',
  Q1606027: 'Bilibili',
  Q1067611: 'VTV',
  Q10839864: 'VTV',
  Q10839867: 'VTV',
  Q5012261: 'Chiếu rạp',
  Q23633: 'HBO / Max',
  Q918390: 'HBO / Max',
  Q63540328: 'HBO / Max',
  Q54958752: 'Disney+',
  Q62118640: 'Apple TV+',
  Q5486049: 'Prime Video',
  Q43380: 'CBS',
  Q13974: 'NBC',
  Q169889: 'ABC',
  Q2925624: 'AMC / FX',
  Q186069: 'AMC / FX',
  Q9531: 'BBC',
  Q215714: 'Fuji TV',
  Q1066847: 'Tokyo MX',
  Q183412: 'TBS',
  Q864910: 'NTV',
  Q186532: 'TV Tokyo',
  Q131280: 'NHK',
  Q1144200: 'Crunchyroll',
  Q575776: 'GMM25',
  Q16304224: 'GMM25',
  Q1321592: 'CH3 (Thái)',
  Q16306072: 'One31'
};

export function isAllowedMovieHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    return ALLOWED_MOVIE_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

export function optimizePosterUrl(rawUrl: string | null | undefined): string | null {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return null;
  // Nén ảnh gốc Amazon/IMDb (thường 2–5 MB) về đúng bản dọc sắc nét 500px (~45–90 KB)
  if (safe.includes('media-amazon.com/images/') && safe.includes('._V1_')) {
    return safe.replace(/\._V1_[^/]*(\.[a-zA-Z0-9]+)$/, '._V1_UX500_$1');
  }
  if (safe.includes('image.tmdb.org/t/p/original/')) {
    return safe.replace('/t/p/original/', '/t/p/w500/');
  }
  if (safe.startsWith('http://static.tvmaze.com/')) {
    return `https://${safe.slice('http://'.length)}`;
  }
  return safe;
}

async function readBytesCapped(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength <= maxBytes ? buf : null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore already-released reader
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function safeFetchAllowed(
  startUrl: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response | null> {
  let current = startUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isAllowedMovieHost(current)) return null;
      const res = await fetch(current, {
        ...init,
        redirect: 'manual',
        signal: controller.signal
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        current = new URL(loc, current).toString();
        continue;
      }
      return res;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function safeFetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<T | null> {
  const res = await safeFetchAllowed(url, init, timeoutMs);
  if (!res || !res.ok) return null;
  const bytes = await readBytesCapped(res, MAX_JSON_BYTES);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder('utf-8').decode(bytes)) as T;
  } catch {
    return null;
  }
}

/** Tải ảnh poster về máy chủ (≤ 400 KB) để lưu bền vững không lo hỏng link ngoài */
export async function downloadMoviePosterBytes(rawUrl: string | null | undefined): Promise<Uint8Array | null> {
  const optimized = optimizePosterUrl(rawUrl);
  if (!optimized || !isAllowedMovieHost(optimized)) return null;
  const res = await safeFetchAllowed(
    optimized,
    { headers: { 'User-Agent': HUB_UA, Accept: 'image/*,*/*;q=0.8' } },
    4500
  );
  if (!res || !res.ok) return null;
  const bytes = await readBytesCapped(res, MAX_LINK_THUMBNAIL_BYTES);
  if (!bytes || !sniffLinkThumbnailMime(bytes)) return null;
  return bytes;
}

interface RawImdbHit {
  id: string;
  l?: string;
  qid?: string;
  y?: number;
  s?: string;
  i?: { imageUrl?: string };
}

interface WikidataEntity {
  id?: string;
  labels?: {
    vi?: { value?: string };
    en?: { value?: string };
  };
  descriptions?: {
    vi?: { value?: string };
    en?: { value?: string };
  };
  claims?: Record<
    string,
    Array<{
      mainsnak?: {
        datavalue?: {
          value?: string | { id?: string; time?: string };
        };
      };
    }>
  >;
}

interface ViWikiHit {
  qid: string;
  viPageTitle: string;
  rawTitle: string;
  extract: string;
  thumbnailUrl: string | null;
  isPrefixMatch: boolean;
}

interface EnrichedWork {
  externalSource: string;
  externalId: string;
  imdbId: string | null;
  title: string;
  originalTitle: string | null;
  year: number | null;
  kind: MovieKind;
  countryCodes: string[];
  language: string | null;
  rawNetwork: string | null;
  posterUrl: string | null;
  castHint: string | null;
}

function mapImdbQidToKind(qid: string | undefined): MovieKind | null {
  if (!qid) return null;
  if (qid === 'movie' || qid === 'tvMovie' || qid === 'short') return 'movie';
  if (qid === 'tvSeries' || qid === 'tvMiniSeries' || qid === 'tvSpecial') return 'series';
  return null;
}

function extractClaimStrings(entity: WikidataEntity | undefined, prop: string): string[] {
  const list = entity?.claims?.[prop] ?? [];
  const out: string[] = [];
  for (const item of list) {
    const val = item.mainsnak?.datavalue?.value;
    if (typeof val === 'string' && val.trim()) {
      out.push(val.trim());
    } else if (val && typeof val === 'object' && typeof val.id === 'string') {
      out.push(val.id);
    }
  }
  return out;
}

function extractClaimYear(entity: WikidataEntity | undefined, prop: string): number | null {
  const list = entity?.claims?.[prop] ?? [];
  for (const item of list) {
    const val = item.mainsnak?.datavalue?.value;
    if (val && typeof val === 'object' && typeof val.time === 'string') {
      const m = val.time.match(/^[+-]?(\d{4})/);
      if (m) {
        const y = Number(m[1]);
        if (y >= 1900 && y <= 2100) return y;
      }
    }
  }
  return null;
}

const WIKIDATA_MEDIA_INSTANCE_QIDS = new Set([
  'Q11424', // film
  'Q5398426', // television series
  'Q1107', // anime
  'Q506240', // television film
  'Q1259759', // miniseries
  'Q63952888', // anime television series
  'Q24856', // film series
  'Q526877', // web series
  'Q15416', // television program
  'Q21191270', // television series episode (rarely matched)
  'Q202866' // animated film
]);

function inferWikiFallbackWork(w: ViWikiHit, entity: WikidataEntity | undefined): EnrichedWork | null {
  if (/^(danh sách|thể loại|bản mẫu)\b/i.test(w.rawTitle)) return null;

  const p31s = extractClaimStrings(entity, 'P31');
  // Q5 = human (diễn viên, ca sĩ, đạo diễn...) -> tuyệt đối không trả về như phim
  if (p31s.includes('Q5')) return null;

  const descVi = entity?.descriptions?.vi?.value ?? '';
  const descEn = entity?.descriptions?.en?.value ?? '';
  const extract = w.extract ?? '';
  const combined = `${w.rawTitle} ${descVi} ${descEn} ${extract}`;

  // Loại các bài viết về người, địa danh hoặc vụ việc không phải phim
  const introHead = `${descVi} ${extract.slice(0, 180)}`.toLowerCase();
  if (
    /(?:\((?:sinh|mất)\s|sinh ngày\s|sinh năm\s|là (?:một )?(?:nam |nữ )?(?:diễn viên|ca sĩ|đạo diễn|nhạc sĩ|nhà thơ|nhà văn|chính trị gia|cầu thủ|nhân vật|vụ trộm|khu du lịch|khu di tích|thành phố|tỉnh|quận))/.test(
      introHead
    ) &&
    !/\b(phim truyền hình|bộ phim|phim điện ảnh|phim hoạt hình|tv[- ]?series)\b/i.test(introHead)
  ) {
    return null;
  }

  const hasMediaInstance = p31s.some((q) => WIKIDATA_MEDIA_INSTANCE_QIDS.has(q));
  const hasMediaTitleTag = /\((phim|phim truyền hình|loạt phim|anime)/i.test(w.rawTitle);
  const hasMediaText =
    /\b(phim truyền hình|phim điện ảnh|bộ phim|phim hoạt hình|phim ngắn|phim chiếu rạp|web drama|sitcom|tv[- ]?series|television series|television drama|feature film|anime|chương trình truyền hình nhiều tập)\b/i.test(
      combined
    );

  if (!hasMediaInstance && !hasMediaTitleTag && !hasMediaText) return null;

  // Xác định thể loại: anime / series / movie
  let kind: MovieKind = 'movie';
  if (
    p31s.includes('Q1107') ||
    p31s.includes('Q63952888') ||
    /\banime\b/i.test(combined) ||
    (/phim hoạt hình/i.test(combined) && /nhật bản|trung quốc|japanese/i.test(combined))
  ) {
    kind = 'anime';
  } else if (
    p31s.includes('Q5398426') ||
    p31s.includes('Q1259759') ||
    p31s.includes('Q526877') ||
    /\b(phim truyền hình|phim bộ|loạt phim|tv[- ]?series|television series|web drama|sitcom|vfc|vtv\d?|số tập)\b/i.test(
      combined
    )
  ) {
    kind = 'series';
  }

  // Quốc gia
  const countryCodes: string[] = [];
  for (const cq of extractClaimStrings(entity, 'P495')) {
    if (COUNTRY_QID_TO_ISO[cq]) countryCodes.push(COUNTRY_QID_TO_ISO[cq]);
  }
  if (countryCodes.length === 0) {
    if (/việt nam|đài truyền hình việt nam|\bvtv\d?\b|\bvfc\b|\bhtv\d?\b/i.test(combined)) {
      countryCodes.push('VN');
    } else if (/hàn quốc|korean|\btvn\b|\bsbs\b|\bkbs2?\b|\bmbc\b|\bjtbc\b/i.test(combined)) {
      countryCodes.push('KR');
    } else if (/trung quốc|chinese|youku|iqiyi|tencent|wetv|mango tv/i.test(combined)) {
      countryCodes.push('CN');
    } else if (/nhật bản|japanese/i.test(combined)) {
      countryCodes.push('JP');
    } else if (/thái lan|thai|\bgmm\s?25\b|\bgmmtv\b/i.test(combined)) {
      countryCodes.push('TH');
    } else if (/hoa kỳ|mỹ\b|american/i.test(combined)) {
      countryCodes.push('US');
    }
  }

  // Đài phát sóng / nền tảng
  let rawNetwork: string | null = null;
  for (const nq of [...extractClaimStrings(entity, 'P449'), ...extractClaimStrings(entity, 'P750')]) {
    if (NETWORK_QID_TO_NAME[nq]) {
      rawNetwork = NETWORK_QID_TO_NAME[nq];
      break;
    }
  }
  if (!rawNetwork) {
    const netPatterns: Array<[RegExp, string]> = [
      [/\b(vtv\d?|vfc|đài truyền hình việt nam)\b/i, 'VTV'],
      [/\bhtv\d?\b/i, 'HTV'],
      [/\bvieon\b/i, 'VieON'],
      [/\bfpt play\b/i, 'FPT Play'],
      [/\bnetflix\b/i, 'Netflix'],
      [/\btvn\b/i, 'tvN'],
      [/\bsbs\b/i, 'SBS'],
      [/\bkbs2?\b/i, 'KBS2'],
      [/\bmbc\b/i, 'MBC'],
      [/\bjtbc\b/i, 'JTBC'],
      [/\byouku\b/i, 'Youku'],
      [/\biqiyi\b/i, 'iQIYI'],
      [/\b(tencent|wetv)\b/i, 'Tencent Video (WeTV)'],
      [/\bmango tv\b/i, 'Mango TV'],
      [/\bdisney\+/i, 'Disney+'],
      [/\bhbo\b/i, 'HBO / Max']
    ];
    for (const [re, name] of netPatterns) {
      if (re.test(combined)) {
        rawNetwork = name;
        break;
      }
    }
  }

  // Năm phát sóng / ra mắt
  let year = extractClaimYear(entity, 'P580') ?? extractClaimYear(entity, 'P577');
  if (!year) {
    const yearMatch =
      `${descVi} ${descEn} ${extract}`.match(/(?:năm|ra mắt|phát sóng|tháng \d+ năm)\s*(19\d{2}|20\d{2})\b/i) ??
      `${descVi} ${descEn} ${extract}`.match(/\b(19\d{2}|20\d{2})\b/);
    if (yearMatch) {
      year = Number(yearMatch[1]);
    }
  }

  const enLabel = entity?.labels?.en?.value?.trim() || null;
  const originalTitle =
    enLabel && enLabel.toLowerCase() !== w.viPageTitle.toLowerCase() ? enLabel.slice(0, 160) : null;

  return {
    externalSource: 'wikipedia',
    externalId: w.qid,
    imdbId: null,
    title: w.viPageTitle.slice(0, 160),
    originalTitle,
    year,
    kind,
    countryCodes,
    language: countryCodes.includes('VN') ? 'vi' : null,
    rawNetwork,
    posterUrl: optimizePosterUrl(w.thumbnailUrl),
    castHint: null
  };
}

function cleanWikiPageTitle(raw: string): string {
  return raw.replace(/\s*\((phim|phim truyền hình|loạt phim|anime)[^)]*\)\s*$/i, '').trim();
}

async function searchViaTmdbIfConfigured(
  env: Env,
  query: string
): Promise<MovieSearchCandidate[] | null> {
  const key = env.TMDB_API_KEY?.trim();
  if (!key) return null;

  const url = `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(query)}&language=vi-VN&include_adult=false&page=1`;
  const data = await safeFetchJson<{
    results?: Array<{
      id: number;
      media_type?: string;
      title?: string;
      name?: string;
      original_title?: string;
      original_name?: string;
      original_language?: string;
      origin_country?: string[];
      genre_ids?: number[];
      release_date?: string;
      first_air_date?: string;
      poster_path?: string | null;
    }>;
  }>(url);

  if (!data?.results) return null;
  const mediaItems = data.results
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
    .slice(0, 6);
  if (mediaItems.length === 0) return [];

  // Lấy thêm network chính xác cho top phim bộ trên TMDB
  const tvDetails = new Map<number, { network: string | null; countries: string[] }>();
  await Promise.all(
    mediaItems
      .filter((r) => r.media_type === 'tv')
      .slice(0, 4)
      .map(async (tv) => {
        const detail = await safeFetchJson<{
          networks?: Array<{ name?: string }>;
          origin_country?: string[];
        }>(
          `https://api.themoviedb.org/3/tv/${tv.id}?api_key=${encodeURIComponent(key)}&language=vi-VN`,
          {},
          2200
        );
        if (detail) {
          tvDetails.set(tv.id, {
            network: detail.networks?.[0]?.name ?? null,
            countries: detail.origin_country ?? []
          });
        }
      })
  );

  return mediaItems.map((item) => {
    const isTv = item.media_type === 'tv';
    const isAnimation = (item.genre_ids ?? []).includes(16);
    const extraTv = isTv ? tvDetails.get(item.id) : undefined;
    const countries = [...(extraTv?.countries ?? []), ...(item.origin_country ?? [])];
    const isAsianAnim =
      isAnimation &&
      (item.original_language === 'ja' ||
        item.original_language === 'zh' ||
        countries.includes('JP') ||
        countries.includes('CN'));
    const kind: MovieKind = isAsianAnim ? 'anime' : isTv ? 'series' : 'movie';
    const network = normalizeMovieNetwork(extraTv?.network ?? null, kind);
    const region = inferMovieRegion({
      countryCodes: countries,
      language: item.original_language ?? null,
      network
    });
    const title = (item.title || item.name || item.original_title || item.original_name || 'Phim').slice(0, 160);
    const origRaw = (item.original_title || item.original_name || '').trim();
    const originalTitle = origRaw && origRaw.toLowerCase() !== title.toLowerCase() ? origRaw.slice(0, 160) : null;
    const dateStr = item.release_date || item.first_air_date || '';
    const year = /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : null;
    const posterUrl = item.poster_path
      ? optimizePosterUrl(`https://image.tmdb.org/t/p/w500${item.poster_path}`)
      : null;

    return {
      externalSource: 'tmdb',
      externalId: `${isTv ? 'tv' : 'movie'}-${item.id}`,
      title,
      originalTitle,
      year,
      kind,
      region,
      network,
      posterUrl,
      subtitle: [
        MOVIE_KIND_LABELS[kind],
        year ? String(year) : null,
        MOVIE_REGION_META[region].shortLabel,
        network
      ]
        .filter(Boolean)
        .join(' · ')
    };
  });
}

function toImdbSearchSlug(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  return ascii || raw.trim().toLowerCase();
}

async function searchImdbSuggestions(query: string): Promise<RawImdbHit[]> {
  const slug = toImdbSearchSlug(query);
  const url = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(slug)}.json?includeVideos=0`;
  const data = await safeFetchJson<{ d?: RawImdbHit[] }>(
    url,
    {
      headers: {
        'User-Agent': HUB_UA,
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8'
      }
    },
    3000
  );
  return (data?.d ?? []).filter((item) => item.id?.startsWith('tt') && mapImdbQidToKind(item.qid) !== null);
}

async function lookupImdbById(imdbId: string): Promise<RawImdbHit | null> {
  const url = `https://v3.sg.media-imdb.com/suggestion/t/${encodeURIComponent(imdbId)}.json`;
  const data = await safeFetchJson<{ d?: RawImdbHit[] }>(url, { headers: { 'User-Agent': HUB_UA } }, 2200);
  return (data?.d ?? []).find((x) => x.id === imdbId) ?? null;
}

interface WikiApiPage {
  index?: number;
  title?: string;
  extract?: string;
  thumbnail?: { source?: string };
  pageprops?: { wikibase_item?: string };
}

async function fetchViWikiGenerator(url: string, isPrefixMatch: boolean): Promise<ViWikiHit[]> {
  const data = await safeFetchJson<{
    query?: { pages?: Record<string, WikiApiPage> };
  }>(url, { headers: { 'User-Agent': HUB_UA } }, 2800);

  const pages = Object.values(data?.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  return pages
    .filter((p) => Boolean(p.pageprops?.wikibase_item && p.title))
    .map((p) => ({
      qid: p.pageprops!.wikibase_item!,
      viPageTitle: cleanWikiPageTitle(p.title!),
      rawTitle: p.title!,
      extract: p.extract ?? '',
      thumbnailUrl: p.thumbnail?.source ?? null,
      isPrefixMatch
    }));
}

async function searchVietnameseWikipediaWorks(query: string): Promise<ViWikiHit[]> {
  const searchQuery = /phim|anime/i.test(query) ? query : `${query} phim`;
  const commonProps =
    'prop=pageprops|pageimages|extracts&ppprop=wikibase_item&piprop=thumbnail&pithumbsize=500&exintro=1&explaintext=1&exsentences=2&exlimit=6&format=json';
  const searchUrl = `https://vi.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchQuery)}&gsrlimit=6&${commonProps}`;
  const prefixUrl = `https://vi.wikipedia.org/w/api.php?action=query&generator=prefixsearch&gpssearch=${encodeURIComponent(query)}&gpslimit=4&${commonProps}`;

  const [prefixHits, searchHits] = await Promise.all([
    fetchViWikiGenerator(prefixUrl, true),
    fetchViWikiGenerator(searchUrl, false)
  ]);

  const seenQids = new Set<string>();
  const merged: ViWikiHit[] = [];

  // Ưu tiên kết quả khớp đầu tên (VD: "Mùa hè năm ấy", "Khó dỗ dành", "Khi anh chạy về phía em") trước
  for (const hit of [...prefixHits, ...searchHits]) {
    if (seenQids.has(hit.qid)) continue;
    seenQids.add(hit.qid);
    merged.push(hit);
  }
  return merged.slice(0, 8);
}

async function fetchWikidataEntities(qids: string[]): Promise<Record<string, WikidataEntity>> {
  const unique = Array.from(new Set(qids.filter((q) => /^Q\d+$/.test(q)))).slice(0, 16);
  if (unique.length === 0) return {};
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${unique.join('|')}&props=labels|descriptions|claims&languages=vi|en&format=json`;
  const data = await safeFetchJson<{ entities?: Record<string, WikidataEntity> }>(
    url,
    { headers: { 'User-Agent': HUB_UA } },
    3800
  );
  return data?.entities ?? {};
}

async function findWikidataQidsByImdbIds(imdbIds: string[]): Promise<string[]> {
  const unique = Array.from(new Set(imdbIds.filter((id) => /^tt\d+$/.test(id)))).slice(0, 6);
  if (unique.length === 0) return [];
  const srsearch = unique.map((id) => `"${id}"`).join(' OR ');
  const url = `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(srsearch)}&srlimit=10&format=json`;
  const data = await safeFetchJson<{ query?: { search?: Array<{ title?: string }> } }>(
    url,
    { headers: { 'User-Agent': HUB_UA } },
    2600
  );
  return (data?.query?.search ?? [])
    .map((s) => s.title ?? '')
    .filter((t) => /^Q\d+$/.test(t));
}

async function lookupTvmazeByImdb(imdbId: string): Promise<{
  network: string | null;
  countryCode: string | null;
  language: string | null;
  year: number | null;
  posterUrl: string | null;
  isAnime: boolean;
} | null> {
  const data = await safeFetchJson<{
    type?: string;
    language?: string | null;
    premiered?: string | null;
    genres?: string[];
    network?: { name?: string; country?: { code?: string } } | null;
    webChannel?: { name?: string; country?: { code?: string } } | null;
    image?: { original?: string; medium?: string } | null;
  }>(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, { headers: { 'User-Agent': HUB_UA } }, 2400);

  if (!data) return null;
  const webName = data.webChannel?.name ?? null;
  const netName = data.network?.name ?? null;
  // Nếu cả 2 có, ưu tiên đài gốc hoặc nền tảng streaming nổi bật
  const chosenNet = netName || webName;
  const countryCode = data.network?.country?.code || data.webChannel?.country?.code || null;
  const year =
    data.premiered && /^\d{4}/.test(data.premiered)
      ? Number(data.premiered.slice(0, 4))
      : null;
  const isAnime =
    data.type?.toLowerCase() === 'animation' &&
    (data.language?.toLowerCase() === 'japanese' || countryCode === 'JP');

  return {
    network: chosenNet,
    countryCode,
    language: data.language ?? null,
    year,
    posterUrl: optimizePosterUrl(data.image?.original || data.image?.medium || null),
    isAnime
  };
}

async function searchAnilistAnime(query: string): Promise<EnrichedWork[]> {
  const graphql = `
    query ($search: String) {
      Page(page: 1, perPage: 3) {
        media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
          id
          countryOfOrigin
          seasonYear
          title { romaji english }
          coverImage { extraLarge large }
          studios(isMain: true) { nodes { name } }
        }
      }
    }
  `;
  const data = await safeFetchJson<{
    data?: {
      Page?: {
        media?: Array<{
          id: number;
          countryOfOrigin?: string | null;
          seasonYear?: number | null;
          title?: { romaji?: string | null; english?: string | null };
          coverImage?: { extraLarge?: string | null; large?: string | null };
          studios?: { nodes?: Array<{ name?: string }> };
        }>;
      };
    };
  }>(
    'https://graphql.anilist.co',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': HUB_UA },
      body: JSON.stringify({ query: graphql, variables: { search: query } })
    },
    2600
  );

  const list = data?.data?.Page?.media ?? [];
  return list.map((m) => {
    const title = (m.title?.english || m.title?.romaji || 'Anime').slice(0, 160);
    const orig = m.title?.romaji && m.title.romaji !== title ? m.title.romaji.slice(0, 160) : null;
    return {
      externalSource: 'anilist',
      externalId: String(m.id),
      imdbId: null,
      title,
      originalTitle: orig,
      year: m.seasonYear ?? null,
      kind: 'anime',
      countryCodes: m.countryOfOrigin ? [m.countryOfOrigin] : ['JP'],
      language: 'ja',
      rawNetwork: m.studios?.nodes?.[0]?.name ?? 'Crunchyroll',
      posterUrl: optimizePosterUrl(m.coverImage?.extraLarge || m.coverImage?.large || null),
      castHint: null
    };
  });
}

/**
 * Tra cứu phim/truyền hình/anime tự động:
 * - Dùng TMDB nếu có TMDB_API_KEY
 * - Mặc định chạy tổ hợp không cần khoá API: IMDb + Wikipedia tiếng Việt + Wikidata + TVmaze + AniList
 *   để lấy đúng Tên tiếng Việt / Tên gốc, Poster chuẩn 2:3, Quốc gia và Đài truyền hình / Nền tảng phát sóng.
 */
export async function searchMovieCatalog(
  env: Env,
  rawQuery: string
): Promise<{ results: MovieSearchCandidate[]; source: string }> {
  const cleanQuery = rawQuery.trim().replace(/\s+/g, ' ');
  if (cleanQuery.length < 2) {
    return { results: [], source: 'empty' };
  }

  const nowIso = new Date().toISOString();
  const cacheKey = `movie_search:v2:${cleanQuery.toLowerCase()}`;

  const cached = await env.DB.prepare(
    `SELECT payload_json, expires_at FROM media_lookup_cache WHERE cache_key = ?`
  )
    .bind(cacheKey)
    .first<{ payload_json: string; expires_at: string }>();

  if (cached && cached.expires_at > nowIso) {
    try {
      const parsed = JSON.parse(cached.payload_json) as {
        results: MovieSearchCandidate[];
        source: string;
      };
      return { results: parsed.results, source: `${parsed.source}:cache` };
    } catch {
      // ignore corrupted cache
    }
  }

  // 1. Ưu tiên TMDB nếu đã cấu hình khoá
  const tmdbResults = await searchViaTmdbIfConfigured(env, cleanQuery);
  if (tmdbResults && tmdbResults.length > 0) {
    const expiresAt = new Date(Date.now() + SEARCH_CACHE_TTL_MS).toISOString();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at) VALUES (?, ?, ?)`
    )
      .bind(cacheKey, JSON.stringify({ results: tmdbResults, source: 'tmdb' }), expiresAt)
      .run();
    return { results: tmdbResults, source: 'tmdb' };
  }

  // 2. Chạy song song 3 nguồn công khai không cần API Key: IMDb + Wikipedia tiếng Việt + AniList
  const [imdbRaw, viWikiHits, anilistWorks] = await Promise.all([
    searchImdbSuggestions(cleanQuery),
    searchVietnameseWikipediaWorks(cleanQuery),
    searchAnilistAnime(cleanQuery)
  ]);

  const worksByImdb = new Map<string, EnrichedWork>();

  // Đưa các kết quả IMDb ban đầu vào danh sách
  for (const hit of imdbRaw.slice(0, 6)) {
    const kind = mapImdbQidToKind(hit.qid);
    if (!kind || !hit.id) continue;
    worksByImdb.set(hit.id, {
      externalSource: 'imdb',
      externalId: hit.id,
      imdbId: hit.id,
      title: (hit.l || 'Phim').slice(0, 160),
      originalTitle: null,
      year: typeof hit.y === 'number' ? hit.y : null,
      kind,
      countryCodes: [],
      language: null,
      rawNetwork: null,
      posterUrl: optimizePosterUrl(hit.i?.imageUrl ?? null),
      castHint: hit.s ?? null
    });
  }

  // Bổ sung các phim tìm từ Wikipedia tiếng Việt (rất mạnh cho tên thuần Việt như "Mai", "Khi cuộc đời cho bạn quả quýt")
  const wikiQids = viWikiHits.map((w) => w.qid);
  const imdbSearchQids = await findWikidataQidsByImdbIds(Array.from(worksByImdb.keys()));
  const entities = await fetchWikidataEntities([...wikiQids, ...imdbSearchQids]);

  // Thu thập kết quả theo đúng thứ tự liên quan từ Wikipedia tiếng Việt:
  // - Có IMDb ID -> lấy thêm poster/năm từ IMDb
  // - Không có IMDb ID (VD: phim truyền hình VTV như "Mùa hè năm ấy") -> vẫn giữ lại bằng dữ liệu Wikipedia + Wikidata
  const missingImdbIds: string[] = [];
  const wikiMetaByQid = new Map<string, { hit: ViWikiHit; imdbId: string | null; entity: WikidataEntity | undefined }>();
  for (const w of viWikiHits) {
    const ent = entities[w.qid];
    const imdbIds = extractClaimStrings(ent, 'P345').filter((id) => /^tt\d+$/.test(id));
    const imdbId = imdbIds[0] ?? null;
    wikiMetaByQid.set(w.qid, { hit: w, imdbId, entity: ent });
    if (imdbId && !worksByImdb.has(imdbId) && missingImdbIds.length < 5) {
      missingImdbIds.push(imdbId);
    }
  }

  const fetchedImdbById = new Map<string, RawImdbHit | null>();
  if (missingImdbIds.length > 0) {
    const fetched = await Promise.all(
      missingImdbIds.map(async (imdbId) => ({
        imdbId,
        hit: await lookupImdbById(imdbId)
      }))
    );
    for (const item of fetched) {
      fetchedImdbById.set(item.imdbId, item.hit);
    }
  }

  // Giữ đúng thứ tự liên quan của viWikiHits (không đảo ngược như trước)
  const prioritizedWikiWorks: EnrichedWork[] = [];
  const prioritizedImdbIds = new Set<string>();
  const wikiStandaloneById = new Map<string, EnrichedWork>();

  for (const w of viWikiHits) {
    const meta = wikiMetaByQid.get(w.qid);
    if (!meta) continue;
    const { imdbId, entity } = meta;
    if (imdbId) {
      if (prioritizedImdbIds.has(imdbId)) continue;
      prioritizedImdbIds.add(imdbId);
      const existing = worksByImdb.get(imdbId);
      if (existing) {
        if (w.viPageTitle.toLowerCase() !== existing.title.toLowerCase()) {
          existing.originalTitle = existing.originalTitle ?? existing.title;
          existing.title = w.viPageTitle.slice(0, 160);
        }
        prioritizedWikiWorks.push(existing);
      } else {
        const imdbHit = fetchedImdbById.get(imdbId) ?? null;
        const kind = mapImdbQidToKind(imdbHit?.qid) ?? 'series';
        const enTitle = imdbHit?.l || entity?.labels?.en?.value || w.viPageTitle;
        const work: EnrichedWork = {
          externalSource: 'imdb',
          externalId: imdbId,
          imdbId,
          title: w.viPageTitle.slice(0, 160),
          originalTitle:
            enTitle && enTitle.toLowerCase() !== w.viPageTitle.toLowerCase() ? enTitle.slice(0, 160) : null,
          year: typeof imdbHit?.y === 'number' ? imdbHit.y : extractClaimYear(entity, 'P580') ?? extractClaimYear(entity, 'P577'),
          kind,
          countryCodes: [],
          language: null,
          rawNetwork: null,
          posterUrl: optimizePosterUrl(imdbHit?.i?.imageUrl ?? w.thumbnailUrl ?? null),
          castHint: imdbHit?.s ?? null
        };
        worksByImdb.set(imdbId, work);
        prioritizedWikiWorks.push(work);
      }
    } else {
      const fallback = inferWikiFallbackWork(w, entity);
      if (fallback) {
        wikiStandaloneById.set(fallback.externalId, fallback);
        prioritizedWikiWorks.push(fallback);
      }
    }
  }

  // Đặt lại thứ tự worksByImdb để các phim khớp Wikipedia tiếng Việt nằm đúng đầu danh sách
  const remainingImdbWorks = Array.from(worksByImdb.values()).filter(
    (w) => !w.imdbId || !prioritizedImdbIds.has(w.imdbId)
  );

  // Ánh xạ thông tin Quốc gia (P495), Đài gốc (P449), Nhà phân phối (P750) và Tên tiếng Việt từ Wikidata vào worksByImdb
  const unknownNetworkQids = new Set<string>();
  const pendingNetworkQidsByWorkKey = new Map<string, string[]>();

  for (const ent of Object.values(entities)) {
    const imdbId = extractClaimStrings(ent, 'P345').find((id) => /^tt\d+$/.test(id));
    const work = imdbId
      ? worksByImdb.get(imdbId)
      : ent.id
        ? wikiStandaloneById.get(ent.id)
        : undefined;
    if (!work) continue;
    const workKey = imdbId ?? work.externalId;

    const viLabel = ent.labels?.vi?.value ? cleanWikiPageTitle(ent.labels.vi.value) : null;
    if (viLabel && viLabel.toLowerCase() !== work.title.toLowerCase()) {
      work.originalTitle = work.originalTitle ?? work.title;
      work.title = viLabel.slice(0, 160);
    }

    const countryQids = extractClaimStrings(ent, 'P495');
    for (const cq of countryQids) {
      if (COUNTRY_QID_TO_ISO[cq] && !work.countryCodes.includes(COUNTRY_QID_TO_ISO[cq])) {
        work.countryCodes.push(COUNTRY_QID_TO_ISO[cq]);
      }
    }

    const netQids = [...extractClaimStrings(ent, 'P449'), ...extractClaimStrings(ent, 'P750')];
    const unresolved: string[] = [];
    for (const nq of netQids) {
      if (NETWORK_QID_TO_NAME[nq]) {
        if (!work.rawNetwork) work.rawNetwork = NETWORK_QID_TO_NAME[nq];
      } else if (/^Q\d+$/.test(nq)) {
        unresolved.push(nq);
        unknownNetworkQids.add(nq);
      }
    }
    if (!work.rawNetwork && unresolved.length > 0) {
      pendingNetworkQidsByWorkKey.set(workKey, unresolved);
    }
  }

  // Chạy song song: TVmaze cho phim bộ + giải tên các đài lạ còn lại trên Wikidata
  const orderedWorksForEnrich = [...prioritizedWikiWorks, ...remainingImdbWorks];
  const tvWorks = orderedWorksForEnrich
    .filter((w) => w.kind === 'series' && w.imdbId)
    .slice(0, 5);

  const [tvmazeList, extraNetEntities] = await Promise.all([
    Promise.all(
      tvWorks.map(async (w) => ({
        imdbId: w.imdbId!,
        info: await lookupTvmazeByImdb(w.imdbId!)
      }))
    ),
    unknownNetworkQids.size > 0
      ? fetchWikidataEntities(Array.from(unknownNetworkQids).slice(0, 8))
      : Promise.resolve({} as Record<string, WikidataEntity>)
  ]);

  for (const [workKey, qidList] of pendingNetworkQidsByWorkKey.entries()) {
    const work = worksByImdb.get(workKey) ?? wikiStandaloneById.get(workKey);
    if (!work || work.rawNetwork) continue;
    for (const qid of qidList) {
      const label = extraNetEntities[qid]?.labels?.vi?.value || extraNetEntities[qid]?.labels?.en?.value;
      if (label) {
        work.rawNetwork = label;
        break;
      }
    }
  }

  for (const item of tvmazeList) {
    if (!item.info) continue;
    const work = worksByImdb.get(item.imdbId);
    if (!work) continue;
    if (item.info.network) work.rawNetwork = item.info.network;
    if (item.info.countryCode) work.countryCodes.unshift(item.info.countryCode);
    if (item.info.language) work.language = item.info.language;
    if (!work.year && item.info.year) work.year = item.info.year;
    if (!work.posterUrl && item.info.posterUrl) work.posterUrl = item.info.posterUrl;
    if (item.info.isAnime) work.kind = 'anime';
  }

  const combinedWorks: EnrichedWork[] = [...prioritizedWikiWorks, ...remainingImdbWorks];

  // Ghép thêm Anime từ AniList nếu chưa trùng tên
  const seenTitles = new Set(combinedWorks.map((w) => (w.originalTitle || w.title).toLowerCase()));
  for (const aw of anilistWorks) {
    const k1 = aw.title.toLowerCase();
    const k2 = (aw.originalTitle ?? '').toLowerCase();
    if (!seenTitles.has(k1) && (!k2 || !seenTitles.has(k2))) {
      combinedWorks.push(aw);
    }
  }

  const results: MovieSearchCandidate[] = combinedWorks.slice(0, 8).map((w) => {
    const network = normalizeMovieNetwork(w.rawNetwork, w.kind);
    const region: MovieRegion = inferMovieRegion({
      countryCodes: w.countryCodes,
      language: w.language,
      network
    });
    return {
      externalSource: w.externalSource,
      externalId: w.externalId,
      title: w.title,
      originalTitle: w.originalTitle,
      year: w.year,
      kind: w.kind,
      region,
      network,
      posterUrl: w.posterUrl,
      subtitle: [
        MOVIE_KIND_LABELS[w.kind],
        w.year ? String(w.year) : null,
        MOVIE_REGION_META[region].shortLabel,
        network
      ]
        .filter(Boolean)
        .join(' · ')
    };
  });

  const ttl = results.length > 0 ? SEARCH_CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
  await env.DB.prepare(
    `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at) VALUES (?, ?, ?)`
  )
    .bind(cacheKey, JSON.stringify({ results, source: 'multi_public' }), new Date(Date.now() + ttl).toISOString())
    .run();

  return { results, source: 'multi_public' };
}
