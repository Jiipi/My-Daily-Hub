export type SupportedCity = 'danang' | 'hcm';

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

export function normalizeCity(value: unknown): SupportedCity {
  return value === 'hcm' ? 'hcm' : 'danang';
}

export function getCityConfig(value?: unknown): CityConfig {
  return SUPPORTED_CITIES[normalizeCity(value)];
}
