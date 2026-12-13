// appearance.ts — theme preset selection + startup application
// (job newtab-themes, 2026-12-13).
//
// Selection model (storage decision recorded in settings.ts):
// - Legacy mode: `suite-theme` ∈ {light, dark, system}, no preset key.
//   ui3 behaviour — the theme changes only the desktop + bottom bar.
// - Preset mode: preset id in `newtab-v2:theme-preset`, `suite-theme`
//   set to the preset's base mode ('dark' for all built-ins) so the
//   shared key never carries a value the other suite tools cannot
//   parse. The preset palette governs the WHOLE surface, window
//   interior included, via `html[data-theme-preset="…"]` CSS blocks.
// - Choosing a legacy mode again clears the preset key and restores
//   the exact legacy behaviour.

import {
  getTheme, setTheme, getThemePreset, setThemePreset, getFontId,
  type Theme,
} from '../storage/settings';
import { findPreset } from './presets';
import { findFont, loadFont, DEFAULT_FONT_ID } from './fonts';

export type ThemeSelection =
  | { kind: 'legacy'; theme: Theme }
  | { kind: 'preset'; id: string };

export function currentSelection(): ThemeSelection {
  const preset = findPreset(getThemePreset());
  if (preset) return { kind: 'preset', id: preset.id };
  return { kind: 'legacy', theme: getTheme() };
}

/** Select a named preset: persist id, mirror base mode to the shared
    key, and drive the CSS via data-theme-preset. */
export function selectPreset(id: string): ThemeSelection {
  const preset = findPreset(id);
  if (!preset) return currentSelection();
  setThemePreset(preset.id);
  setTheme(preset.base); // shared key stays within {light,dark,system}
  document.documentElement.setAttribute('data-theme-preset', preset.id);
  return { kind: 'preset', id: preset.id };
}

/** Select a legacy mode: clears any preset, exact pre-preset behaviour. */
export function selectLegacyTheme(theme: Theme): ThemeSelection {
  setThemePreset(null);
  document.documentElement.removeAttribute('data-theme-preset');
  setTheme(theme);
  return { kind: 'legacy', theme };
}

/**
 * Earliest-module startup hook (main.ts phase 1). The pre-render
 * script in index.html has already set data-theme / data-theme-preset
 * / data-font before first paint; this only (a) re-asserts the preset
 * attribute from storage in case the inline script was bypassed, and
 * (b) triggers the saved font's stylesheet load — rendering has
 * already happened with the fallback stack, the webfont swaps in
 * when it arrives. With no saved font (the default state) this
 * fetches nothing.
 */
export function initAppearance(): void {
  const preset = findPreset(getThemePreset());
  if (preset) document.documentElement.setAttribute('data-theme-preset', preset.id);
  const fontId = getFontId();
  if (fontId !== DEFAULT_FONT_ID) {
    const def = findFont(fontId);
    document.documentElement.setAttribute('data-font', def.id);
    loadFont(def);
  }
}
