// fonts.ts — built-in webfont choices with a LAZY loading contract
// (job newtab-themes, 2026-12-13; the user's model: 「選んでから
// ダウンロードして適用」、afterwards the browser HTTP cache serves it).
//
// Contract:
// - NO font payload is fetched in the default state: no stylesheet
//   link, no FontFace registration, no @font-face anywhere in the
//   shipped HTML/CSS. A font's Google Fonts stylesheet is requested
//   only when the user selects that font (font command), or on a
//   later visit when a non-default choice was saved (initAppearance
//   triggers the load from the earliest module, while first paint
//   still renders immediately with the fallback stack — the CSS uses
//   display=swap semantics via the css2 `display=swap` parameter).
// - Every stack ends in a Japanese-capable fallback + `monospace`,
//   so Japanese text never falls to a random font.
// - The choice persists in the newtab-specific key `newtab-v2:font`
//   (see settings.ts) and is applied via the `data-font` attribute;
//   terminal.css maps each id to its stack through `--term-font`.
//
// Candidates evaluated (recorded in the job status file):
// - M PLUS 1 Code: code-oriented monospace WITH Japanese glyphs. ✔
// - Noto Sans Mono CJK JP: the canonical CJK monospace. ✔
// - BIZ UDGothic: Japanese UD gothic; kana/kanji are fixed-width but
//   Latin glyphs are proportional — offered as a JP-first option. ✔
// - JetBrains Mono: Latin-only, accepted ONLY paired with the JP
//   fallback stack below. ✔
// - IBM Plex Mono: Latin-only and redundant next to JetBrains Mono
//   with no JP advantage. ✘

import { getFontId, setFontId } from '../storage/settings';

export type JpCoverage = 'native' | 'fallback';

export interface FontDef {
  id: string;
  label: string;
  /** CSS font-family name of the webfont (null for the default stack). */
  family: string | null;
  /** Full CSS font stack; must end in a JP-capable fallback + monospace. */
  stack: string;
  /** Google Fonts css2 URL fetched on selection; null = never fetch. */
  cssUrl: string | null;
  /** 'native' = the webfont itself carries Japanese glyphs;
      'fallback' = Japanese is covered by the stack's JP fallbacks. */
  jp: JpCoverage;
  /** Optional caveat shown in the `font` listing (e.g. proportional
      Latin glyphs), in the same style as the JetBrains Mono label. */
  note?: string;
}

const GF = 'https://fonts.googleapis.com/css2?family=';
const JP_TAIL = '"BIZ UDGothic", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", monospace';

export const DEFAULT_FONT_ID = 'default';

export const FONTS: FontDef[] = [
  {
    id: DEFAULT_FONT_ID,
    label: 'default（システム等幅）',
    family: null,
    stack: `ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", ${JP_TAIL}`,
    cssUrl: null,
    jp: 'fallback',
  },
  {
    id: 'mplus1code',
    label: 'M PLUS 1 Code',
    family: 'M PLUS 1 Code',
    stack: `"M PLUS 1 Code", ${JP_TAIL}`,
    cssUrl: `${GF}M+PLUS+1+Code:wght@400;700&display=swap`,
    jp: 'native',
  },
  {
    id: 'noto-mono-cjk',
    label: 'Noto Sans Mono CJK JP',
    family: 'Noto Sans Mono CJK JP',
    stack: `"Noto Sans Mono CJK JP", ${JP_TAIL}`,
    cssUrl: `${GF}Noto+Sans+Mono+CJK+JP:wght@400;700&display=swap`,
    jp: 'native',
  },
  {
    id: 'biz-udgothic',
    label: 'BIZ UDGothic',
    family: 'BIZ UDGothic',
    stack: `"BIZ UDGothic", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", monospace`,
    cssUrl: `${GF}BIZ+UDGothic:wght@400;700&display=swap`,
    jp: 'native',
    note: '欧文はプロポーショナル',
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono（欧文＋JPフォールバック）',
    family: 'JetBrains Mono',
    stack: `"JetBrains Mono", ${JP_TAIL}`,
    cssUrl: `${GF}JetBrains+Mono:wght@400;700&display=swap`,
    jp: 'fallback',
  },
];

export const FONT_IDS: readonly string[] = FONTS.map((f) => f.id);

export function findFont(id: string | null | undefined): FontDef {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}

/**
 * Fetch a font's stylesheet — the ONLY place a font payload is ever
 * requested. Idempotent: a second call for the same font is a no-op
 * (the browser HTTP cache serves repeat visits). Fire-and-forget by
 * design: rendering proceeds with the fallback stack until the font
 * arrives (swap semantics), so first paint never blocks on it.
 */
export function loadFont(def: FontDef): void {
  if (!def.cssUrl) return;
  if (document.querySelector(`link[data-newtab-font="${def.id}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = def.cssUrl;
  link.dataset.newtabFont = def.id;
  document.head.append(link);
}

/**
 * Apply + persist a font choice. Selecting a non-default font is the
 * moment its payload is fetched (loadFont); selecting 'default'
 * removes the attribute and never fetches anything.
 */
export function applyFont(id: string): FontDef {
  const def = findFont(id);
  setFontId(def.id === DEFAULT_FONT_ID ? null : def.id);
  if (def.id === DEFAULT_FONT_ID) {
    document.documentElement.removeAttribute('data-font');
  } else {
    document.documentElement.setAttribute('data-font', def.id);
    loadFont(def);
  }
  return def;
}

/** The currently saved font definition (no loading triggered). */
export function currentFont(): FontDef {
  return findFont(getFontId());
}
