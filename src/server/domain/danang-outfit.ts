import type {
  CalendarEventItem,
  DaNangClimateMode,
  OutfitCandidate,
  ProfileDna,
  SupportedCity,
  WardrobeCategory,
  WardrobeItem,
  WeatherSnapshot
} from '../../shared/types';
import { getCityConfig } from '../../shared/city';
import { isItemCleanOnDate } from '../../shared/date-vn';

export interface ClimateClassification {
  mode: DaNangClimateMode;
  label: string;
  summary: string;
  maintenanceTip: string;
}

export function classifyDaNangClimate(
  weather: WeatherSnapshot,
  monthVn: number,
  city: SupportedCity = 'danang'
): ClimateClassification {
  const cityCfg = getCityConfig(city);
  const isHcm = cityCfg.id === 'hcm';
  const isHcmRainySeason = isHcm && monthVn >= 5 && monthVn <= 11;

  // Ưu tiên thời tiết thực tế trong ngày trước, sau đó tham chiếu đặc trưng mùa từng thành phố
  if (weather.maxRainProbPct >= 60 || weather.precipSumMm >= 4.0) {
    return {
      mode: 'heavy_rain',
      label: isHcm ? 'Mưa Rào Chiều & Đường Ướt' : 'Mưa Bão & Ngập Cục Bộ',
      summary: isHcm
        ? `TP.HCM có khả năng mưa rào ${weather.maxRainProbPct}% (${weather.precipSumMm}mm), ẩm ${weather.humidityPct}%. Tránh giày da lộn & quần dài quét đất khi chạy xe chiều.`
        : `Khả năng mưa tới ${weather.maxRainProbPct}% (${weather.precipSumMm}mm), ẩm ${weather.humidityPct}%. Tránh giày da lộn & quần dài quét đất.`,
      maintenanceTip: isHcm
        ? 'Mùa mưa rào TP.HCM (Th5–Th11): Chuẩn bị sẵn áo mưa trong cốp xe, kiểm tra gạt mưa/phanh và phơi thoáng đồ ẩm.'
        : 'Mùa mưa ẩm Đà Nẵng: Khơi thông thoát nước, bật máy hút ẩm & tuyệt đối không cất quần áo còn hơi ẩm.'
    };
  }

  if (weather.apparentTempC >= 34 || weather.tempMaxC >= 33) {
    return {
      mode: 'extreme_heat',
      label: isHcm ? 'Nắng Nóng & Oi Bức' : 'Hè Nắng Gắt & Oi Ẩm',
      summary: `Nhiệt cảm nhận ${weather.apparentTempC}°C, UV ${weather.uvIndexMax}. Ưu tiên vải linen/cotton siêu thoáng và áo khoác chống UV khi chạy xe.`,
      maintenanceTip: `Đợt nắng gắt ${cityCfg.name}: Kiểm tra vệ sinh lưới lọc điều hòa để tiết kiệm điện và làm mát sâu.`
    };
  }

  // TP.HCM không có đợt lạnh mùa đông (Th12–Th1 là mùa khô nắng); chỉ Đà Nẵng mới kích hoạt mùa mát ẩm theo tháng
  const isCoolWeather = cityCfg.hasCoolSeason
    ? weather.tempMinC <= 21 || weather.tempCurrentC <= 22 || monthVn === 12 || monthVn === 1
    : weather.tempMinC <= 20 && weather.tempCurrentC <= 22;

  if (isCoolWeather) {
    return {
      mode: 'cool_humid',
      label: 'Mát & Ẩm (Se Lạnh Đêm/Sáng)',
      summary: `Biên độ ${weather.tempMinC}–${weather.tempMaxC}°C, ẩm ${weather.humidityPct}%. Nên phối layer mỏng kèm áo khoác gió nhẹ khi ra đường sớm/tối.`,
      maintenanceTip:
        'Tiết trời mát ẩm Th12–Th1: Kiểm tra hộp hút ẩm trong tủ quần áo và ngăn đựng đồ điện tử.'
    };
  }

  return {
    mode: 'dry_warm',
    label: isHcm ? (isHcmRainySeason ? 'Nắng Nhẹ · Coi Chừng Mưa Chiều' : 'Khô Nắng Dễ Chịu') : 'Khô Vàng Dễ Chịu',
    summary: isHcm && isHcmRainySeason
      ? `TP.HCM ${weather.tempMinC}–${weather.tempMaxC}°C, xác suất mưa ${weather.maxRainProbPct}%. Mùa mưa Th5–Th11 vẫn nên thủ sẵn áo mưa gọn cho buổi chiều.`
      : `Trời tạnh ráo ${weather.tempMinC}–${weather.tempMaxC}°C, mưa thấp (${weather.maxRainProbPct}%). Thoải mái diện sneaker, sơ mi cotton/linen.`,
    maintenanceTip: isHcm
      ? 'Mùa khô TP.HCM (Th12–Th4): Thời điểm tốt vệ sinh điều hòa và kiểm tra lốp/dầu xe trước đợt nắng đỉnh điểm.'
      : 'Mùa khô vàng Th2–Th4 Đà Nẵng: Thời điểm lý tưởng đặt lịch bảo dưỡng điều hòa trước mùa nóng tháng 5.'
  };
}

export function filterAndBuildOutfits(params: {
  allItems: WardrobeItem[];
  todayVn: string;
  climateMode: DaNangClimateMode;
  weather: WeatherSnapshot;
  dna: ProfileDna;
  calendarEvents: CalendarEventItem[];
  negativeItemIds?: Set<string>;
  wornTodayItemIds?: Set<string>;
  learnedOutfitRules?: ReadonlyArray<string>;
}): {
  outfitPicks: OutfitCandidate[];
  hardFilterRulesApplied: string[];
} {
  const {
    allItems,
    todayVn,
    climateMode,
    weather,
    dna,
    calendarEvents,
    negativeItemIds = new Set(),
    wornTodayItemIds = new Set(),
    learnedOutfitRules = []
  } = params;

  const rulesApplied: string[] = [];
  const neverKeywords = dna.styleDna.neverWear
    .map((s) => s.toLowerCase().trim())
    .filter((s) => s.length > 0);

  // Bước 1: Lọc đồ sạch (wash_until_date_vn <= todayVn)
  const activeClean = allItems.filter(
    (item) => item.status === 'active' && isItemCleanOnDate(item.washUntilDateVn, todayVn)
  );

  const washingExcluded = allItems.filter(
    (item) => item.status === 'active' && !isItemCleanOnDate(item.washUntilDateVn, todayVn)
  ).length;
  if (washingExcluded > 0) {
    rulesApplied.push(`Đang loại ${washingExcluded} món trong chu kỳ giặt 3 ngày`);
  }

  // Bước 2: Luật lọc cứng thực chiến Đà Nẵng
  let filtered = activeClean.filter((item) => {
    const nameLower = item.name.toLowerCase();
    // Không vi phạm danh sách cấm mặc cá nhân (chỉ áp khi từ khóa không gắn điều kiện ngày mưa)
    for (const kw of neverKeywords) {
      if (kw.includes('mưa') && climateMode !== 'heavy_rain') continue;
      if (kw.includes('nóng') && climateMode !== 'extreme_heat') continue;
      if (nameLower.includes(kw)) return false;
    }

    if (climateMode === 'heavy_rain') {
      if (item.material === 'suede') return false;
      if (item.hemClearance === 'floor_drag') return false;
      if (item.warmthLevel >= 4 && weather.tempMaxC >= 24) return false;
    }

    if (climateMode === 'extreme_heat') {
      if (item.warmthLevel >= 4) return false;
      if (item.category === 'outerwear' && item.warmthLevel >= 3) return false;
    }

    return true;
  });

  if (climateMode === 'heavy_rain') {
    rulesApplied.push('Loại cứng giày da lộn & quần ống rộng quét đất do nguy cơ mưa/ngập');
    const waterSafeShoes = filtered.filter((i) => i.category === 'shoes' && i.waterSafe);
    if (waterSafeShoes.length > 0) {
      filtered = filtered.filter((i) => i.category !== 'shoes' || i.waterSafe);
      rulesApplied.push('Chỉ giữ giày/sandal chịu nước');
    }
  } else if (climateMode === 'extreme_heat') {
    rulesApplied.push('Loại đồ dày bí (độ ấm >= 4), ưu tiên linen/cotton thoáng mồ hôi');
  } else if (climateMode === 'cool_humid') {
    rulesApplied.push('Ưu tiên phối kèm lớp khoác chắn gió sáng sớm & tối');
  }

  const archetypeFormalityBase: Record<ProfileDna['styleDna']['archetype'], number> = {
    smart_casual: 4,
    minimalist: 3,
    streetwear: 2,
    sporty: 1
  };

  const targetFormality = calendarEvents.some((e) => e.formality === 'formal')
    ? 4
    : calendarEvents.some((e) => e.formality === 'smart_casual' || e.sanitizedCategory === 'work_meeting')
      ? Math.max(3, archetypeFormalityBase[dna.styleDna.archetype])
      : archetypeFormalityBase[dna.styleDna.archetype];

  const favoriteColorLower = dna.styleDna.favoriteColors.map((c) => c.toLowerCase().trim());
  const learnedJoined = learnedOutfitRules.join(' ').toLowerCase();
  const learnedPreferLight = /linen|siêu thoáng|độ ấm <= 2|tránh.*vải dày/.test(learnedJoined);
  const learnedPreferNeutral = /trung tính|tối giản/.test(learnedJoined);
  if (learnedOutfitRules.length > 0) {
    rulesApplied.push(`Đang áp dụng ${learnedOutfitRules.length} quy tắc cá nhân đã học`);
  }

  // Chấm điểm xoay vòng tủ đồ + khớp Hồ sơ DNA cá nhân + Quy tắc Tầng 3
  const scoreItem = (item: WardrobeItem): number => {
    let score = 50;
    if (item.climateModes.includes(climateMode)) score += 18;
    score -= Math.abs(item.formality - targetFormality) * 6;
    if (favoriteColorLower.some((fc) => fc && item.colorPrimary.toLowerCase().includes(fc))) {
      score += 10;
    }
    if (learnedPreferLight && (item.warmthLevel <= 2 || item.material === 'linen')) {
      score += 8;
    }
    if (learnedPreferNeutral && /đen|navy|xám|trắng|kem/i.test(item.colorPrimary)) {
      score += 6;
    }
    if (dna.climatePrefs.heatSensitivity === 'high_sweat' && item.warmthLevel <= 2) {
      score += 8;
    } else if (dna.climatePrefs.heatSensitivity === 'cold_sensitive' && climateMode === 'cool_humid' && item.warmthLevel >= 2) {
      score += 8;
    }
    if (dna.climatePrefs.preferWaterproofOuter && item.category === 'outerwear' && item.waterSafe) {
      score += 10;
    }
    if (!item.lastWornDateVn) {
      score += 15;
    } else {
      const daysAgo = Math.max(
        0,
        Math.floor((Date.parse(todayVn) - Date.parse(item.lastWornDateVn)) / 86_400_000)
      );
      score += Math.min(20, daysAgo * 2);
    }
    score -= Math.min(12, item.wearCount);
    if (climateMode === 'heavy_rain' && item.waterSafe) score += 14;
    if (climateMode === 'extreme_heat' && (item.material === 'linen' || item.warmthLevel === 1)) {
      score += 14;
    }
    if (negativeItemIds.has(item.id)) score -= 24;
    return score;
  };

  const byCat = (cat: WardrobeCategory) =>
    filtered.filter((i) => i.category === cat).sort((a, b) => scoreItem(b) - scoreItem(a));

  const tops = byCat('top');
  const bottoms = byCat('bottom');
  const shoes = byCat('shoes');
  const outers = byCat('outerwear');
  const onepieces = byCat('onepiece');

  const candidates: OutfitCandidate[] = [];

  const needOuter =
    climateMode === 'cool_humid' ||
    dna.climatePrefs.heatSensitivity === 'cold_sensitive' ||
    (climateMode === 'heavy_rain' &&
      (dna.climatePrefs.commuteMode === 'motorbike' || dna.climatePrefs.preferWaterproofOuter)) ||
    (climateMode === 'extreme_heat' && dna.climatePrefs.commuteMode === 'motorbike' && weather.uvIndexMax >= 8);

  const maxSets = Math.min(3, Math.max(tops.length, onepieces.length));
  for (let idx = 0; idx < maxSets; idx++) {
    const chosen: WardrobeItem[] = [];
    if (idx < tops.length && bottoms.length > 0) {
      const top = tops[idx];
      const bottom = bottoms[idx % bottoms.length];
      chosen.push(top, bottom);
    } else if (onepieces.length > 0) {
      chosen.push(onepieces[idx % onepieces.length]);
    } else {
      continue;
    }

    if (shoes.length > 0) {
      chosen.push(shoes[idx % shoes.length]);
    }
    if (needOuter && outers.length > 0) {
      chosen.push(outers[idx % outers.length]);
    }

    const title =
      idx === 0
        ? targetFormality >= 3
          ? 'Set 1 · Gọn lịch sự & Đúng thời tiết'
          : 'Set 1 · Thoải mái thực chiến hôm nay'
        : idx === 1
          ? 'Set 2 · Phương án xoay vòng đổi gió'
          : 'Set 3 · Gọn nhẹ linh hoạt';

    const cityName = getCityConfig(dna.climatePrefs.city).name;
    const reasonParts: string[] = [];
    if (climateMode === 'heavy_rain') {
      reasonParts.push(`An toàn dưới mưa ${cityName}, nhanh khô`);
    } else if (climateMode === 'extreme_heat') {
      reasonParts.push('Thoáng khí tối đa cho nắng nóng');
    } else if (climateMode === 'cool_humid') {
      reasonParts.push('Giữ ấm vừa đủ sáng sớm/tối xe máy');
    } else {
      reasonParts.push('Cân bằng lịch trình trong nhà & ngoài phố');
    }

    if (targetFormality >= 3) {
      reasonParts.push('hợp lịch họp hôm nay');
    } else {
      reasonParts.push('ưu tiên món ít mặc gần đây');
    }

    const isWornToday = chosen.every((it) => wornTodayItemIds.has(it.id));

    candidates.push({
      id: `outfit-${todayVn}-${idx + 1}`,
      title,
      reason: reasonParts.join(' · '),
      climateBadge:
        climateMode === 'heavy_rain'
          ? 'Chống mưa ẩm'
          : climateMode === 'extreme_heat'
            ? 'Siêu thoáng mát'
            : climateMode === 'cool_humid'
              ? 'Layer chắn gió'
              : 'Khô ráo dễ chịu',
      items: chosen,
      source: 'deterministic_fallback',
      isWornToday
    });
  }

  return {
    outfitPicks: candidates.slice(0, 3),
    hardFilterRulesApplied: rulesApplied
  };
}

export interface StarterSeedItem {
  id: string;
  name: string;
  category: WardrobeCategory;
  colorPrimary: string;
  bgHex: string;
  accentHex: string;
  material: string;
  warmthLevel: number;
  waterSafe: boolean;
  hemClearance: 'high' | 'normal' | 'floor_drag';
  formality: number;
  climateModes: DaNangClimateMode[];
}

export const DANANG_STARTER_CLOSET: StarterSeedItem[] = [
  {
    id: 'seed-top-linen-cream',
    name: 'Áo Sơ Mi Linen Trắng Kem',
    category: 'top',
    colorPrimary: 'Trắng Kem',
    bgHex: '#f5f0e6',
    accentHex: '#a89f91',
    material: 'linen',
    warmthLevel: 1,
    waterSafe: false,
    hemClearance: 'normal',
    formality: 4,
    climateModes: ['dry_warm', 'extreme_heat']
  },
  {
    id: 'seed-top-polo-navy',
    name: 'Áo Polo Thoáng Khí Xanh Navy',
    category: 'top',
    colorPrimary: 'Xanh Navy',
    bgHex: '#1e293b',
    accentHex: '#64748b',
    material: 'synthetic',
    warmthLevel: 2,
    waterSafe: true,
    hemClearance: 'normal',
    formality: 4,
    climateModes: ['cool_humid', 'dry_warm', 'extreme_heat', 'heavy_rain']
  },
  {
    id: 'seed-top-tee-black',
    name: 'Áo Thun Cotton Khô Nhanh Đen',
    category: 'top',
    colorPrimary: 'Đen',
    bgHex: '#18181b',
    accentHex: '#52525b',
    material: 'cotton',
    warmthLevel: 2,
    waterSafe: true,
    hemClearance: 'normal',
    formality: 2,
    climateModes: ['cool_humid', 'dry_warm', 'extreme_heat', 'heavy_rain']
  },
  {
    id: 'seed-bottom-chino-grey',
    name: 'Quần Chino Gấu Gọn Xám Tro',
    category: 'bottom',
    colorPrimary: 'Xám Tro',
    bgHex: '#475569',
    accentHex: '#94a3b8',
    material: 'cotton',
    warmthLevel: 2,
    waterSafe: false,
    hemClearance: 'normal',
    formality: 4,
    climateModes: ['cool_humid', 'dry_warm', 'heavy_rain']
  },
  {
    id: 'seed-bottom-short-black',
    name: 'Quần Short Dù Nhanh Khô Đen',
    category: 'bottom',
    colorPrimary: 'Đen',
    bgHex: '#27272a',
    accentHex: '#71717a',
    material: 'waterproof',
    warmthLevel: 1,
    waterSafe: true,
    hemClearance: 'high',
    formality: 2,
    climateModes: ['extreme_heat', 'heavy_rain', 'dry_warm']
  },
  {
    id: 'seed-bottom-wide-beige',
    name: 'Quần Suông Ống Rộng Chạm Gót Be',
    category: 'bottom',
    colorPrimary: 'Be Sáng',
    bgHex: '#e7dfd3',
    accentHex: '#b8a992',
    material: 'cotton',
    warmthLevel: 2,
    waterSafe: false,
    hemClearance: 'floor_drag',
    formality: 3,
    climateModes: ['dry_warm', 'cool_humid']
  },
  {
    id: 'seed-outer-windbreaker-olive',
    name: 'Áo Khoác Gió Trượt Nước Xanh Rêu',
    category: 'outerwear',
    colorPrimary: 'Xanh Rêu',
    bgHex: '#365314',
    accentHex: '#84cc16',
    material: 'waterproof',
    warmthLevel: 2,
    waterSafe: true,
    hemClearance: 'normal',
    formality: 3,
    climateModes: ['cool_humid', 'heavy_rain', 'extreme_heat']
  },
  {
    id: 'seed-shoes-sneaker-white',
    name: 'Giày Sneaker Da Trơn Trắng',
    category: 'shoes',
    colorPrimary: 'Trắng',
    bgHex: '#f8fafc',
    accentHex: '#cbd5e1',
    material: 'leather',
    warmthLevel: 2,
    waterSafe: false,
    hemClearance: 'normal',
    formality: 3,
    climateModes: ['dry_warm', 'cool_humid', 'extreme_heat']
  },
  {
    id: 'seed-shoes-suede-brown',
    name: 'Giày Loafer Da Lộn Nâu (Kỵ Mưa)',
    category: 'shoes',
    colorPrimary: 'Nâu Đất',
    bgHex: '#78350f',
    accentHex: '#d97706',
    material: 'suede',
    warmthLevel: 2,
    waterSafe: false,
    hemClearance: 'normal',
    formality: 4,
    climateModes: ['dry_warm', 'cool_humid']
  },
  {
    id: 'seed-shoes-sandal-black',
    name: 'Sandal Quai Hậu Chống Nước Đen',
    category: 'shoes',
    colorPrimary: 'Đen',
    bgHex: '#0f172a',
    accentHex: '#38bdf8',
    material: 'waterproof',
    warmthLevel: 1,
    waterSafe: true,
    hemClearance: 'high',
    formality: 2,
    climateModes: ['heavy_rain', 'extreme_heat']
  }
];

export function renderStarterSvgGarment(item: StarterSeedItem): string {
  const iconShape =
    item.category === 'top'
      ? `<path d="M48 34 L72 24 L96 24 L120 34 L134 62 L114 72 L108 56 L108 134 L60 134 L60 56 L54 72 L34 62 Z" fill="${item.bgHex}" stroke="${item.accentHex}" stroke-width="4" stroke-linejoin="round"/>`
      : item.category === 'outerwear'
        ? `<path d="M46 32 L72 22 L96 22 L122 32 L138 68 L118 76 L110 54 L110 136 L86 136 L84 46 L82 136 L58 136 L58 54 L50 76 L30 68 Z" fill="${item.bgHex}" stroke="${item.accentHex}" stroke-width="4" stroke-linejoin="round"/>`
        : item.category === 'bottom'
          ? item.hemClearance === 'high'
            ? `<path d="M54 34 L114 34 L120 96 L90 96 L84 68 L78 96 L48 96 Z" fill="${item.bgHex}" stroke="${item.accentHex}" stroke-width="4" stroke-linejoin="round"/>`
            : `<path d="M56 28 L112 28 L120 138 L92 138 L84 68 L76 138 L48 138 Z" fill="${item.bgHex}" stroke="${item.accentHex}" stroke-width="4" stroke-linejoin="round"/>`
          : `<path d="M36 96 C54 94, 72 76, 86 68 L112 72 L130 98 L132 116 L34 116 Z" fill="${item.bgHex}" stroke="${item.accentHex}" stroke-width="4" stroke-linejoin="round"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 168 168">
    <rect width="168" height="168" rx="24" fill="#f5f5f4"/>
    ${iconShape}
  </svg>`;
}
