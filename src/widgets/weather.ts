// weather.ts — Open-Meteo weather for Higashimatsushima.
// FAIL-SILENT: any error renders nothing and never breaks the page.
// Adds a 30-minute localStorage TTL cache on top of the v1 behaviour
// (v1 refetched on every new tab).

import type { Widget } from './registry';

const ENDPOINT =
  'https://api.open-meteo.com/v1/forecast?latitude=38.426&longitude=141.207'
  + '&current=temperature_2m,weather_code'
  + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&timezone=Asia%2FTokyo&forecast_days=1';

const CACHE_KEY = 'newtab-v2:weather-cache';
const CACHE_TTL_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 8000;

const WMO_LABELS: Record<number, string> = {
  0: '快晴', 1: 'ほぼ晴れ', 2: '晴れ時々曇り', 3: '曇り',
  45: '霧', 48: '霧',
  51: '霧雨', 53: '霧雨', 55: '霧雨', 56: '霧雨', 57: '霧雨',
  61: '雨', 63: '雨', 65: '強い雨', 66: '雨', 67: '雨',
  71: '雪', 73: '雪', 75: '大雪', 77: '霧雪',
  80: 'にわか雨', 81: 'にわか雨', 82: '激しいにわか雨',
  85: 'にわか雪', 86: 'にわか雪',
  95: '雷雨', 96: '雷雨', 99: '雷雨',
};

interface WeatherData {
  currentTemp: number;
  code: number;
  max: number;
  min: number;
  precipProb: number | null;
}

function parse(json: unknown): WeatherData {
  const j = json as {
    current?: { temperature_2m?: number; weather_code?: number };
    daily?: {
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: (number | null)[];
    };
  };
  if (typeof j.current?.temperature_2m !== 'number' || typeof j.current?.weather_code !== 'number'
    || typeof j.daily?.temperature_2m_max?.[0] !== 'number'
    || typeof j.daily?.temperature_2m_min?.[0] !== 'number') {
    throw new Error('unexpected Open-Meteo shape');
  }
  return {
    currentTemp: j.current.temperature_2m,
    code: j.current.weather_code,
    max: j.daily.temperature_2m_max[0],
    min: j.daily.temperature_2m_min[0],
    precipProb: j.daily.precipitation_probability_max?.[0] ?? null,
  };
}

function readCache(): WeatherData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as { ts: number; data: WeatherData };
    if (Date.now() - c.ts > CACHE_TTL_MS) return null;
    return c.data;
  } catch { return null; }
}

function writeCache(data: WeatherData): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch { /* ignore */ }
}

function render(el: HTMLElement, d: WeatherData): void {
  const panel = document.createElement('section');
  panel.className = 'panel weather';
  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.textContent = `東松島の天気 — ${WMO_LABELS[d.code] ?? '不明'}`;
  const body = document.createElement('p');
  body.className = 'weather-body';
  const precip = d.precipProb === null ? '—' : `${Math.round(d.precipProb)}`;
  body.textContent = `現在の気温 ${Math.round(d.currentTemp)}℃　最高 ${Math.round(d.max)}℃ / 最低 ${Math.round(d.min)}℃　降水確率 ${precip}%`;
  const credit = document.createElement('p');
  credit.className = 'weather-credit';
  credit.textContent = '出典: Open-Meteo';
  panel.append(title, body, credit);
  el.replaceChildren(panel);
}

export const weatherWidget: Widget = {
  id: 'weather',
  title: '天気',
  async mount(el) {
    const cached = readCache();
    if (cached) {
      render(el, cached);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(ENDPOINT, { signal: ctrl.signal });
      if (!res.ok) return; // fail-silent
      const data = parse(await res.json());
      writeCache(data);
      render(el, data);
    } catch {
      // fail-silent: render nothing, never break the page
    } finally {
      window.clearTimeout(timer);
    }
  },
};

export default weatherWidget;
