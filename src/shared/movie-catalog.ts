import type { MovieKind, MovieRegion, MovieWatchStatus } from './types';

export interface MovieRegionMeta {
  id: MovieRegion;
  label: string;
  shortLabel: string;
  suggestedNetworks: readonly string[];
}

export const MOVIE_REGION_LIST: readonly MovieRegionMeta[] = [
  {
    id: 'han_quoc',
    label: 'Hàn Quốc',
    shortLabel: 'Hàn Quốc',
    suggestedNetworks: [
      'tvN',
      'Netflix',
      'SBS',
      'JTBC',
      'MBC',
      'KBS2',
      'ENA',
      'TVING',
      'Coupang Play',
      'Disney+',
      'Chiếu rạp'
    ]
  },
  {
    id: 'trung_quoc',
    label: 'Trung Quốc',
    shortLabel: 'Trung Quốc',
    suggestedNetworks: [
      'Tencent Video (WeTV)',
      'iQIYI',
      'Youku',
      'Mango TV',
      'Bilibili',
      'CCTV',
      'Netflix',
      'Chiếu rạp'
    ]
  },
  {
    id: 'viet_nam',
    label: 'Việt Nam',
    shortLabel: 'Việt Nam',
    suggestedNetworks: [
      'Chiếu rạp',
      'VTV',
      'VieON',
      'THVL',
      'HTV',
      'FPT Play',
      'Galaxy Play',
      'Netflix'
    ]
  },
  {
    id: 'au_my',
    label: 'Âu Mỹ',
    shortLabel: 'Âu Mỹ',
    suggestedNetworks: [
      'Netflix',
      'HBO / Max',
      'Apple TV+',
      'Disney+',
      'Prime Video',
      'Chiếu rạp',
      'AMC / FX',
      'BBC'
    ]
  },
  {
    id: 'nhat_ban',
    label: 'Nhật Bản',
    shortLabel: 'Nhật Bản',
    suggestedNetworks: [
      'Netflix',
      'Tokyo MX',
      'Fuji TV',
      'TBS',
      'TV Tokyo',
      'NTV',
      'Crunchyroll',
      'Chiếu rạp'
    ]
  },
  {
    id: 'thai_lan',
    label: 'Thái Lan',
    shortLabel: 'Thái Lan',
    suggestedNetworks: [
      'GMM25',
      'CH3 (Thái)',
      'One31',
      'Netflix',
      'WeTV',
      'Chiếu rạp'
    ]
  },
  {
    id: 'khac',
    label: 'Khu vực khác',
    shortLabel: 'Khác',
    suggestedNetworks: [
      'Netflix',
      'Chiếu rạp',
      'Disney+',
      'Prime Video',
      'Apple TV+',
      'HBO / Max',
      'Khác'
    ]
  }
] as const;

export const MOVIE_REGION_META: Record<MovieRegion, MovieRegionMeta> = Object.fromEntries(
  MOVIE_REGION_LIST.map((item) => [item.id, item])
) as Record<MovieRegion, MovieRegionMeta>;

export const MOVIE_KIND_LABELS: Record<MovieKind, string> = {
  series: 'Phim bộ',
  movie: 'Phim lẻ',
  anime: 'Anime'
};

export const MOVIE_WATCH_STATUS_LABELS: Record<MovieWatchStatus, string> = {
  want: 'Muốn xem',
  watching: 'Đang xem',
  watched: 'Đã xem'
};

const ISO_TO_REGION: Record<string, MovieRegion> = {
  KR: 'han_quoc',
  CN: 'trung_quoc',
  HK: 'trung_quoc',
  TW: 'trung_quoc',
  MO: 'trung_quoc',
  VN: 'viet_nam',
  JP: 'nhat_ban',
  TH: 'thai_lan',
  US: 'au_my',
  GB: 'au_my',
  UK: 'au_my',
  CA: 'au_my',
  AU: 'au_my',
  NZ: 'au_my',
  FR: 'au_my',
  DE: 'au_my',
  ES: 'au_my',
  IT: 'au_my',
  SE: 'au_my',
  NO: 'au_my',
  DK: 'au_my',
  IE: 'au_my',
  NL: 'au_my',
  BE: 'au_my',
  PL: 'au_my'
};

const LANGUAGE_TO_REGION: Record<string, MovieRegion> = {
  korean: 'han_quoc',
  ko: 'han_quoc',
  chinese: 'trung_quoc',
  mandarin: 'trung_quoc',
  cantonese: 'trung_quoc',
  zh: 'trung_quoc',
  vietnamese: 'viet_nam',
  vi: 'viet_nam',
  japanese: 'nhat_ban',
  ja: 'nhat_ban',
  thai: 'thai_lan',
  th: 'thai_lan',
  english: 'au_my',
  en: 'au_my',
  french: 'au_my',
  fr: 'au_my',
  spanish: 'au_my',
  es: 'au_my',
  german: 'au_my',
  de: 'au_my',
  italian: 'au_my',
  it: 'au_my'
};

/** Ánh xạ mã quốc gia ISO-2 (VD: KR, CN, VN, US, JP, TH) hoặc ngôn ngữ sang Khu vực */
export function inferMovieRegion(input: {
  countryCodes?: Array<string | null | undefined>;
  language?: string | null;
  network?: string | null;
}): MovieRegion {
  for (const rawCode of input.countryCodes ?? []) {
    const code = rawCode?.trim().toUpperCase();
    if (code && ISO_TO_REGION[code]) {
      return ISO_TO_REGION[code];
    }
  }
  const lang = input.language?.trim().toLowerCase();
  if (lang && LANGUAGE_TO_REGION[lang]) {
    return LANGUAGE_TO_REGION[lang];
  }
  const net = input.network?.trim().toLowerCase() ?? '';
  if (/\b(tvn|sbs|kbs|mbc|jtbc|ena|tving|coupang|ocn)\b/.test(net)) return 'han_quoc';
  if (/\b(tencent|wetv|iqiyi|youku|mango|bilibili|cctv|hunan|dragon tv)\b/.test(net)) return 'trung_quoc';
  if (/\b(vtv\d*|thvl\d*|htv\d*|vieon|fpt play|galaxy play)\b/.test(net)) return 'viet_nam';
  if (/\b(fuji tv|tokyo mx|tv tokyo|nhk|tbs|ntv|mbs|at-x)\b/.test(net)) return 'nhat_ban';
  if (/\b(gmm|ch3|channel 3|one31|channel 7)\b/.test(net)) return 'thai_lan';
  if (/\b(hbo|apple tv|amc|fx|bbc|cbs|nbc|abc|cw|showtime|peacock|hulu|paramount)\b/.test(net)) return 'au_my';
  return 'khac';
}

/** Chuẩn hoá tên Đài truyền hình / Nền tảng chiếu về dạng ngắn gọn, nhất quán cho người Việt */
export function normalizeMovieNetwork(
  rawNetwork: string | null | undefined,
  kind: MovieKind
): string {
  const raw = (rawNetwork ?? '').trim();
  if (!raw) {
    return kind === 'movie' ? 'Chiếu rạp' : 'Chưa rõ đài';
  }
  const lower = raw.toLowerCase();

  if (lower.includes('netflix')) return 'Netflix';
  if (lower.includes('tvn')) return 'tvN';
  if (/\bj\s*t\s*b\s*c\b/i.test(raw)) return 'JTBC';
  if (/\bsbs\b/i.test(raw)) return 'SBS';
  if (/\bkbs\s*2?\b/i.test(raw)) return 'KBS2';
  if (/\bmbc\b/i.test(raw)) return 'MBC';
  if (/\bena\b/i.test(raw)) return 'ENA';
  if (lower.includes('tving')) return 'TVING';
  if (lower.includes('coupang')) return 'Coupang Play';

  if (lower.includes('tencent') || lower.includes('wetv') || lower === 'qq') return 'Tencent Video (WeTV)';
  if (lower.includes('iqiyi')) return 'iQIYI';
  if (lower.includes('youku')) return 'Youku';
  if (lower.includes('mango') || lower.includes('hunan')) return 'Mango TV';
  if (lower.includes('bilibili')) return 'Bilibili';
  if (lower.includes('cctv')) return 'CCTV';

  if (/\bvtv\d*\b/i.test(raw) || lower.includes('vietnam television')) return 'VTV';
  if (lower.includes('vieon')) return 'VieON';
  if (lower.includes('fpt play')) return 'FPT Play';
  if (lower.includes('galaxy play')) return 'Galaxy Play';
  if (/\bthvl\d*\b/i.test(raw)) return 'THVL';
  if (/\bhtv\d*\b/i.test(raw)) return 'HTV';

  if (lower.includes('hbo') || lower === 'max') return 'HBO / Max';
  if (lower.includes('apple tv')) return 'Apple TV+';
  if (lower.includes('disney')) return 'Disney+';
  if (lower.includes('prime video') || lower.includes('amazon')) return 'Prime Video';
  if (/\b(amc|fx)\b/i.test(raw)) return 'AMC / FX';
  if (/\bbbc\b/i.test(raw)) return 'BBC';
  if (lower.includes('hulu')) return 'Hulu';
  if (lower.includes('paramount')) return 'Paramount+';
  if (lower.includes('peacock')) return 'Peacock';

  if (lower.includes('fuji')) return 'Fuji TV';
  if (lower.includes('tokyo mx')) return 'Tokyo MX';
  if (lower.includes('tv tokyo')) return 'TV Tokyo';
  if (/\btbs\b/i.test(raw)) return 'TBS';
  if (/\bntv\b/i.test(raw) || lower.includes('nippon')) return 'NTV';
  if (/\bnhk\b/i.test(raw)) return 'NHK';
  if (lower.includes('crunchyroll')) return 'Crunchyroll';

  if (lower.includes('gmm')) return 'GMM25';
  if (lower.includes('channel 3') || /\bch3\b/i.test(raw)) return 'CH3 (Thái)';
  if (lower.includes('one31') || lower.includes('one 31')) return 'One31';

  // Nếu là hãng phát hành phim chiếu rạp (CGV, Lotte, Warner Bros, Universal, Sony, A24, Paramount Pictures...)
  if (
    kind === 'movie' &&
    /\b(cgv|lotte|galaxy studio|warner|universal|paramount pictures|sony pictures|columbia|20th century|walt disney studios|a24|neon|lionsgate|toho)\b/i.test(
      raw
    )
  ) {
    return 'Chiếu rạp';
  }

  return raw.slice(0, 40);
}

export function buildMovieCanonicalKey(input: {
  externalSource?: string | null;
  externalId?: string | null;
  title: string;
  year?: number | null;
}): string {
  const src = input.externalSource?.trim().toLowerCase();
  const extId = input.externalId?.trim();
  if (src && src !== 'manual' && extId) {
    return `${src}:${extId}`;
  }
  const normTitle = input.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `manual:${normTitle || 'movie'}:${input.year ?? 0}`;
}
