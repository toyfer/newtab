// settings.ts — localStorage-backed synchronous settings.
// Theme uses the suite-shared key `suite-theme` (NOT namespaced, by design:
// the choice propagates to the other suite tools on the same origin).
// newtab-specific keys are namespaced with the `newtab-v2` prefix.

export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'suite-theme';

const SETTINGS_KEY = 'newtab-v2:settings';
const LAYOUT_KEY = 'newtab-v2:layout';
const LAST_EXPORT_KEY = 'newtab-v2:last-export';

export interface DisplaySettings {
  density: 'dense' | 'normal';
  fontSize: number;
}

const DEFAULT_SETTINGS: DisplaySettings = { density: 'dense', fontSize: 14 };

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark' || t === 'system') return t;
  } catch { /* ignore */ }
  return 'system';
}

export function setTheme(theme: Theme): void {
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  document.documentElement.setAttribute('data-theme', theme);
}

// Named theme presets + webfonts (job newtab-themes, 2026-12-13).
// STORAGE DECISION: `suite-theme` is SHARED with the other suite tools
// on this origin, whose parsers only know light / dark / system. A
// preset name written there could silently break their theme handling,
// so preset ids and font ids live ONLY in newtab-specific keys below
// (the `newtab-v2:` prefix also puts them inside fullReset's scope).
// When a preset is selected, `suite-theme` receives the preset's base
// mode ('dark' — every built-in preset is a dark scheme), so the other
// tools still follow into dark; the preset id itself never leaves
// newtab. Precedence: a valid preset id wins over the legacy mode for
// newtab's own surfaces (the preset palette governs the whole surface,
// window interior included); with no preset, legacy light/dark/system
// keep the ui3 behaviour (window interior stays dark).
export const PRESET_KEY = 'newtab-v2:theme-preset';
export const FONT_KEY = 'newtab-v2:font';

export function getThemePreset(): string | null {
  try { return localStorage.getItem(PRESET_KEY); } catch { return null; }
}

export function setThemePreset(id: string | null): void {
  try {
    if (id) localStorage.setItem(PRESET_KEY, id);
    else localStorage.removeItem(PRESET_KEY);
  } catch { /* ignore */ }
}

/** Saved webfont id ('default' when unset / explicitly default). */
export function getFontId(): string {
  try { return localStorage.getItem(FONT_KEY) || 'default'; } catch { return 'default'; }
}

export function setFontId(id: string | null): void {
  try {
    if (id && id !== 'default') localStorage.setItem(FONT_KEY, id);
    else localStorage.removeItem(FONT_KEY);
  } catch { /* ignore */ }
}

export function getSettings(): DisplaySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<DisplaySettings>) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

export function setSettings(s: DisplaySettings): void {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export interface Layout {
  widgets: string[]; // widget ids in display order
}

export function getLayout(): Layout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw) return JSON.parse(raw) as Layout;
  } catch { /* ignore */ }
  return { widgets: ['clock', 'weather', 'links'] };
}

export function setLayout(l: Layout): void {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(l)); } catch { /* ignore */ }
}

const SEARCH_TEMPLATE_KEY = 'newtab-v2:search-template';
export const DEFAULT_SEARCH_TEMPLATE = 'https://www.google.com/search?q={q}';

/** Default search engine template for fallback chain stage 5 (§3.2). */
export function getSearchTemplate(): string {
  try {
    return localStorage.getItem(SEARCH_TEMPLATE_KEY) || DEFAULT_SEARCH_TEMPLATE;
  } catch {
    return DEFAULT_SEARCH_TEMPLATE;
  }
}

export function setSearchTemplate(template: string): void {
  try { localStorage.setItem(SEARCH_TEMPLATE_KEY, template); } catch { /* ignore */ }
}

export function getLastExport(): string | null {
  try { return localStorage.getItem(LAST_EXPORT_KEY); } catch { return null; }
}

export function setLastExport(iso: string): void {
  try { localStorage.setItem(LAST_EXPORT_KEY, iso); } catch { /* ignore */ }
}

/** Snapshot of all localStorage-held data, for backup export. */
export function snapshotLocalSettings(): Record<string, unknown> {
  return {
    theme: getTheme(),
    settings: getSettings(),
    layout: getLayout(),
    lastExport: getLastExport(),
  };
}

export function applyLocalSettings(snap: Record<string, unknown>): void {
  if (snap.theme === 'light' || snap.theme === 'dark' || snap.theme === 'system') {
    setTheme(snap.theme);
  }
  if (snap.settings && typeof snap.settings === 'object') {
    setSettings({ ...DEFAULT_SETTINGS, ...(snap.settings as Partial<DisplaySettings>) });
  }
  if (snap.layout && typeof snap.layout === 'object') {
    setLayout(snap.layout as Layout);
  }
}
