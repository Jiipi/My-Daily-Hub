import type { HubDatabase } from '../db/sqlite-adapter';
import type { HourlyRainWindow, WeatherOverridePreset, WeatherSnapshot } from '../../shared/types';
import { getVnDateParts } from '../../shared/date-vn';

// Tọa độ trung tâm Đà Nẵng (Cầu Rồng / Hải Châu) — Nguồn thời tiết: Open-Meteo.com (CC BY 4.0)
const DANANG_LAT = 16.0544;
const DANANG_LON = 108.2022;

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
      { hour: '08:00', tempC: 24, rainProb: 82, precipMm: 6.2 },
      { hour: '12:00', tempC: 27, rainProb: 55, precipMm: 1.8 },
      { hour: '17:00', tempC: 25, rainProb: 88, precipMm: 11.4 },
      { hour: '20:00', tempC: 24, rainProb: 70, precipMm: 4.5 }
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
      { hour: '08:00', tempC: 31, rainProb: 5, precipMm: 0 },
      { hour: '12:00', tempC: 37, rainProb: 10, precipMm: 0 },
      { hour: '17:00', tempC: 33, rainProb: 15, precipMm: 0 },
      { hour: '20:00', tempC: 29, rainProb: 10, precipMm: 0 }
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
      { hour: '08:00', tempC: 18, rainProb: 30, precipMm: 0.3 },
      { hour: '12:00', tempC: 23, rainProb: 20, precipMm: 0 },
      { hour: '17:00', tempC: 20, rainProb: 35, precipMm: 0.4 },
      { hour: '20:00', tempC: 18, rainProb: 25, precipMm: 0.2 }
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
      { hour: '08:00', tempC: 24, rainProb: 5, precipMm: 0 },
      { hour: '12:00', tempC: 29, rainProb: 10, precipMm: 0 },
      { hour: '17:00', tempC: 26, rainProb: 12, precipMm: 0 },
      { hour: '20:00', tempC: 24, rainProb: 8, precipMm: 0 }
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
  preset: WeatherOverridePreset = 'live'
): Promise<WeatherSnapshot> {
  const nowIso = new Date().toISOString();
  if (preset !== 'live') {
    return {
      ...PRESET_SNAPSHOTS[preset],
      fetchedAt: nowIso
    };
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${DANANG_LAT}&longitude=${DANANG_LON}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m` +
    `&hourly=temperature_2m,precipitation_probability,precipitation` +
    `&daily=temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum` +
    `&timezone=Asia%2FHo_Chi_Minh&forecast_days=1`;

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
    const targetHours = new Set(['08:00', '12:00', '17:00', '20:00']);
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
    // Dự phòng theo mùa thực tế Đà Nẵng khi máy đang ngoại tuyến hoàn toàn
    const { month } = getVnDateParts();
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
