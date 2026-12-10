import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  ClimateCoverageStat,
  ClosetGapAnalysis,
  DaNangClimateMode,
  FashionTrendFormula,
  FashionWeeklyDigest,
  PurchaseCheckResult,
  UnwornWardrobeHint,
  WardrobeCategory,
  WardrobeItem
} from '../../shared/types';
import { getCityConfig, normalizeCity } from '../../shared/city';
import { getVnDateParts, isItemCleanOnDate } from '../../shared/date-vn';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import { assertSafePublicHttpsUrl, fetchTextWithLimits } from '../privacy/safe-fetch';

async function loadActiveWardrobeItems(
  db: HubDatabase,
  todayVn: string
): Promise<WardrobeItem[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, category, image_url, image_file_id, bg_removed, color_primary, material,
              warmth_level, water_safe, hem_clearance, formality, climate_modes_json, status,
              wash_until_date_vn, wear_count, last_worn_date_vn, created_at
       FROM wardrobe_items
       WHERE status = 'active'
       ORDER BY created_at DESC`
    )
    .all<{
      id: string;
      name: string;
      category: WardrobeItem['category'];
      image_url: string;
      image_file_id: string;
      bg_removed: number;
      color_primary: string;
      material: string;
      warmth_level: number;
      water_safe: number;
      hem_clearance: WardrobeItem['hemClearance'];
      formality: number;
      climate_modes_json: string;
      status: 'active' | 'archived';
      wash_until_date_vn: string | null;
      wear_count: number;
      last_worn_date_vn: string | null;
      created_at: string;
    }>();

  return results.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    imageUrl: r.image_url,
    imageFileId: r.image_file_id,
    bgRemoved: r.bg_removed === 1,
    colorPrimary: r.color_primary,
    material: r.material,
    warmthLevel: r.warmth_level,
    waterSafe: r.water_safe === 1,
    hemClearance: r.hem_clearance,
    formality: r.formality,
    climateModes: JSON.parse(r.climate_modes_json),
    status: r.status,
    washUntilDateVn: r.wash_until_date_vn,
    isCleanToday: isItemCleanOnDate(r.wash_until_date_vn, todayVn),
    wearCount: r.wear_count,
    lastWornDateVn: r.last_worn_date_vn,
    createdAt: r.created_at
  }));
}

const CLIMATE_MODES_META: Array<{ mode: DaNangClimateMode; label: string }> = [
  { mode: 'heavy_rain', label: 'Mưa Bão & Ngập Cục Bộ' },
  { mode: 'extreme_heat', label: 'Hè Nắng Gắt & Oi Ẩm' },
  { mode: 'cool_humid', label: 'Mát & Ẩm (Đêm/Sáng Se Lạnh)' },
  { mode: 'dry_warm', label: 'Khô Vàng Dễ Chịu' }
];

function itemFitsClimateHardRules(item: WardrobeItem, mode: DaNangClimateMode): boolean {
  if (mode === 'heavy_rain') {
    if (item.material === 'suede') return false;
    if (item.hemClearance === 'floor_drag') return false;
    if (item.warmthLevel >= 4) return false;
  }
  if (mode === 'extreme_heat') {
    if (item.warmthLevel >= 4) return false;
    if (item.category === 'outerwear' && item.warmthLevel >= 3) return false;
  }
  return item.climateModes.includes(mode);
}

function countValidCombosForMode(items: WardrobeItem[], mode: DaNangClimateMode): {
  tops: number;
  bottoms: number;
  outerwear: number;
  shoes: number;
  onepiece: number;
  waterSafeCount: number;
  combos: number;
} {
  const eligible = items.filter((i) => itemFitsClimateHardRules(i, mode));
  const tops = eligible.filter((i) => i.category === 'top').length;
  const bottoms = eligible.filter((i) => i.category === 'bottom').length;
  const outerwear = eligible.filter((i) => i.category === 'outerwear').length;
  const shoesAll = eligible.filter((i) => i.category === 'shoes');
  const shoes =
    mode === 'heavy_rain'
      ? shoesAll.filter((s) => s.waterSafe).length
      : shoesAll.length;
  const onepiece = eligible.filter((i) => i.category === 'onepiece').length;
  const waterSafeCount = eligible.filter((i) => i.waterSafe).length;

  const baseCore = tops * bottoms + onepiece;
  const shoeFactor = shoes > 0 ? Math.min(2, shoes) : 0;
  const outerMultiplier =
    mode === 'cool_humid' || mode === 'heavy_rain' ? (outerwear > 0 ? 1 : 0.5) : 1;

  // Nếu thiếu giày an toàn hoặc thiếu áo khoác cho mùa mưa/mát ẩm, số bộ hoàn chỉnh giảm mạnh để phản ánh lỗ hổng thật
  const combos =
    baseCore === 0
      ? 0
      : Math.round(baseCore * (shoeFactor > 0 ? shoeFactor : 0.4) * outerMultiplier);

  return { tops, bottoms, outerwear, shoes, onepiece, waterSafeCount, combos };
}

async function loadSelectedCityFromDb(db: HubDatabase) {
  const row = await db
    .prepare(`SELECT climate_prefs_json FROM profile_dna WHERE id = 1`)
    .first<{ climate_prefs_json: string }>();
  if (!row) return getCityConfig('danang');
  try {
    const parsed = JSON.parse(row.climate_prefs_json) as { city?: string };
    return getCityConfig(normalizeCity(parsed.city));
  } catch {
    return getCityConfig('danang');
  }
}

export async function computeClosetGapAnalysis(
  db: HubDatabase,
  todayVn: string
): Promise<ClosetGapAnalysis> {
  const [items, cityCfg] = await Promise.all([
    loadActiveWardrobeItems(db, todayVn),
    loadSelectedCityFromDb(db)
  ]);
  const coverageByClimate: ClimateCoverageStat[] = [];
  const gapWarnings: string[] = [];

  for (const { mode, label } of CLIMATE_MODES_META) {
    const c = countValidCombosForMode(items, mode);
    let status: 'solid' | 'thin' | 'missing' = 'solid';
    if (c.combos === 0 || (c.tops === 0 && c.onepiece === 0) || (c.bottoms === 0 && c.onepiece === 0)) {
      status = 'missing';
    } else if (
      c.combos < 4 ||
      (mode === 'heavy_rain' && (c.shoes === 0 || c.outerwear === 0)) ||
      (mode === 'cool_humid' && cityCfg.hasCoolSeason && c.outerwear === 0)
    ) {
      status = 'thin';
    }

    coverageByClimate.push({
      mode,
      label,
      tops: c.tops,
      bottoms: c.bottoms,
      outerwear: c.outerwear,
      shoes: c.shoes,
      waterSafeCount: c.waterSafeCount,
      estimatedOutfitCombos: c.combos,
      status
    });

    if (items.length > 0) {
      if (status === 'missing') {
        gapWarnings.push(
          `Chế độ "${label}" hiện chưa ghép đủ bộ hoàn chỉnh (thiếu áo hoặc quần tương thích).`
        );
      }
      if (mode === 'heavy_rain' && c.shoes === 0) {
        gapWarnings.push(
          `Mùa mưa tại ${cityCfg.name} đang thiếu giày hoặc sandal chịu nước (hiện có 0 đôi an toàn khi đường ngập).`
        );
      }
      if (mode === 'heavy_rain' && c.outerwear === 0) {
        gapWarnings.push(
          `Thiếu áo khoác trượt nước/gió gọn cho ngày mưa ẩm tại ${cityCfg.name}.`
        );
      }
      if (mode === 'extreme_heat' && c.tops < 2) {
        gapWarnings.push(
          'Mùa nắng gắt mới có dưới 2 áo thoáng (linen/cotton độ ấm 1–2) — dễ kẹt khi khoá giặt 3 ngày.'
        );
      }
      if (mode === 'cool_humid' && cityCfg.hasCoolSeason && c.outerwear === 0) {
        gapWarnings.push(
          'Tiết trời mát ẩm Th12–Th1 đang thiếu lớp áo khoác gió nhẹ khi chạy xe máy sáng sớm/tối.'
        );
      }
    }
  }

  const todayMs = Date.parse(todayVn);
  const unwornItems: UnwornWardrobeHint[] = items
    .map((item) => {
      const daysUnworn = item.lastWornDateVn
        ? Math.max(0, Math.floor((todayMs - Date.parse(item.lastWornDateVn)) / 86_400_000))
        : null;
      return {
        id: item.id,
        name: item.name,
        category: item.category,
        colorPrimary: item.colorPrimary,
        wearCount: item.wearCount,
        lastWornDateVn: item.lastWornDateVn,
        daysUnworn
      };
    })
    .filter((u) => u.wearCount === 0 || (u.daysUnworn !== null && u.daysUnworn >= 30))
    .sort((a, b) => a.wearCount - b.wearCount || (b.daysUnworn ?? 999) - (a.daysUnworn ?? 999))
    .slice(0, 8);

  if (items.length > 0 && unwornItems.length >= 3) {
    gapWarnings.push(
      `Bạn còn ${unwornItems.length} món đồ lâu chưa mặc (>30 ngày hoặc 0 lần) — nên xoay vòng lại trước khi nghĩ tới mua mới.`
    );
  }

  return {
    totalActiveItems: items.length,
    coverageByClimate,
    unwornItems,
    gapWarnings: gapWarnings.slice(0, 5)
  };
}

function normalizeToken(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export async function evaluatePurchaseAgainstCloset(
  db: HubDatabase,
  todayVn: string,
  candidate: {
    name: string;
    category: WardrobeCategory;
    colorPrimary: string;
    material: string;
    warmthLevel: number;
    waterSafe: boolean;
    hemClearance: 'high' | 'normal' | 'floor_drag';
    formality: number;
    climateModes: DaNangClimateMode[];
  }
): Promise<PurchaseCheckResult> {
  const existing = await loadActiveWardrobeItems(db, todayVn);

  const candColor = normalizeToken(candidate.colorPrimary);
  const candMat = normalizeToken(candidate.material);
  const candModes = new Set(candidate.climateModes);

  // 1. Quét trùng lặp theo danh mục + màu sắc + chất liệu / chế độ khí hậu
  const similarOwnedItems = existing
    .filter((item) => {
      if (item.category !== candidate.category) return false;
      const itemColor = normalizeToken(item.colorPrimary);
      const colorOverlap =
        candColor.length > 0 &&
        (itemColor.includes(candColor) || candColor.includes(itemColor));
      const sameMaterial = normalizeToken(item.material) === candMat;
      const sharedModes = item.climateModes.filter((m) => candModes.has(m)).length;
      return colorOverlap || (sameMaterial && sharedModes >= 2);
    })
    .map((item) => ({
      id: item.id,
      name: item.name,
      colorPrimary: item.colorPrimary,
      material: item.material,
      wearCount: item.wearCount
    }))
    .slice(0, 5);

  // 2. Giả lập số lượng bộ phối hợp lệ Đà Nẵng TRƯỚC và SAU khi thêm món dự kiến mua
  const syntheticItem: WardrobeItem = {
    id: 'candidate-preview',
    name: candidate.name,
    category: candidate.category,
    imageUrl: '',
    imageFileId: '',
    bgRemoved: true,
    colorPrimary: candidate.colorPrimary,
    material: candidate.material,
    warmthLevel: candidate.warmthLevel,
    waterSafe: candidate.waterSafe,
    hemClearance: candidate.hemClearance,
    formality: candidate.formality,
    climateModes: candidate.climateModes,
    status: 'active',
    washUntilDateVn: null,
    isCleanToday: true,
    wearCount: 0,
    lastWornDateVn: null,
    createdAt: new Date().toISOString()
  };

  let beforeCombos = 0;
  let afterCombos = 0;
  const climateModesImproved: DaNangClimateMode[] = [];

  for (const { mode } of CLIMATE_MODES_META) {
    const before = countValidCombosForMode(existing, mode).combos;
    const after = countValidCombosForMode([...existing, syntheticItem], mode).combos;
    beforeCombos += before;
    afterCombos += after;
    if (after > before) {
      climateModesImproved.push(mode);
    }
  }

  const unlockedCombosDelta = Math.max(0, afterCombos - beforeCombos);

  let duplicateRisk: 'high' | 'medium' | 'low' = 'low';
  if (similarOwnedItems.length >= 2) {
    duplicateRisk = 'high';
  } else if (similarOwnedItems.length === 1) {
    const only = similarOwnedItems[0];
    const exactColor = normalizeToken(only.colorPrimary) === candColor;
    duplicateRisk = exactColor ? 'high' : 'medium';
  }

  let recommendation: 'skip_duplicate' | 'cool_down_first' | 'fills_real_gap';
  let verdict: string;

  if (duplicateRisk === 'high' && unlockedCombosDelta <= 2) {
    recommendation = 'skip_duplicate';
    verdict = `Cảnh báo trùng đồ cao: Tủ bạn đã có ${similarOwnedItems.length} món rất giống (${similarOwnedItems.map((i) => i.name).join(', ')}) và món mới chỉ mở thêm +${unlockedCombosDelta} bộ phối. Nên bỏ qua để giữ tiền.`;
  } else if (unlockedCombosDelta >= 4 && duplicateRisk === 'low') {
    recommendation = 'fills_real_gap';
    verdict = `Lấp đúng lỗ hổng tủ đồ! Món "${candidate.name}" mở khóa thêm +${unlockedCombosDelta} bộ phối hợp lệ (từ ${beforeCombos} lên ${afterCombos}) mà không bị trùng với đồ hiện có.`;
  } else {
    recommendation = 'cool_down_first';
    verdict =
      similarOwnedItems.length > 0
        ? `Có ${similarOwnedItems.length} món tương tự trong tủ, nhưng món này mở thêm +${unlockedCombosDelta} bộ phối. Nên đẩy vào Kho Làm Nguội trước khi chốt mua.`
        : `Món này mở thêm +${unlockedCombosDelta} bộ phối mới. Hãy đẩy qua Kho Làm Nguội để kiểm tra lại nhu cầu thực tế.`;
  }

  return {
    duplicateRisk,
    similarOwnedItems,
    beforeCombos,
    afterCombos,
    unlockedCombosDelta,
    climateModesImproved,
    recommendation,
    verdict
  };
}

function decodeBasicXml(str: string): string {
  return str
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

interface CachedFashionHeadline {
  title: string;
  url: string | null;
  sourceLabel: string;
}

export async function fetchOptionalFashionRssHeadlines(
  rssUrlsRaw: string | undefined
): Promise<CachedFashionHeadline[]> {
  const candidates = (rssUrlsRaw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  const collected: CachedFashionHeadline[] = [];

  for (const rawUrl of candidates) {
    const safeFeedUrl = await assertSafePublicHttpsUrl(rawUrl);
    if (!safeFeedUrl) continue;

    try {
      const res = await fetchTextWithLimits(
        safeFeedUrl,
        { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } },
        { timeoutMs: 3500, maxBytes: 512 * 1024 }
      );
      if (!res.ok) continue;
      if (
        !res.contentType.includes('xml') &&
        !res.contentType.includes('rss') &&
        !res.contentType.includes('atom')
      ) {
        continue;
      }
      const xml = res.text;
      const host = new URL(safeFeedUrl).hostname.replace(/^www\./, '');
      const itemRegex = /<(?:item|entry)>([\s\S]*?)<\/(?:item|entry)>/gi;
      let match: RegExpExecArray | null;
      while ((match = itemRegex.exec(xml)) !== null && collected.length < 3) {
        const block = match[1];
        const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const linkMatch =
          block.match(/<link[^>]*href="([^"]+)"/i) ?? block.match(/<link>([\s\S]*?)<\/link>/i);
        if (titleMatch) {
          const title = decodeBasicXml(titleMatch[1]).slice(0, 120);
          const url = sanitizeHttpUrl(linkMatch ? decodeBasicXml(linkMatch[1]) : null);
          if (title.length >= 6) {
            collected.push({ title, url, sourceLabel: host });
          }
        }
      }
    } catch {
      // Bỏ qua lỗi mạng/redirect/kích thước RSS thời trang
    }
  }

  return collected;
}

function matchClosetToTheme(
  items: WardrobeItem[],
  predicate: (item: WardrobeItem) => boolean,
  fallbackCount = 3
): FashionTrendFormula['matchedClosetItems'] {
  const matched = items.filter(predicate);
  const pool = matched.length > 0 ? matched : items;

  // Chọn tối đa 1 áo + 1 quần + 1 khoác/giày để ra đúng công thức phối từ đồ sẵn có
  const picked: WardrobeItem[] = [];
  const preferredOrder: WardrobeCategory[] = ['top', 'bottom', 'outerwear', 'shoes', 'onepiece'];
  for (const cat of preferredOrder) {
    const found = pool.find((i) => i.category === cat && !picked.some((p) => p.id === i.id));
    if (found) picked.push(found);
    if (picked.length >= fallbackCount) break;
  }

  return picked.map((i) => ({
    id: i.id,
    name: i.name,
    category: i.category,
    colorPrimary: i.colorPrimary
  }));
}

function buildFormulasFromCloset(
  isoWeekVn: string,
  items: WardrobeItem[],
  liveHeadlines: ReadonlyArray<CachedFashionHeadline>,
  cityName = 'Đà Nẵng'
): FashionTrendFormula[] {
  const themes = [
    {
      id: `fashion-${isoWeekVn}-1`,
      trendTitle:
        liveHeadlines[0]?.title || 'Tối giản Đơn sắc & Phom Gọn Gàng',
      sourceLabel: liveHeadlines[0]?.sourceLabel || `Điểm tin Tối giản ${cityName}`,
      sourceUrl: sanitizeHttpUrl(liveHeadlines[0]?.url ?? null),
      danangAdaptation:
        `Giữ bảng màu trung tính (Đen / Xám / Navy / Kem) với độ tương phản nhẹ — nhìn chỉn chu khi họp và mát mắt dưới nắng ${cityName}.`,
      matcher: (i: WardrobeItem) =>
        /đen|navy|xám|trắng|kem|be/i.test(i.colorPrimary) && i.formality >= 3,
      antiShoppingTip:
        'Tận dụng lại chính áo polo/sơ mi trung tính + quần gấu gọn bạn đã có, chỉ cần xắn tay áo gọn là ra phom mới.'
    },
    {
      id: `fashion-${isoWeekVn}-2`,
      trendTitle:
        liveHeadlines[1]?.title || 'Gọn Nhẹ & Chịu Ẩm Mưa Bất Chợt',
      sourceLabel: liveHeadlines[1]?.sourceLabel || `Thực chiến Khí hậu ${cityName}`,
      sourceUrl: sanitizeHttpUrl(liveHeadlines[1]?.url ?? null),
      danangAdaptation:
        `Phối lớp trong thoáng mồ hôi kèm lớp ngoài trượt nước/chắn gió mỏng cho những buổi chạy xe máy tại ${cityName}.`,
      matcher: (i: WardrobeItem) =>
        i.waterSafe || i.climateModes.includes('heavy_rain') || i.climateModes.includes('cool_humid'),
      antiShoppingTip:
        'Không cần mua thêm áo khoác mới — ghép áo thun khô nhanh sẵn có với áo khoác gió & giày/sandal chịu nước.'
    },
    {
      id: `fashion-${isoWeekVn}-3`,
      trendTitle:
        liveHeadlines[2]?.title || 'Chất liệu Linen / Cotton Mỏng Thở Tự Nhiên',
      sourceLabel: liveHeadlines[2]?.sourceLabel || 'Tủ đồ Bền vững',
      sourceUrl: sanitizeHttpUrl(liveHeadlines[2]?.url ?? null),
      danangAdaptation:
        `Đẩy các món độ ấm 1–2 ít mặc gần đây lên trước để tăng độ thoáng khi độ ẩm ${cityName} > 75%.`,
      matcher: (i: WardrobeItem) =>
        i.warmthLevel <= 2 || i.material === 'linen' || i.material === 'cotton',
      antiShoppingTip:
        'Thay vì săn sale, hãy mặc xoay vòng các món ít lượt mặc nhất trong tủ đồ hiện tại của bạn.'
    }
  ];

  return themes.map((t) => ({
    id: t.id,
    trendTitle: t.trendTitle,
    sourceLabel: t.sourceLabel,
    sourceUrl: t.sourceUrl,
    danangAdaptation: t.danangAdaptation,
    matchedClosetItems: matchClosetToTheme(items, t.matcher, 3),
    antiShoppingTip: t.antiShoppingTip
  }));
}

export async function loadOrRefreshWeeklyFashionDigest(
  env: Env,
  force = false
): Promise<FashionWeeklyDigest> {
  const { dateVn, isoWeekVn } = getVnDateParts();
  const [items, cityCfg] = await Promise.all([
    loadActiveWardrobeItems(env.DB, dateVn),
    loadSelectedCityFromDb(env.DB)
  ]);

  if (!force) {
    const cached = await env.DB.prepare(
      `SELECT items_json, created_at FROM trend_digests
       WHERE digest_type = 'fashion_weekly' AND period_key = ?`
    )
      .bind(isoWeekVn)
      .first<{ items_json: string; created_at: string }>();

    if (cached) {
      try {
        const parsed = JSON.parse(cached.items_json) as {
          source: 'rss_live' | 'curated_local';
          headlines?: CachedFashionHeadline[];
        };
        if (Array.isArray(parsed.headlines)) {
          return {
            periodKey: isoWeekVn,
            source: parsed.source,
            generatedAt: cached.created_at,
            formulas: buildFormulasFromCloset(isoWeekVn, items, parsed.headlines, cityCfg.name)
          };
        }
      } catch {
        // Recompute if malformed or legacy shape
      }
    }
  }

  const liveHeadlines = await fetchOptionalFashionRssHeadlines(env.FASHION_RSS_URLS);
  const source: 'rss_live' | 'curated_local' = liveHeadlines.length > 0 ? 'rss_live' : 'curated_local';
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO trend_digests (id, digest_type, period_key, items_json, created_at)
     VALUES (?, 'fashion_weekly', ?, ?, ?)
     ON CONFLICT(digest_type, period_key) DO UPDATE SET
       items_json = excluded.items_json,
       created_at = excluded.created_at`
  )
    .bind(
      `td-fashion-${isoWeekVn}`,
      isoWeekVn,
      JSON.stringify({ source, headlines: liveHeadlines }),
      nowIso
    )
    .run();

  return {
    periodKey: isoWeekVn,
    source,
    generatedAt: nowIso,
    formulas: buildFormulasFromCloset(isoWeekVn, items, liveHeadlines, cityCfg.name)
  };
}
