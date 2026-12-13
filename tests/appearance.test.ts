import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

// Named presets + lazy webfonts (2026-12-13, job newtab-themes).
// Contracts under test:
// - every preset resolves to a COMPLETE palette in CSS (all required
//   variables defined; no var(--…) reference is left undefined);
// - the shared `suite-theme` key only ever holds light/dark/system —
//   preset ids live in `newtab-v2:theme-preset`, fonts in
//   `newtab-v2:font`, so the other suite tools cannot be broken;
// - fonts are lazy: the default state registers no font stylesheet /
//   FontFace; a payload is requested only on selection;
// - the pre-render script in index.html applies the saved preset /
//   font attributes before first paint (and contains no font URLs).

const root = process.cwd();
const css = readFileSync(resolve(root, 'src/theme/terminal.css'), 'utf8');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');

import { PRESETS, PRESET_IDS, REQUIRED_VARS, findPreset } from '../src/theme/presets';
import { FONTS, FONT_IDS, findFont, loadFont, applyFont, currentFont } from '../src/theme/fonts';
import {
  currentSelection, selectLegacyTheme, selectPreset, initAppearance,
} from '../src/theme/appearance';
import { getTheme, getThemePreset, getFontId, THEME_KEY, PRESET_KEY, FONT_KEY } from '../src/storage/settings';
import themeCmd from '../src/commands/theme';
import fontCmd from '../src/commands/font';
import type { CommandContext } from '../src/terminal/types';

function cssBlock(selectorRe: RegExp): string | null {
  const m = css.match(selectorRe);
  return m ? m[1] : null;
}

function definedVars(block: string): Set<string> {
  const out = new Set<string>();
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:/gi)) out.add(m[1]);
  return out;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preset');
  document.documentElement.removeAttribute('data-font');
  document.querySelectorAll('link[data-newtab-font]').forEach((el) => el.remove());
});

describe('presets: metadata + complete CSS palettes', () => {
  it('ships exactly the four requested presets', () => {
    expect(PRESET_IDS).toEqual(['ayu', 'ayu-mirage', 'github', 'vscode']);
    for (const p of PRESETS) expect(p.base).toBe('dark');
  });

  it('key colours match the reference schemes', () => {
    const ayu = cssBlock(/html\[data-theme-preset="ayu"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(ayu).toContain('--term-bg: #0a0e14');
    const mirage = cssBlock(/html\[data-theme-preset="ayu-mirage"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(mirage).toContain('--term-bg: #1f2430');
    const github = cssBlock(/html\[data-theme-preset="github"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(github).toContain('--term-bg: #0d1117');
    const vscode = cssBlock(/html\[data-theme-preset="vscode"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(vscode).toContain('--term-bg: #1e1e1e');
  });

  it('every preset block defines every required variable', () => {
    for (const id of PRESET_IDS) {
      const block = cssBlock(new RegExp(`html\\[data-theme-preset="${id}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`));
      expect(block, id).not.toBeNull();
      const defined = definedVars(block!);
      for (const v of REQUIRED_VARS) expect(defined.has(v), `${id} missing ${v}`).toBe(true);
    }
  });

  it('every CSS block corresponds to a registered preset (and vice versa)', () => {
    const inCss = [...css.matchAll(/html\[data-theme-preset="([a-z-]+)"\]/g)].map((m) => m[1]);
    expect([...inCss].sort()).toEqual([...PRESET_IDS].sort());
  });

  it('no CSS variable is defined as a self-reference; legacy --term-line is the pre-themes value', () => {
    for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*var\((--[a-z0-9-]+)\)/gi)) {
      expect(m[1], `self-referential variable ${m[1]}`).not.toBe(m[2]);
    }
    const root = cssBlock(/:root\s*\{([\s\S]*?)\n\}/)!;
    expect(root).toContain('--term-line: #26313b');
  });

  it('bar-icon on-state edge colour is driven by --bar-icon-on-line (vscode keeps #57b7e8)', () => {
    const rule = css.match(/\.bar-icon\.is-on\s*\{([^}]*)\}/)![1];
    expect(rule).toContain('box-shadow: inset 0 -2px var(--bar-icon-on-line)');
    const vscode = cssBlock(/html\[data-theme-preset="vscode"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(vscode).toContain('--bar-icon-on-line: #57b7e8');
    const ayu = cssBlock(/html\[data-theme-preset="ayu"\]\s*\{([\s\S]*?)\n\}/)!;
    expect(ayu).not.toContain('--bar-icon-on-line: #57b7e8');
  });

  it('no var(--…) reference in the stylesheet is undefined', () => {
    const defined = definedVars(css);
    const referenced = new Set([...css.matchAll(/var\((--[a-z0-9-]+)\)/gi)].map((m) => m[1]));
    for (const v of referenced) expect(defined.has(v), `undefined variable ${v}`).toBe(true);
  });
});

describe('storage decision: shared key stays within its known set', () => {
  it('selecting a preset writes only the base mode to suite-theme', () => {
    const sel = selectPreset('ayu');
    expect(sel).toEqual({ kind: 'preset', id: 'ayu' });
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(localStorage.getItem(PRESET_KEY)).toBe('ayu');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme-preset')).toBe('ayu');
    expect(getTheme()).toBe('dark');
    expect(getThemePreset()).toBe('ayu');
    expect(currentSelection()).toEqual({ kind: 'preset', id: 'ayu' });
  });

  it('selecting a legacy mode clears the preset and restores legacy behaviour', () => {
    selectPreset('github');
    const sel = selectLegacyTheme('light');
    expect(sel).toEqual({ kind: 'legacy', theme: 'light' });
    expect(localStorage.getItem(PRESET_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    expect(document.documentElement.hasAttribute('data-theme-preset')).toBe(false);
    expect(currentSelection()).toEqual({ kind: 'legacy', theme: 'light' });
  });

  it('an unknown preset id in storage is ignored (legacy fallback)', () => {
    localStorage.setItem(PRESET_KEY, 'dracula');
    expect(findPreset('dracula')).toBeNull();
    expect(currentSelection().kind).toBe('legacy');
  });
});

describe('theme command', () => {
  const ctx = {} as CommandContext;

  it('lists presets and switches through the command', async () => {
    const list = await themeCmd.run(ctx, []);
    expect(list && 'text' in list && list.text).toContain('ayu-mirage');
    const sw = await themeCmd.run(ctx, ['vscode']);
    expect(sw && 'text' in sw && sw.text).toContain('vscode');
    expect(localStorage.getItem(PRESET_KEY)).toBe('vscode');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    const back = await themeCmd.run(ctx, ['system']);
    expect(back && 'text' in back && back.text).toContain('system');
    expect(localStorage.getItem(PRESET_KEY)).toBeNull();
    const bad = await themeCmd.run(ctx, ['nope']);
    expect(bad && 'text' in bad && bad.text).toContain('不正な値');
  });
});

describe('fonts: registry well-formed', () => {
  it('entries carry id / family / source / JP flag; stacks end in JP fallback + monospace', () => {
    expect(FONT_IDS).toEqual(['default', 'mplus1code', 'noto-mono-cjk', 'biz-udgothic', 'jetbrains']);
    const ids = new Set(FONT_IDS);
    expect(ids.size).toBe(FONTS.length);
    for (const f of FONTS) {
      expect(f.label.length).toBeGreaterThan(0);
      expect(['native', 'fallback']).toContain(f.jp);
      expect(f.stack).toMatch(/monospace\s*$/);
      expect(f.stack).toMatch(/BIZ UDGothic|Noto Sans CJK JP|Hiragino|Yu Gothic/);
      if (f.id === 'default') {
        expect(f.cssUrl).toBeNull();
        expect(f.family).toBeNull();
      } else {
        expect(f.family).toBeTruthy();
        expect(f.cssUrl).toMatch(/^https:\/\/fonts\.googleapis\.com\/css2\?family=/);
        expect(f.cssUrl).toContain('display=swap');
        expect(f.stack).toContain(`"${f.family}"`);
      }
    }
  });

  it('each downloadable font has a matching data-font CSS stack with its family', () => {
    for (const f of FONTS) {
      if (f.id === 'default') continue;
      const block = cssBlock(new RegExp(`html\\[data-font="${f.id}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`));
      expect(block, f.id).not.toBeNull();
      expect(block!).toContain(`"${f.family}"`);
      expect(block!).toContain('--term-font:');
    }
  });

  it('no eager font machinery ships: no @font-face, no font URLs in CSS or HTML', () => {
    const cssRules = css.replace(/\/\*[\s\S]*?\*\//g, ''); // comments may discuss @font-face; rules must not use it
    expect(cssRules).not.toContain('@font-face');
    expect(cssRules).not.toContain('fonts.googleapis');
    expect(cssRules).not.toContain('fonts.gstatic');
    expect(html).not.toContain('fonts.googleapis');
    expect(html).not.toContain('fonts.gstatic');
  });
});

describe('fonts: lazy loading contract', () => {
  it('default state performs NO font fetch (no stylesheet link registered)', async () => {
    initAppearance();
    expect(document.querySelectorAll('link[data-newtab-font]')).toHaveLength(0);
    expect(document.documentElement.hasAttribute('data-font')).toBe(false);
    // Listing via the font command must not fetch either.
    await fontCmd.run({} as CommandContext, []);
    expect(document.querySelectorAll('link[data-newtab-font]')).toHaveLength(0);
  });

  it('selecting a font fetches its stylesheet once, applies and persists', () => {
    const def = applyFont('mplus1code');
    expect(def.id).toBe('mplus1code');
    const links = document.querySelectorAll('link[data-newtab-font="mplus1code"]');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(def.cssUrl);
    expect(document.documentElement.getAttribute('data-font')).toBe('mplus1code');
    expect(localStorage.getItem(FONT_KEY)).toBe('mplus1code');
    expect(getFontId()).toBe('mplus1code');
    // Idempotent: loading again registers no second stylesheet.
    loadFont(def);
    expect(document.querySelectorAll('link[data-newtab-font]')).toHaveLength(1);
  });

  it('font default restores the system stack and persists as unset', () => {
    applyFont('jetbrains');
    const def = applyFont('default');
    expect(def.id).toBe('default');
    expect(document.documentElement.hasAttribute('data-font')).toBe(false);
    expect(localStorage.getItem(FONT_KEY)).toBeNull();
    expect(currentFont().id).toBe('default');
  });

  it('on reload with a saved font, initAppearance triggers its load (swap-in)', () => {
    localStorage.setItem(FONT_KEY, 'noto-mono-cjk');
    initAppearance();
    expect(document.documentElement.getAttribute('data-font')).toBe('noto-mono-cjk');
    expect(document.querySelectorAll('link[data-newtab-font="noto-mono-cjk"]')).toHaveLength(1);
  });

  it('font listing discloses that BIZ UDGothic Latin glyphs are proportional', async () => {
    const list = await fontCmd.run({} as CommandContext, []);
    const text = list && 'text' in list ? list.text : '';
    const bizLine = text.split('\n').find((l) => l.includes('biz-udgothic'));
    expect(bizLine).toContain('欧文はプロポーショナル');
  });

  it('font command switches + persists; invalid id rejected without side effects', async () => {
    const sw = await fontCmd.run({} as CommandContext, ['biz-udgothic']);
    expect(sw && 'text' in sw && sw.text).toContain('biz-udgothic');
    expect(localStorage.getItem(FONT_KEY)).toBe('biz-udgothic');
    const bad = await fontCmd.run({} as CommandContext, ['comic-sans']);
    expect(bad && 'text' in bad && bad.text).toContain('不正な値');
    expect(localStorage.getItem(FONT_KEY)).toBe('biz-udgothic');
    const back = await fontCmd.run({} as CommandContext, ['default']);
    expect(back && 'text' in back && back.text).toContain('default');
    expect(localStorage.getItem(FONT_KEY)).toBeNull();
  });
});

describe('pre-render script (index.html)', () => {
  it('applies saved preset + font attributes before first paint', () => {
    expect(html).toContain("localStorage.getItem('newtab-v2:theme-preset')");
    expect(html).toContain("setAttribute('data-theme-preset', preset)");
    expect(html).toContain("localStorage.getItem('newtab-v2:font')");
    expect(html).toContain("setAttribute('data-font', font)");
    for (const id of PRESET_IDS) expect(html).toContain(`'${id}'`);
    for (const id of FONT_IDS) {
      if (id !== 'default') expect(html).toContain(`'${id}'`);
    }
    // Still validates the shared key against the legacy set only.
    expect(html).toContain("localStorage.getItem('suite-theme')");
  });
});
