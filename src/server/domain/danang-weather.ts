import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  HourlyRainWindow,
  SupportedCity,
  WeatherLocationOption,
  WeatherOverridePreset,
  WeatherSnapshot
} from '../../shared/types';
import {
  findNearestVietnamPreset,
  getCityConfig,
  normalizeCity,
  type ResolvedWeatherLocation,
  VIETNAM_AREA_PRESETS
} from '../../shared/city';
import { getVnDateParts } from '../../shared/date-vn';

export function getCityWeatherCoords(city?: SupportedCity): {
  city: SupportedCity;
  name: string;
  latitude: number;
  longitude: number;
} {
  const cfg = getCityConfig(city);
  return {
    city: cfg.id,
    name: cfg.name,
    latitude: cfg.latitude,
    longitude: cfg.longitude
  };
}

export function buildOpenMeteoUrlForCoords(latitude: number, longitude: number): string {
  const lat = Number(latitude.toFixed(4));
  const lon = Number(longitude.toFixed(4));
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m` +
    `&hourly=temperature_2m,precipitation_probability,precipitation` +
    `&daily=temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum` +
    `&timezone=Asia%2FHo_Chi_Minh&forecast_days=1`
  );
}

export function buildOpenMeteoUrlForCity(city?: SupportedCity): string {
  const { latitude, longitude } = getCityWeatherCoords(city);
  return buildOpenMeteoUrlForCoords(latitude, longitude);
}

const HCM_AFTERNOON_RAIN_SNAPSHOT: Omit<WeatherSnapshot, 'fetchedAt'> = {
  tempCurrentC: 30,
  tempMinC: 25,
  tempMaxC: 32,
  apparentTempC: 34,
  humidityPct: 84,
  maxRainProbPct: 78,
  precipSumMm: 18.0,
  uvIndexMax: 7.5,
  peakRainHours: ['15:00', '16:00', '17:00', '18:00'],
  hourlySample: [
    { hour: '07:00', tempC: 27, rainProb: 15, precipMm: 0 },
    { hour: '10:00', tempC: 30, rainProb: 22, precipMm: 0 },
    { hour: '13:00', tempC: 32, rainProb: 40, precipMm: 0.5 },
    { hour: '16:00', tempC: 28, rainProb: 78, precipMm: 9.2 },
    { hour: '19:00', tempC: 26, rainProb: 55, precipMm: 2.1 },
    { hour: '22:00', tempC: 25, rainProb: 30, precipMm: 0.4 }
  ],
  source: 'fallback_seasonal'
};

const PRESET_SNAPSHOTS: Record<Exclude<WeatherOverridePreset, 'live'>, Omit<WeatherSnapshot, 'fetchedAt'>> = {
  heavy_rain_oct: {
    tempCurrentC: 25,
    tempMinC: 23,
    tempMaxC: 27,
    apparentTempC: 28,
    humidityPct: 91,
    maxRainProbPct: 88,
    precipSumMm: 38.5,
    uvIndexMax: 3.5,
    peakRainHours: ['08:00', '16:00', '17:00', '18:00'],
    hourlySample: [
      { hour: '07:00', tempC: 24, rainProb: 82, precipMm: 6.2 },
      { hour: '10:00', tempC: 25, rainProb: 68, precipMm: 3.1 },
      { hour: '13:00', tempC: 27, rainProb: 55, precipMm: 1.8 },
      { hour: '16:00', tempC: 25, rainProb: 88, precipMm: 11.4 },
      { hour: '19:00', tempC: 24, rainProb: 74, precipMm: 4.8 },
      { hour: '22:00', tempC: 23, rainProb: 60, precipMm: 2.2 }
    ],
    source: 'simulated_preset'
  },
  extreme_heat_jun: {
    tempCurrentC: 35,
    tempMinC: 27,
    tempMaxC: 37,
    apparentTempC: 40,
    humidityPct: 76,
    maxRainProbPct: 15,
    precipSumMm: 0,
    uvIndexMax: 10.5,
    peakRainHours: [],
    hourlySample: [
      { hour: '07:00', tempC: 29, rainProb: 5, precipMm: 0 },
      { hour: '10:00', tempC: 34, rainProb: 8, precipMm: 0 },
      { hour: '13:00', tempC: 37, rainProb: 10, precipMm: 0 },
      { hour: '16:00', tempC: 35, rainProb: 15, precipMm: 0 },
      { hour: '19:00', tempC: 31, rainProb: 12, precipMm: 0 },
      { hour: '22:00', tempC: 28, rainProb: 8, precipMm: 0 }
    ],
    source: 'simulated_preset'
  },
  cool_humid_dec: {
    tempCurrentC: 19,
    tempMinC: 17,
    tempMaxC: 23,
    apparentTempC: 18,
    humidityPct: 83,
    maxRainProbPct: 35,
    precipSumMm: 1.2,
    uvIndexMax: 4.8,
    peakRainHours: [],
    hourlySample: [
      { hour: '07:00', tempC: 18, rainProb: 32, precipMm: 0.3 },
      { hour: '10:00', tempC: 21, rainProb: 25, precipMm: 0.1 },
      { hour: '13:00', tempC: 23, rainProb: 20, precipMm: 0 },
      { hour: '16:00', tempC: 20, rainProb: 35, precipMm: 0.4 },
      { hour: '19:00', tempC: 19, rainProb: 28, precipMm: 0.2 },
      { hour: '22:00', tempC: 17, rainProb: 22, precipMm: 0.1 }
    ],
    source: 'simulated_preset'
  },
  dry_warm_mar: {
    tempCurrentC: 27,
    tempMinC: 22,
    tempMaxC: 29,
    apparentTempC: 29,
    humidityPct: 74,
    maxRainProbPct: 12,
    precipSumMm: 0,
    uvIndexMax: 8.2,
    peakRainHours: [],
    hourlySample: [
      { hour: '07:00', tempC: 23, rainProb: 5, precipMm: 0 },
      { hour: '10:00', tempC: 27, rainProb: 8, precipMm: 0 },
      { hour: '13:00', tempC: 29, rainProb: 10, precipMm: 0 },
      { hour: '16:00', tempC: 27, rainProb: 12, precipMm: 0 },
      { hour: '19:00', tempC: 25, rainProb: 8, precipMm: 0 },
      { hour: '22:00', tempC: 23, rainProb: 6, precipMm: 0 }
    ],
    source: 'simulated_preset'
  }
};

export async function getWeatherOverridePreset(db: HubDatabase): Promise<WeatherOverridePreset> {
  const row = await db
    .prepare(`SELECT value_json FROM app_settings_kv WHERE key = 'weather_override_preset'`)
    .first<{ value_json: string }>();
  if (!row) return 'live';
  try {
    const parsed = JSON.parse(row.value_json) as WeatherOverridePreset;
    return parsed in PRESET_SNAPSHOTS || parsed === 'live' ? parsed : 'live';
  } catch {
    return 'live';
  }
}

export async function setWeatherOverridePreset(
  db: HubDatabase,
  preset: WeatherOverridePreset
): Promise<void> {
  await db
    .prepare(
      `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
       VALUES ('weather_override_preset', ?, ?)`
    )
    .bind(JSON.stringify(preset), new Date().toISOString())
    .run();
}

export async function fetchDaNangWeather(
  preset: WeatherOverridePreset = 'live',
  cityOrLocation: SupportedCity | ResolvedWeatherLocation = 'danang'
): Promise<WeatherSnapshot> {
  const isResolved = typeof cityOrLocation === 'object' && cityOrLocation !== null;
  const normalizedCity = isResolved ? cityOrLocation.city : normalizeCity(cityOrLocation);
  const coords = isResolved
    ? { latitude: cityOrLocation.latitude, longitude: cityOrLocation.longitude }
    : getCityWeatherCoords(normalizedCity);
  const isSouthern = isResolved ? cityOrLocation.isSouthern : normalizedCity === 'hcm';

  const nowIso = new Date().toISOString();
  if (preset !== 'live') {
    return {
      ...PRESET_SNAPSHOTS[preset],
      fetchedAt: nowIso
    };
  }

  const url = buildOpenMeteoUrlForCoords(coords.latitude, coords.longitude);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) throw new Error(`OpenMeteo HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation_probability?: number[];
        precipitation?: number[];
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        uv_index_max?: number[];
        precipitation_sum?: number[];
      };
    };

    const times = data.hourly?.time ?? [];
    const probs = data.hourly?.precipitation_probability ?? [];
    const temps = data.hourly?.temperature_2m ?? [];
    const precips = data.hourly?.precipitation ?? [];

    const peakRainHours: string[] = [];
    const daytimeProbs: number[] = [];
    const targetHours = new Set(['07:00', '10:00', '13:00', '16:00', '19:00', '22:00']);
    const hourlySample: HourlyRainWindow[] = [];

    for (let i = 0; i < times.length; i++) {
      const hhmm = times[i]?.slice(11, 16) ?? '';
      const hourNum = Number(hhmm.slice(0, 2));
      const prob = Math.round(probs[i] ?? 0);
      const mm = Number((precips[i] ?? 0).toFixed(1));
      const t = Math.round(temps[i] ?? 26);

      if (hourNum >= 6 && hourNum <= 22) {
        daytimeProbs.push(prob);
        if (prob >= 60 || mm >= 1.5) {
          peakRainHours.push(hhmm);
        }
      }
      if (targetHours.has(hhmm)) {
        hourlySample.push({ hour: hhmm, tempC: t, rainProb: prob, precipMm: mm });
      }
    }

    const maxRainProbPct =
      daytimeProbs.length > 0
        ? Math.round(Math.max(...daytimeProbs))
        : probs.length > 0
          ? Math.round(Math.max(...probs))
          : 20;

    return {
      tempCurrentC: Math.round(data.current?.temperature_2m ?? 26),
      tempMinC: Math.round(data.daily?.temperature_2m_min?.[0] ?? 22),
      tempMaxC: Math.round(data.daily?.temperature_2m_max?.[0] ?? 29),
      apparentTempC: Math.round(data.current?.apparent_temperature ?? 28),
      humidityPct: Math.round(data.current?.relative_humidity_2m ?? 80),
      maxRainProbPct,
      precipSumMm: Number((data.daily?.precipitation_sum?.[0] ?? 0).toFixed(1)),
      uvIndexMax: Number((data.daily?.uv_index_max?.[0] ?? 6).toFixed(1)),
      peakRainHours: peakRainHours.slice(0, 6),
      hourlySample,
      source: 'open_meteo_live',
      fetchedAt: nowIso
    };
  } catch {
    const { month } = getVnDateParts();
    if (isSouthern) {
      if (month >= 5 && month <= 11) {
        return { ...HCM_AFTERNOON_RAIN_SNAPSHOT, source: 'fallback_seasonal', fetchedAt: nowIso };
      }
      return { ...PRESET_SNAPSHOTS.dry_warm_mar, source: 'fallback_seasonal', fetchedAt: nowIso };
    }
    if (month >= 9 && month <= 11) {
      return { ...PRESET_SNAPSHOTS.heavy_rain_oct, source: 'fallback_seasonal', fetchedAt: nowIso };
    }
    if (month >= 5 && month <= 8) {
      return { ...PRESET_SNAPSHOTS.extreme_heat_jun, source: 'fallback_seasonal', fetchedAt: nowIso };
    }
    if (month === 12 || month === 1) {
      return { ...PRESET_SNAPSHOTS.cool_humid_dec, source: 'fallback_seasonal', fetchedAt: nowIso };
    }
    return { ...PRESET_SNAPSHOTS.dry_warm_mar, source: 'fallback_seasonal', fetchedAt: nowIso };
  }
}

function normalizeAsciiSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Tìm kiếm khu vực (tỉnh/thành phố/quận/huyện tại Việt Nam) qua Open-Meteo Geocoding + danh sách nhanh */
export async function searchVietnamLocations(query: string): Promise<WeatherLocationOption[]> {
  const clean = query.trim();
  if (clean.length < 2) return [...VIETNAM_AREA_PRESETS];

  const qNorm = normalizeAsciiSearch(clean);
  const presetMatches = VIETNAM_AREA_PRESETS.filter(
    (p) =>
      normalizeAsciiSearch(p.name).includes(qNorm) ||
      normalizeAsciiSearch(p.admin1 ?? '').includes(qNorm)
  );

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=8&language=vi&format=json&countryCode=VN`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return presetMatches;

    const json = (await res.json()) as {
      results?: Array<{
        id?: number;
        name?: string;
        admin1?: string;
        admin2?: string;
        latitude?: number;
        longitude?: number;
      }>;
    };

    const apiItems: WeatherLocationOption[] = (json.results ?? [])
      .filter(
        (r) =>
          Boolean(r.name) &&
          typeof r.latitude === 'number' &&
          typeof r.longitude === 'number'
      )
      .map((r) => {
        const sub = r.admin1 && r.admin1 !== r.name ? r.admin1 : r.admin2;
        const displayName = sub ? `${r.name}, ${sub}` : String(r.name);
        return {
          id: `om-${r.id ?? `${r.latitude}-${r.longitude}`}`,
          name: displayName.slice(0, 76),
          admin1: sub,
          latitude: Number(r.latitude!.toFixed(4)),
          longitude: Number(r.longitude!.toFixed(4))
        };
      });

    // Gộp danh sách nhanh lên trước nếu trùng tên, bỏ trùng tọa độ gần nhau
    const merged: WeatherLocationOption[] = [...presetMatches];
    for (const item of apiItems) {
      const dup = merged.some(
        (m) =>
          normalizeAsciiSearch(m.name) === normalizeAsciiSearch(item.name) ||
          (Math.abs(m.latitude - item.latitude) < 0.04 &&
            Math.abs(m.longitude - item.longitude) < 0.04)
      );
      if (!dup) merged.push(item);
    }
    return merged.slice(0, 8);
  } catch {
    return presetMatches;
  }
}

/** Chuyển tọa độ GPS (lat, lon) sang tên khu vực tiếng Việt chuẩn xác */
export async function reverseGeocodeVietnamLocation(
  latitude: number,
  longitude: number
): Promise<WeatherLocationOption> {
  const lat = Number(latitude.toFixed(4));
  const lon = Number(longitude.toFixed(4));

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=vi`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
      };
      const city = data.city?.trim() || data.principalSubdivision?.trim() || '';
      const locality = data.locality?.trim() || '';

      let label = '';
      if (locality && city && normalizeAsciiSearch(locality) !== normalizeAsciiSearch(city)) {
        label = `${locality}, ${city}`;
      } else {
        label = city || locality;
      }

      if (label) {
        return {
          id: `gps-${lat}-${lon}`,
          name: label.slice(0, 76),
          admin1: data.principalSubdivision?.trim() || undefined,
          latitude: lat,
          longitude: lon
        };
      }
    }
  } catch {
    // fallback về thành phố gần nhất bên dưới
  }

  const nearest = findNearestVietnamPreset(lat, lon);
  return {
    id: `gps-${lat}-${lon}`,
    name: nearest.name,
    admin1: nearest.admin1,
    latitude: lat,
    longitude: lon,
    presetCity: nearest.presetCity
  };
}
