// presets.ts — built-in named theme presets (job newtab-themes,
// 2026-12-13). Metadata lives here; the palettes themselves live in
// terminal.css as `html[data-theme-preset="<id>"]` blocks so the
// pre-render script in index.html can apply a saved preset before
// first paint by setting the attribute alone (no flash, no JS data
// needed in the HTML). Tests cross-check that every preset id has a
// complete CSS block (REQUIRED_VARS) and vice versa.
//
// Palette sources (official reference schemes):
// - ayu / ayu-mirage: ayu-theme/ayu-colors — dark bg #0A0E14,
//   mirage bg #1F2430, fg #B3B1AD / #CBCCC6, accents #FFB454 / #FFCC66.
// - github: GitHub Dark (Primer) — bg #0d1117, surface #161b22,
//   border #30363d, fg #e6edf3, accent #58a6ff, danger #f85149.
// - vscode: VS Code Dark+ — editor bg #1e1e1e, side bar #252526,
//   fg #d4d4d4, keyword blue #569cd6, accent #007acc, error #f48771,
//   status bar #007acc.

import type { Theme } from '../storage/settings';

export interface ThemePreset {
  id: string;
  label: string;
  /** Legacy suite mode written to `suite-theme` while active. */
  base: Theme;
  /** One-line description shown by `theme` listing. */
  note: string;
}

export const PRESETS: ThemePreset[] = [
  { id: 'ayu', label: 'ayu', base: 'dark', note: 'ayu dark（bg #0A0E14 / accent #FFB454）' },
  { id: 'ayu-mirage', label: 'ayu-mirage', base: 'dark', note: 'ayu mirage（bg #1F2430 / accent #FFCC66）' },
  { id: 'github', label: 'github', base: 'dark', note: 'GitHub Dark（bg #0d1117 / accent #58a6ff）' },
  { id: 'vscode', label: 'vscode', base: 'dark', note: 'VS Code Dark+（bg #1e1e1e / accent #569cd6）' },
];

export const PRESET_IDS: readonly string[] = PRESETS.map((p) => p.id);

export function findPreset(id: string | null | undefined): ThemePreset | null {
  if (!id) return null;
  return PRESETS.find((p) => p.id === id) ?? null;
}

/** CSS custom properties every preset block must define completely,
    so one palette drives the window, the TUI panes, the desktop
    backdrop and the bottom bar with no undefined references. */
export const REQUIRED_VARS: readonly string[] = [
  '--term-bg', '--term-surface', '--term-surface-2', '--term-border',
  '--term-text', '--term-muted', '--term-accent', '--term-accent-dim',
  '--term-danger', '--term-window-bg', '--term-window-border',
  '--term-titlebar-bg', '--term-titlebar-text', '--term-titlebar-muted',
  '--term-titlebar-border', '--term-line', '--term-overlay-bg',
  '--term-clock', '--term-cursor',
  '--desktop-bg', '--bar-bg', '--bar-border', '--bar-text',
  '--bar-muted', '--bar-icon-bg', '--bar-icon-on-bg', '--bar-icon-on-line',
];
