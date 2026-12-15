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
import {
  getCityConfig,
  resolveEffectiveLocation,
  type ResolvedWeatherLocation
} from '../../shared/city';
import { isItemCleanOnDate } from '../../shared/date-vn';

export const STARTER_SVG_VERSION = 'v3';

export interface ClimateClassification {
  mode: DaNangClimateMode;
  label: string;
  summary: string;
  maintenanceTip: string;
}

export function classifyDaNangClimate(
  weather: WeatherSnapshot,
  monthVn: number,
  cityOrLocation: SupportedCity | ResolvedWeatherLocation = 'danang'
): ClimateClassification {
  const isResolved = typeof cityOrLocation === 'object' && cityOrLocation !== null;
  const locName = isResolved ? cityOrLocation.name : getCityConfig(cityOrLocation).name;
  const isSouthern = isResolved ? cityOrLocation.isSouthern : cityOrLocation === 'hcm';
  const hasCoolSeason = isResolved
    ? cityOrLocation.hasCoolSeason
    : getCityConfig(cityOrLocation).hasCoolSeason;
  const isSouthRainySeason = isSouthern && monthVn >= 5 && monthVn <= 11;

  // Ưu tiên thời tiết thực tế trong ngày trước, sau đó tham chiếu đặc trưng mùa theo vĩ độ/vùng miền
  if (weather.maxRainProbPct >= 60 || weather.precipSumMm >= 4.0) {
    return {
      mode: 'heavy_rain',
      label: isSouthern ? 'Mưa Rào Chiều & Đường Ướt' : 'Mưa Lớn & Đường Ướt',
      summary: isSouthern
        ? `${locName} có khả năng mưa rào ${weather.maxRainProbPct}% (${weather.precipSumMm}mm), ẩm ${weather.humidityPct}%. Tránh giày da lộn & quần dài quét đất khi chạy xe chiều.`
        : `${locName} có khả năng mưa tới ${weather.maxRainProbPct}% (${weather.precipSumMm}mm), ẩm ${weather.humidityPct}%. Tránh giày da lộn & quần dài quét đất.`,
      maintenanceTip: isSouthern
        ? `Mùa mưa rào tại ${locName}: Chuẩn bị sẵn áo mưa trong cốp xe, kiểm tra gạt mưa/phanh và phơi thoáng đồ ẩm.`
        : `Mùa mưa ẩm tại ${locName}: Khơi thông thoát nước, giữ tủ đồ khô thoáng & tuyệt đối không cất quần áo còn hơi ẩm.`
    };
  }

  if (weather.apparentTempC >= 34 || weather.tempMaxC >= 33) {
    return {
      mode: 'extreme_heat',
      label: isSouthern ? 'Nắng Nóng & Oi Bức' : 'Nắng Gắt & Oi Ẩm',
      summary: `Nhiệt cảm nhận ${weather.apparentTempC}°C, UV ${weather.uvIndexMax}. Ưu tiên vải linen/cotton siêu thoáng và áo khoác chống UV khi chạy xe.`,
      maintenanceTip: `Đợt nắng gắt ${locName}: Kiểm tra vệ sinh lưới lọc điều hòa để tiết kiệm điện và làm mát sâu.`
    };
  }

  const isCoolWeather = hasCoolSeason
    ? weather.tempMinC <= 21 || weather.tempCurrentC <= 22 || monthVn === 12 || monthVn === 1
    : weather.tempMinC <= 20 && weather.tempCurrentC <= 22;

  if (isCoolWeather) {
    return {
      mode: 'cool_humid',
      label: 'Mát & Ẩm (Se Lạnh Sáng/Tối)',
      summary: `Biên độ ${weather.tempMinC}–${weather.tempMaxC}°C, ẩm ${weather.humidityPct}%. Nên phối lớp mỏng kèm áo khoác gió nhẹ khi ra đường sớm/tối.`,
      maintenanceTip:
        'Tiết trời mát ẩm: Kiểm tra hộp hút ẩm trong tủ quần áo và ngăn đựng đồ điện tử.'
    };
  }

  return {
    mode: 'dry_warm',
    label: isSouthern
      ? isSouthRainySeason
        ? 'Nắng Nhẹ · Coi Chừng Mưa Chiều'
        : 'Khô Nắng Dễ Chịu'
      : 'Tạnh Ráo Dễ Chịu',
    summary:
      isSouthern && isSouthRainySeason
        ? `${locName} ${weather.tempMinC}–${weather.tempMaxC}°C, xác suất mưa ${weather.maxRainProbPct}%. Nên thủ sẵn áo mưa gọn cho buổi chiều.`
        : `Trời tạnh ráo ${weather.tempMinC}–${weather.tempMaxC}°C, mưa thấp (${weather.maxRainProbPct}%). Thoải mái diện sneaker, sơ mi cotton/linen.`,
    maintenanceTip: isSouthern
      ? `Mùa khô tại ${locName}: Thời điểm tốt vệ sinh điều hòa và kiểm tra lốp/dầu xe trước đợt nắng đỉnh điểm.`
      : `Trời khô ráo tại ${locName}: Thời điểm lý tưởng bảo dưỡng xe và vệ sinh điều hòa trước mùa nóng.`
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

  // Bước 2: Luật lọc cứng thực chiến theo thời tiết
  let filtered = activeClean.filter((item) => {
    const nameLower = item.name.toLowerCase();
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

  const usedBottomIds = new Set<string>();
  const usedShoeIds = new Set<string>();

  const pickBestCompatible = (
    pool: WardrobeItem[],
    anchorFormality: number,
    usedSet: Set<string>,
    anchorColor: string
  ): WardrobeItem | null => {
    if (pool.length === 0) return null;
    const anchorLight = /trắng|kem|be/i.test(anchorColor);
    return [...pool].sort((a, b) => {
      const scoreCompat = (it: WardrobeItem) => {
        let s = scoreItem(it);
        // Phạt nặng khi ghép sai mức lịch sự (VD: sơ mi lịch sự + quần short thể thao)
        s -= Math.abs(it.formality - anchorFormality) * 14;
        // Ưu tiên đổi món khác nhau giữa Set 1 / Set 2 / Set 3
        if (!usedSet.has(it.id)) s += 10;
        // Tránh trùng màu quá nhạt trên-dưới nếu có lựa chọn tương phản tốt hơn
        if (anchorLight && /trắng|kem/i.test(it.colorPrimary)) s -= 4;
        return s;
      };
      return scoreCompat(b) - scoreCompat(a);
    })[0];
  };

  const maxSets = Math.min(3, Math.max(tops.length, onepieces.length));
  const locName = resolveEffectiveLocation(dna.climatePrefs).name;

  for (let idx = 0; idx < maxSets; idx++) {
    const chosen: WardrobeItem[] = [];
    let anchorFormality = targetFormality;
    let anchorColor = '';

    if (idx < tops.length && bottoms.length > 0) {
      const top = tops[idx];
      anchorFormality = top.formality;
      anchorColor = top.colorPrimary;
      const bottom = pickBestCompatible(bottoms, top.formality, usedBottomIds, top.colorPrimary);
      chosen.push(top);
      if (bottom) {
        chosen.push(bottom);
        usedBottomIds.add(bottom.id);
        anchorFormality = Math.round((top.formality + bottom.formality) / 2);
      }
    } else if (onepieces.length > 0) {
      const op = onepieces[idx % onepieces.length];
      anchorFormality = op.formality;
      anchorColor = op.colorPrimary;
      chosen.push(op);
    } else {
      continue;
    }

    if (shoes.length > 0) {
      const shoe = pickBestCompatible(shoes, anchorFormality, usedShoeIds, anchorColor);
      if (shoe) {
        chosen.push(shoe);
        usedShoeIds.add(shoe.id);
      }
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

    const reasonParts: string[] = [];
    if (climateMode === 'heavy_rain') {
      reasonParts.push(`An toàn dưới mưa ${locName}, nhanh khô`);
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

export type GarmentSilhouette =
  | 'button_shirt'
  | 'polo'
  | 'tshirt'
  | 'chino'
  | 'shorts'
  | 'wide_trouser'
  | 'windbreaker'
  | 'sneaker'
  | 'loafer'
  | 'sandal';

export interface StarterSeedItem {
  id: string;
  name: string;
  category: WardrobeCategory;
  silhouette: GarmentSilhouette;
  colorPrimary: string;
  bgHex: string;
  accentHex: string;
  shadeHex: string;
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
    silhouette: 'button_shirt',
    colorPrimary: 'Trắng Kem',
    bgHex: '#f6f1e7',
    accentHex: '#c8bfb0',
    shadeHex: '#e4dbc9',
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
    silhouette: 'polo',
    colorPrimary: 'Xanh Navy',
    bgHex: '#1e324a',
    accentHex: '#4f6d8f',
    shadeHex: '#132235',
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
    silhouette: 'tshirt',
    colorPrimary: 'Đen',
    bgHex: '#23252a',
    accentHex: '#525763',
    shadeHex: '#15171b',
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
    silhouette: 'chino',
    colorPrimary: 'Xám Tro',
    bgHex: '#5c6672',
    accentHex: '#8d98a5',
    shadeHex: '#434c57',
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
    silhouette: 'shorts',
    colorPrimary: 'Đen',
    bgHex: '#272a30',
    accentHex: '#636976',
    shadeHex: '#181a1f',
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
    silhouette: 'wide_trouser',
    colorPrimary: 'Be Sáng',
    bgHex: '#dfd4c2',
    accentHex: '#b3a38c',
    shadeHex: '#c8b9a1',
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
    silhouette: 'windbreaker',
    colorPrimary: 'Xanh Rêu',
    bgHex: '#475938',
    accentHex: '#7d9268',
    shadeHex: '#334227',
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
    silhouette: 'sneaker',
    colorPrimary: 'Trắng',
    bgHex: '#ffffff',
    accentHex: '#cbd5e1',
    shadeHex: '#e2e8f0',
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
    silhouette: 'loafer',
    colorPrimary: 'Nâu Đất',
    bgHex: '#844b24',
    accentHex: '#b67848',
    shadeHex: '#5c3216',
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
    silhouette: 'sandal',
    colorPrimary: 'Đen',
    bgHex: '#1f2937',
    accentHex: '#64748b',
    shadeHex: '#0f172a',
    material: 'waterproof',
    warmthLevel: 1,
    waterSafe: true,
    hemClearance: 'high',
    formality: 2,
    climateModes: ['heavy_rain', 'extreme_heat']
  }
];

/**
 * Minh hoạ phẳng (editorial flat-lay) riêng cho từng kiểu dáng quần áo/giày dép,
 * có chi tiết cổ áo, nẹp khuy, túi ngực, ly quần, dây rút, khóa kéo, dây giày/quai sandal
 * và đổ bóng studio mềm thay cho hình đa giác thô cũ.
 */
export function renderStarterSvgGarment(item: StarterSeedItem): string {
  const c = item.bgHex;
  const s = item.shadeHex;
  const a = item.accentHex;
  const gid = item.id.replace(/[^a-z0-9]/gi, '');

  let art = '';
  switch (item.silhouette) {
    case 'button_shirt':
      art = `
        <!-- Cổ áo trong -->
        <path d="M84 36 Q100 45 116 36 L112 46 Q100 53 88 46 Z" fill="${s}"/>
        <!-- Thân áo sơ mi tay dài gập nhẹ / tay ngắn gọn -->
        <path d="M80 37 L54 45 C46 48 41 54 37 64 L26 92 C25 95 27 98 30 99 L47 104 C50 105 53 103 54 100 L60 80 L60 162 C60 167 74 171 100 171 C126 171 140 167 140 162 L140 80 L146 100 C147 103 150 105 153 104 L170 99 C173 98 175 95 174 92 L163 64 C159 54 154 48 146 45 L120 37 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Lá cổ sơ mi -->
        <path d="M80 37 L98 54 L82 60 L74 44 Z" fill="${c}" stroke="${a}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M120 37 L102 54 L118 60 L126 44 Z" fill="${c}" stroke="${a}" stroke-width="1.6" stroke-linejoin="round"/>
        <!-- Nẹp khuy giữa -->
        <rect x="96.5" y="52" width="7" height="118" rx="1.5" fill="${s}" opacity="0.45"/>
        <line x1="100" y1="53" x2="100" y2="170" stroke="${a}" stroke-width="1.2" opacity="0.7"/>
        <circle cx="100" cy="66" r="2.2" fill="${a}"/>
        <circle cx="100" cy="88" r="2.2" fill="${a}"/>
        <circle cx="100" cy="110" r="2.2" fill="${a}"/>
        <circle cx="100" cy="132" r="2.2" fill="${a}"/>
        <circle cx="100" cy="154" r="2.2" fill="${a}"/>
        <!-- Túi ngực trái -->
        <path d="M111 76 H131 V94 C131 98 126 101 121 101 C116 101 111 98 111 94 Z" fill="${s}" opacity="0.35" stroke="${a}" stroke-width="1.3"/>
        <line x1="112" y1="81" x2="130" y2="81" stroke="${a}" stroke-width="1" opacity="0.7"/>
      `;
      break;

    case 'polo':
      art = `
        <!-- Mặt trong cổ polo -->
        <path d="M81 36 Q100 44 119 36 L115 49 Q100 56 85 49 Z" fill="${s}"/>
        <!-- Thân áo polo -->
        <path d="M78 39 L52 48 C44 51 39 58 34 69 L25 90 C24 93 26 96 29 97 L47 103 C50 104 53 102 54 99 L60 82 L60 164 C60 167 63 169 66 169 H134 C137 169 140 167 140 164 L140 82 L146 99 C147 102 150 104 153 103 L171 97 C174 96 176 93 175 90 L166 69 C161 58 156 51 148 48 L122 39 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Bo tay áo polo -->
        <path d="M27 89 L52 97 L50 103 L26 95 Z" fill="${s}" opacity="0.65"/>
        <path d="M173 89 L148 97 L150 103 L174 95 Z" fill="${s}" opacity="0.65"/>
        <!-- Cổ bẻ polo & trụ 2 khuy -->
        <path d="M78 39 L97 54 L81 59 L72 45 Z" fill="${c}" stroke="${a}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M122 39 L103 54 L119 59 L128 45 Z" fill="${c}" stroke="${a}" stroke-width="1.5" stroke-linejoin="round"/>
        <rect x="96" y="52" width="8" height="34" rx="2" fill="${s}" stroke="${a}" stroke-width="1.2"/>
        <circle cx="100" cy="63" r="2.1" fill="#e2e8f0"/>
        <circle cx="100" cy="76" r="2.1" fill="#e2e8f0"/>
        <line x1="62" y1="163" x2="138" y2="163" stroke="${a}" stroke-width="1.1" stroke-dasharray="3 2" opacity="0.55"/>
      `;
      break;

    case 'tshirt':
      art = `
        <!-- Cổ tròn bên trong -->
        <path d="M79 39 Q100 50 121 39 Q100 62 79 39 Z" fill="${s}"/>
        <!-- Thân áo thun phom gọn hiện đại -->
        <path d="M78 39 L50 48 C41 51 35 58 30 69 L21 91 C20 94 22 97 25 98 L45 105 C48 106 51 104 52 101 L59 83 L59 164 C59 167 62 170 66 170 H134 C138 170 141 167 141 164 L141 83 L148 101 C149 104 152 106 155 105 L175 98 C178 97 180 94 179 91 L170 69 C165 58 159 51 150 48 L122 39 Q100 58 78 39 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Đường bo cổ tròn ribbed -->
        <path d="M76 40 Q100 62 124 40" fill="none" stroke="${a}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M79 41 Q100 57 121 41" fill="none" stroke="${s}" stroke-width="1.5" stroke-linecap="round"/>
        <!-- Nếp đổ vai và đường may gấu -->
        <path d="M59 83 C62 104 64 128 63 166" fill="none" stroke="${s}" stroke-width="2.5" opacity="0.45"/>
        <path d="M141 83 C138 104 136 128 137 166" fill="none" stroke="${s}" stroke-width="2.5" opacity="0.45"/>
        <line x1="61" y1="163" x2="139" y2="163" stroke="${a}" stroke-width="1.2" opacity="0.55"/>
      `;
      break;

    case 'chino':
      art = `
        <!-- Quần Chino phom slim-tapered -->
        <path d="M64 32 H136 L142 166 C142 169 140 171 137 171 H112 C109 171 107 169 107 166 L101 84 L99 84 L93 166 C93 169 91 171 88 171 H63 C60 171 58 169 58 166 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Cạp quần + đỉa thắt lưng -->
        <rect x="64" y="32" width="72" height="12" rx="2" fill="${s}" opacity="0.65" stroke="${a}" stroke-width="1.4"/>
        <rect x="74" y="31" width="3.5" height="13" rx="1" fill="${a}"/>
        <rect x="122.5" y="31" width="3.5" height="13" rx="1" fill="${a}"/>
        <circle cx="100" cy="38" r="2.2" fill="#e2e8f0"/>
        <!-- Đường khoá kéo & túi chéo -->
        <path d="M100 44 V68 C100 72 97 74 94 74" fill="none" stroke="${a}" stroke-width="1.4"/>
        <path d="M64 49 L76 68" fill="none" stroke="${a}" stroke-width="1.4"/>
        <path d="M136 49 L124 68" fill="none" stroke="${a}" stroke-width="1.4"/>
        <!-- Gấu quần gập gọn -->
        <rect x="59" y="160" width="33" height="10" rx="1.5" fill="${s}" opacity="0.55" stroke="${a}" stroke-width="1.2"/>
        <rect x="108" y="160" width="33" height="10" rx="1.5" fill="${s}" opacity="0.55" stroke="${a}" stroke-width="1.2"/>
        <!-- Ly ép nhẹ giữa ống -->
        <line x1="78" y1="74" x2="75" y2="158" stroke="#ffffff" stroke-width="1.4" opacity="0.18"/>
        <line x1="122" y1="74" x2="125" y2="158" stroke="#ffffff" stroke-width="1.4" opacity="0.18"/>
      `;
      break;

    case 'shorts':
      art = `
        <!-- Quần short thể thao/dù nhanh khô -->
        <path d="M58 46 H142 L152 136 C152 139 150 142 147 142 H107 C104 142 102 140 101 137 L100 106 L99 137 C98 140 96 142 93 142 H53 C50 142 48 139 48 136 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Cạp chun + dây rút trắng -->
        <rect x="58" y="46" width="84" height="14" rx="3" fill="${s}" stroke="${a}" stroke-width="1.5"/>
        <line x1="60" y1="53" x2="140" y2="53" stroke="${a}" stroke-width="1" stroke-dasharray="4 3" opacity="0.6"/>
        <path d="M96 54 C92 66 89 74 91 84" fill="none" stroke="#e2e8f0" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M104 54 C108 66 111 74 109 84" fill="none" stroke="#e2e8f0" stroke-width="2.4" stroke-linecap="round"/>
        <!-- Đường xẻ gấu thể thao -->
        <path d="M51 124 L56 141" stroke="${a}" stroke-width="1.4" opacity="0.8"/>
        <path d="M149 124 L144 141" stroke="${a}" stroke-width="1.4" opacity="0.8"/>
        <path d="M62 66 L73 94" stroke="${a}" stroke-width="1.4" opacity="0.65"/>
        <path d="M138 66 L127 94" stroke="${a}" stroke-width="1.4" opacity="0.65"/>
      `;
      break;

    case 'wide_trouser':
      art = `
        <!-- Quần suông ống rộng có xếp ly -->
        <path d="M64 30 H136 L149 170 C149 172 147 174 144 174 H108 C105 174 103 172 103 169 L100 84 L97 169 C97 172 95 174 92 174 H56 C53 174 51 172 51 170 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <rect x="64" y="30" width="72" height="13" rx="2" fill="${s}" opacity="0.55" stroke="${a}" stroke-width="1.4"/>
        <circle cx="100" cy="36.5" r="2.1" fill="${a}"/>
        <!-- 2 đường xếp ly đặc trưng của quần suông -->
        <path d="M78 43 L74 86 L70 168" fill="none" stroke="${a}" stroke-width="1.5" opacity="0.65"/>
        <path d="M87 43 L85 74" fill="none" stroke="${a}" stroke-width="1.2" opacity="0.5"/>
        <path d="M122 43 L126 86 L130 168" fill="none" stroke="${a}" stroke-width="1.5" opacity="0.65"/>
        <path d="M113 43 L115 74" fill="none" stroke="${a}" stroke-width="1.2" opacity="0.5"/>
        <path d="M100 43 V69" fill="none" stroke="${a}" stroke-width="1.3"/>
      `;
      break;

    case 'windbreaker':
      art = `
        <!-- Mũ & cổ cao áo khoác gió -->
        <path d="M76 28 Q100 20 124 28 L128 42 Q100 48 72 42 Z" fill="${s}" stroke="${a}" stroke-width="1.8"/>
        <!-- Thân áo khoác tay dài bo chun -->
        <path d="M72 40 L44 50 C36 53 31 61 28 73 L19 144 C19 147 21 150 24 150 L40 151 C43 151 45 149 46 146 L55 92 L55 166 C55 169 58 172 62 172 H138 C142 172 145 169 145 166 L145 92 L154 146 C155 149 157 151 160 151 L176 150 C179 150 181 147 181 144 L172 73 C169 61 164 53 156 50 L128 40 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Đường cắt vai Raglan -->
        <path d="M72 40 L55 92" stroke="${s}" stroke-width="2" opacity="0.65"/>
        <path d="M128 40 L145 92" stroke="${s}" stroke-width="2" opacity="0.65"/>
        <!-- Khóa kéo chống nước chính giữa -->
        <line x1="100" y1="36" x2="100" y2="171" stroke="#1f2937" stroke-width="2.6"/>
        <line x1="100" y1="36" x2="100" y2="171" stroke="${a}" stroke-width="1" stroke-dasharray="2 2"/>
        <rect x="97.5" y="42" width="5" height="9" rx="1.5" fill="#d9f99d" stroke="#1f2937" stroke-width="1"/>
        <!-- Túi khóa kéo 2 bên -->
        <path d="M64 118 L79 144" stroke="#1f2937" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M136 118 L121 144" stroke="#1f2937" stroke-width="2.2" stroke-linecap="round"/>
        <!-- Bo gấu & bo tay -->
        <rect x="56" y="164" width="88" height="7" rx="2" fill="${s}" opacity="0.7"/>
      `;
      break;

    case 'sneaker':
      art = `
        <!-- Bóng tiếp đất nhẹ -->
        <ellipse cx="100" cy="144" rx="70" ry="7" fill="#0f172a" opacity="0.1"/>
        <!-- Thân giày Sneaker da trơn góc ngang chuẩn -->
        <path d="M36 118 L40 76 C41 72 45 70 49 72 C56 77 65 80 75 78 C84 76 91 69 96 63 C99 60 104 61 107 65 L126 90 C138 94 156 97 166 105 C171 109 172 115 170 120 L36 120 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Đệm gót màu tinh tế -->
        <path d="M39 81 C42 74 47 71 53 74 L50 96 L38 96 Z" fill="#e2e8f0" stroke="${a}" stroke-width="1.2"/>
        <!-- Chi tiết đường khâu hông giày -->
        <path d="M64 114 C78 103 98 96 123 94" fill="none" stroke="${a}" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M74 117 C88 108 105 103 128 102" fill="none" stroke="${a}" stroke-width="1.1" stroke-dasharray="3 2"/>
        <!-- Dây giày 4 hàng -->
        <line x1="97" y1="68" x2="108" y2="73" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="103" y1="75" x2="114" y2="80" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="109" y1="82" x2="120" y2="87" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="115" y1="89" x2="126" y2="93" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
        <!-- Đế cupsole cao su dày sạch -->
        <path d="M33 119 H172 C174 119 175 122 174 126 C172 133 166 138 156 138 H42 C35 138 32 133 32 126 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
        <line x1="36" y1="128" x2="169" y2="128" stroke="#cbd5e1" stroke-width="1.4"/>
      `;
      break;

    case 'loafer':
      art = `
        <!-- Bóng tiếp đất -->
        <ellipse cx="100" cy="144" rx="70" ry="6.5" fill="#0f172a" opacity="0.1"/>
        <!-- Thân giày Loafer da lộn cổ thấp thanh lịch -->
        <path d="M34 121 L38 86 C39 81 44 80 48 83 C58 91 72 93 84 86 L97 75 C101 72 106 74 109 79 L126 95 C140 97 159 101 168 109 C172 113 172 118 169 122 Z" fill="url(#g-${gid})" stroke="${a}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Đai Penny Strap ngang mu giày -->
        <path d="M93 78 L113 96 L101 120 L82 104 Z" fill="${s}" stroke="${a}" stroke-width="1.5" stroke-linejoin="round"/>
        <ellipse cx="98" cy="99" rx="5" ry="2.6" transform="rotate(-38 98 99)" fill="${c}" stroke="${a}" stroke-width="1.2"/>
        <!-- Đường khâu viền mũi Moc-toe -->
        <path d="M116 97 C134 100 150 105 161 114" fill="none" stroke="#e5c3a6" stroke-width="1.5" stroke-dasharray="3 2.5"/>
        <!-- Đế da mỏng + gót gỗ thấp -->
        <path d="M32 122 H171 C172 127 167 131 158 131 H86 L82 138 H37 C33 138 32 134 32 129 Z" fill="#3b2314" stroke="#23140b" stroke-width="1.8"/>
        <line x1="34" y1="125" x2="169" y2="125" stroke="${a}" stroke-width="1" opacity="0.7"/>
      `;
      break;

    case 'sandal':
      art = `
        <!-- Bóng tiếp đất -->
        <ellipse cx="100" cy="144" rx="70" ry="6.5" fill="#0f172a" opacity="0.1"/>
        <!-- Quai hậu ôm cổ chân & gót -->
        <path d="M40 116 L43 82 C44 76 50 74 56 76 L92 84 C98 86 100 92 97 98 L85 117" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M40 116 L43 82 C44 76 50 74 56 76 L92 84 C98 86 100 92 97 98 L85 117" fill="none" stroke="${a}" stroke-width="1.6" stroke-dasharray="4 3"/>
        <!-- Khóa dán cổ chân -->
        <rect x="64" y="75" width="16" height="12" rx="3" fill="${s}" stroke="${a}" stroke-width="1.5"/>
        <!-- Quai ngang mũi chân chống nước -->
        <path d="M120 117 C124 98 134 94 146 98 L153 117" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
        <path d="M120 117 C124 98 134 94 146 98 L153 117" fill="none" stroke="${a}" stroke-width="1.5" stroke-dasharray="3 3"/>
        <!-- Quai chéo nối thân -->
        <path d="M90 92 L132 104" stroke="${c}" stroke-width="9" stroke-linecap="round"/>
        <path d="M90 92 L132 104" stroke="${a}" stroke-width="1.3" stroke-dasharray="3 3"/>
        <!-- Đế EVA công thái học có gai bám chống trượt -->
        <path d="M30 116 C64 119 124 119 170 114 C174 114 176 120 173 126 C168 134 156 137 142 137 H44 C33 137 28 131 28 123 Z" fill="#1e293b" stroke="#475569" stroke-width="1.8"/>
        <path d="M34 127 H168" stroke="#38bdf8" stroke-width="2" opacity="0.7"/>
        <path d="M44 137 L50 140 L58 137 L66 140 L74 137 L84 140 L94 137 L106 140 L116 137 L128 140 L138 137 L150 140 L158 137" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
      `;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <defs>
    <radialGradient id="bg-${gid}" cx="50%" cy="42%" r="58%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="g-${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c}"/>
      <stop offset="100%" stop-color="${s}"/>
    </linearGradient>
    <filter id="sh-${gid}" x="-14%" y="-14%" width="128%" height="132%">
      <feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#0b1220" flood-opacity="0.22"/>
    </filter>
  </defs>
  <rect width="200" height="200" rx="22" fill="url(#bg-${gid})"/>
  <g filter="url(#sh-${gid})">${art}</g>
</svg>`;
}
