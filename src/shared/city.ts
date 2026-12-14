export type SupportedCity = 'danang' | 'hcm';
export type WeatherLocationSource = 'preset' | 'gps' | 'search';

export interface CityConfig {
  id: SupportedCity;
  name: string;
  shortName: string;
  asciiName: string;
  latitude: number;
  longitude: number;
  hasCoolSeason: boolean;
  rainySeasonLabel: string;
  drySeasonLabel: string;
}

export interface WeatherLocationOption {
  id: string;
  name: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  presetCity?: SupportedCity;
}

export interface ResolvedWeatherLocation {
  city: SupportedCity;
  name: string;
  latitude: number;
  longitude: number;
  source: WeatherLocationSource;
  hasCoolSeason: boolean;
  isSouthern: boolean;
  locationKey: string;
}

export const SUPPORTED_CITIES: Record<SupportedCity, CityConfig> = {
  danang: {
    id: 'danang',
    name: 'Đà Nẵng',
    shortName: 'Đà Nẵng',
    asciiName: 'Da Nang',
    latitude: 16.0544,
    longitude: 108.2022,
    hasCoolSeason: true,
    rainySeasonLabel: 'mùa mưa bão Th9–Th11',
    drySeasonLabel: 'mùa khô vàng Th2–Th4'
  },
  hcm: {
    id: 'hcm',
    name: 'TP.HCM',
    shortName: 'TP.HCM',
    asciiName: 'Ho Chi Minh City',
    latitude: 10.7769,
    longitude: 106.7009,
    hasCoolSeason: false,
    rainySeasonLabel: 'mùa mưa rào chiều Th5–Th11',
    drySeasonLabel: 'mùa khô nắng Th12–Th4'
  }
};

export const SUPPORTED_CITY_LIST: CityConfig[] = [
  SUPPORTED_CITIES.danang,
  SUPPORTED_CITIES.hcm
];

export const VIETNAM_AREA_PRESETS: readonly WeatherLocationOption[] = [
  { id: 'vn-danang', name: 'Đà Nẵng', admin1: 'Miền Trung', latitude: 16.0544, longitude: 108.2022, presetCity: 'danang' },
  { id: 'vn-hcm', name: 'TP.HCM', admin1: 'Miền Nam', latitude: 10.7769, longitude: 106.7009, presetCity: 'hcm' },
  { id: 'vn-hanoi', name: 'Hà Nội', admin1: 'Miền Bắc', latitude: 21.0285, longitude: 105.8542 },
  { id: 'vn-hue', name: 'Huế', admin1: 'Thừa Thiên Huế', latitude: 16.4637, longitude: 107.5909 },
  { id: 'vn-nhatrang', name: 'Nha Trang', admin1: 'Khánh Hòa', latitude: 12.2388, longitude: 109.1967 },
  { id: 'vn-dalat', name: 'Đà Lạt', admin1: 'Lâm Đồng', latitude: 11.9404, longitude: 108.4583 },
  { id: 'vn-cantho', name: 'Cần Thơ', admin1: 'Miền Tây', latitude: 10.0452, longitude: 105.7469 },
  { id: 'vn-haiphong', name: 'Hải Phòng', admin1: 'Miền Bắc', latitude: 20.8449, longitude: 106.6881 },
  { id: 'vn-vungtau', name: 'Vũng Tàu', admin1: 'Bà Rịa - Vũng Tàu', latitude: 10.346, longitude: 107.0843 },
  { id: 'vn-quynhon', name: 'Quy Nhơn', admin1: 'Bình Định', latitude: 13.783, longitude: 109.2197 },
  { id: 'vn-bmt', name: 'Buôn Ma Thuột', admin1: 'Đắk Lắk', latitude: 12.6667, longitude: 108.05 },
  { id: 'vn-vinh', name: 'Vinh', admin1: 'Nghệ An', latitude: 18.6796, longitude: 105.6813 }
] as const;

export function normalizeCity(value: unknown): SupportedCity {
  return value === 'hcm' ? 'hcm' : 'danang';
}

export function getCityConfig(value?: unknown): CityConfig {
  return SUPPORTED_CITIES[normalizeCity(value)];
}

export function findNearestVietnamPreset(lat: number, lon: number): WeatherLocationOption {
  let best = VIETNAM_AREA_PRESETS[0];
  let bestDist = Infinity;
  for (const p of VIETNAM_AREA_PRESETS) {
    const d = (p.latitude - lat) ** 2 + (p.longitude - lon) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/**
 * Xác định tọa độ & tên khu vực thời tiết thực tế:
 * - Nếu người dùng đã định vị GPS hoặc chọn khu vực cụ thể (có latitude + longitude + locationName) -> dùng đúng tọa độ đó.
 * - Nếu chưa -> dùng mặc định Đà Nẵng / TP.HCM theo `city`.
 */
export function resolveEffectiveLocation(climatePrefs?: {
  city?: SupportedCity;
  locationName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationSource?: WeatherLocationSource;
}): ResolvedWeatherLocation {
  const baseCity = normalizeCity(climatePrefs?.city);
  const baseCfg = SUPPORTED_CITIES[baseCity];

  const lat = climatePrefs?.latitude;
  const lon = climatePrefs?.longitude;
  const customName = climatePrefs?.locationName?.trim();

  if (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lon === 'number' &&
    Number.isFinite(lon) &&
    lon >= -180 &&
    lon <= 180 &&
    customName
  ) {
    const roundedLat = Number(lat.toFixed(4));
    const roundedLon = Number(lon.toFixed(4));
    const isHighlandCool = /đà lạt|da lat|sa pa|sapa|mộc châu|tam đảo/i.test(customName);
    const isSouthern = roundedLat < 13.5 && !isHighlandCool;
    const hasCoolSeason = roundedLat >= 15.0 || isHighlandCool;
    return {
      city: isSouthern ? 'hcm' : 'danang',
      name: customName,
      latitude: roundedLat,
      longitude: roundedLon,
      source: climatePrefs?.locationSource ?? 'search',
      hasCoolSeason,
      isSouthern,
      locationKey: `${roundedLat},${roundedLon}:${customName}`
    };
  }

  return {
    city: baseCfg.id,
    name: baseCfg.name,
    latitude: baseCfg.latitude,
    longitude: baseCfg.longitude,
    source: 'preset',
    hasCoolSeason: baseCfg.hasCoolSeason,
    isSouthern: baseCfg.id === 'hcm',
    locationKey: `preset:${baseCfg.id}`
  };
}
