/**
 * Live Weather service adapted from Harsh-1600/jarvis (`features/weather.py`).
 * Uses free Open-Meteo Forecast & Geocoding APIs (zero API key, strict timeouts).
 * Privacy-first: only queries location when the user explicitly requests weather.
 */
const WMO_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  80: 'Rain showers',
  81: 'Moderate showers',
  82: 'Heavy showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm',
};

export interface WeatherSnapshot {
  city: string;
  tempC: number;
  condition: string;
  humidity: number;
  windKmh: number;
  fetchedAt: number;
  summary: string;
}

const WEATHER_TTL_MS = 30 * 60_000;
const cache = new Map<string, WeatherSnapshot>();

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4_500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Zara-Assist/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveCity(cityQuery: string): Promise<{ city: string; lat: number; lon: number } | null> {
  const clean = cityQuery.trim().slice(0, 80);
  if (!clean) return null;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=en&format=json`;
  const data = await fetchJsonWithTimeout<{
    results?: Array<{ name?: string; country?: string; latitude?: number; longitude?: number }>;
  }>(url);
  const hit = data.results?.[0];
  if (!hit || typeof hit.latitude !== 'number' || typeof hit.longitude !== 'number') return null;
  const label = [hit.name, hit.country].filter(Boolean).join(', ') || clean;
  return { city: label, lat: hit.latitude, lon: hit.longitude };
}

export async function fetchWeather(params: {
  city?: string;
  lat?: number;
  lon?: number;
}): Promise<WeatherSnapshot | null> {
  const hasCoords =
    typeof params.lat === 'number' &&
    typeof params.lon === 'number' &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lon) &&
    params.lat >= -90 &&
    params.lat <= 90 &&
    params.lon >= -180 &&
    params.lon <= 180;

  let city = params.city?.trim() || 'Your location';
  let lat = params.lat ?? 0;
  let lon = params.lon ?? 0;

  if (!hasCoords) {
    if (!params.city?.trim()) return null;
    const resolved = await resolveCity(params.city);
    if (!resolved) return null;
    city = resolved.city;
    lat = resolved.lat;
    lon = resolved.lon;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < WEATHER_TTL_MS) {
    return cached;
  }

  const url =
    'https://api.open-meteo.com/v1/forecast?' +
    new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m',
    }).toString();

  const data = await fetchJsonWithTimeout<{
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
  }>(url);

  const cur = data.current;
  if (!cur) return null;

  const tempC = Math.round((cur.temperature_2m ?? 0) * 10) / 10;
  const condition = WMO_CODES[Math.round(cur.weather_code ?? 0)] ?? 'Clear';
  const humidity = Math.round(cur.relative_humidity_2m ?? 0);
  const windKmh = Math.round(cur.wind_speed_10m ?? 0);

  const snapshot: WeatherSnapshot = {
    city,
    tempC,
    condition,
    humidity,
    windKmh,
    fetchedAt: Date.now(),
    summary: `Currently in ${city}, it is ${Math.round(tempC)}°C with ${condition.toLowerCase()}, humidity ${humidity}%, and wind at ${windKmh} km/h.`,
  };

  cache.set(cacheKey, snapshot);
  if (cache.size > 100) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return snapshot;
}
