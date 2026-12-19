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

export const STARTER_PHOTO_VERSION = 'photo-v4';

export function starterPhotoFileId(seedId: string): string {
  return `starter-${STARTER_PHOTO_VERSION}-${seedId}`;
}

export function starterPhotoUrl(seedId: string): string {
  return `/wardrobe-starter/${seedId}.webp`;
}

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
      const coreKw = kw
        .replace(/\b(ngày mưa|trời mưa|mùa nóng|trời nóng|khi mưa|khi nóng|quét đất)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (nameLower.includes(kw) || (coreKw.length >= 4 && nameLower.includes(coreKw))) {
        return false;
      }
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
    filtered
      .filter((i) => i.category === cat && !wornTodayItemIds.has(i.id))
      .sort((a, b) => scoreItem(b) - scoreItem(a));

  const tops = byCat('top');
  const bottoms = byCat('bottom');
  const shoes = byCat('shoes');
  const outers = byCat('outerwear');
  const onepieces = byCat('onepiece');

  const candidates: OutfitCandidate[] = [];

  // Ghim đúng bộ đồ người dùng đã mặc hôm nay ở vị trí đầu tiên để không bị mất sau khi khoá giặt
  if (wornTodayItemIds.size > 0) {
    const catRank: Record<WardrobeCategory, number> = {
      top: 0,
      onepiece: 1,
      bottom: 2,
      outerwear: 3,
      shoes: 4,
      accessory: 5
    };
    const wornItems = allItems
      .filter((it) => it.status === 'active' && wornTodayItemIds.has(it.id))
      .sort((a, b) => (catRank[a.category] ?? 9) - (catRank[b.category] ?? 9));
    if (wornItems.length > 0) {
      candidates.push({
        id: `outfit-${todayVn}-worn`,
        title: 'Bộ đồ đã mặc hôm nay',
        reason: 'Đã ghi nhận mặc trong ngày · Các món có thể giặt đã bật khoá giặt tự động',
        climateBadge:
          climateMode === 'heavy_rain'
            ? 'Chống mưa ẩm'
            : climateMode === 'extreme_heat'
              ? 'Siêu thoáng mát'
              : climateMode === 'cool_humid'
                ? 'Layer chắn gió'
                : 'Khô ráo dễ chịu',
        items: wornItems,
        source: 'deterministic_fallback',
        isWornToday: true
      });
    }
  }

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
