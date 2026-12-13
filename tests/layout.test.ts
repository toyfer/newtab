import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Composition revision (2026-12-13, job newtab-v2-ui3): the whole
// viewport is a desktop (wallpaper gradient); the app is one floating
// dark terminal window; a status bar spans the full viewport width at
// the bottom edge; inside the window the terminal is the main area with
// the prompt resident on its bottom line and a right side column
// (~27%) always shows clock (top) + weather (bottom) as btop-style
// boxes. links / data / scripts are NOT always visible — they live in a
// hidden overlay opened by commands. These are headless assertions over
// the source files that Vite ships.

const root = process.cwd();
const css = readFileSync(resolve(root, 'src/theme/terminal.css'), 'utf8');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const mainTs = readFileSync(resolve(root, 'src/main.ts'), 'utf8');

describe('desktop + floating window composition (ui3)', () => {
  it('desktop fills the whole viewport with a CSS wallpaper gradient', () => {
    expect(html).toContain('class="desktop"');
    expect(css).toMatch(/\.desktop\s*\{[^}]*height:\s*100dvh/s);
    expect(css).toMatch(/--desktop-bg:[^;]*linear-gradient\(180deg,\s*#31465c/s);
    expect(css).toMatch(/\.desktop\s*\{[^}]*background:\s*var\(--desktop-bg\)/s);
    // CSS only: no external wallpaper image anywhere.
    expect(css).not.toMatch(/url\(/);
  });

  it('the app is a single floating, near-opaque black window with title bar, radius and shadow', () => {
    expect(html).toContain('id="app-window"');
    expect(html).toContain('term-titlebar');
    expect(css).toMatch(/\.window[^{]*\{[^}]*background:\s*rgba\(8,\s*12,\s*16,\s*0\.96\)/s);
    expect(css).toMatch(/\.window[^{]*\{[^}]*border-radius:\s*7px/s);
    expect(css).toMatch(/\.window[^{]*\{[^}]*box-shadow:\s*0 18px 50px/s);
  });

  it('a status bar spans the full viewport width at the bottom edge, clock/date on the right', () => {
    expect(html).toContain('id="bottom-bar"');
    expect(css).toMatch(/\.bottom-bar[^{]*\{[^}]*width:\s*100%/s);
    // The bar is the last element of the desktop column (bottom edge).
    expect(html.indexOf('id="bottom-bar"')).toBeGreaterThan(html.indexOf('id="app-window"'));
    expect(html).toContain('id="bar-clock"');
    expect(html).toContain('id="bar-date"');
    expect(mainTs).toContain('renderBarClock');
  });

  it('window body: terminal main area + right side column of ~27%', () => {
    expect(css).toMatch(/\.window-body\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+27%/s);
    expect(html).toContain('class="side-column"');
    const sideStart = html.indexOf('class="side-column"');
    const clockIdx = html.indexOf('pane-clock');
    const weatherIdx = html.indexOf('pane-weather');
    expect(clockIdx).toBeGreaterThan(sideStart);
    expect(weatherIdx).toBeGreaterThan(clockIdx);
    // Clock over weather in a two-row side column.
    expect(css).toMatch(/\.side-column\s*\{[^}]*grid-template-rows:\s*1fr 1fr/s);
  });

  it('side panes are btop-style boxes with ┌ headings and a green accent, always visible', () => {
    expect(html).toContain('┌ clock');
    expect(html).toContain('┌ weather');
    expect(css).toMatch(/\.side-pane \.pane-title\s*\{[^}]*color:\s*var\(--term-accent\)/s);
    // Always visible: neither side pane carries `hidden`.
    expect(html).not.toMatch(/pane-clock"[^>]*hidden/);
    expect(html).not.toMatch(/pane-weather"[^>]*hidden/);
  });

  it('prompt is resident on the window bottom line (after the log, inside the terminal)', () => {
    const logIdx = html.indexOf('id="term-log"');
    const formIdx = html.indexOf('id="terminal-form"');
    expect(formIdx).toBeGreaterThan(logIdx);
    // The form is the last element of the terminal body and pinned by margin-top:auto.
    expect(css).toMatch(/\.prompt-line[^{]*\{[^}]*margin-top:\s*auto/s);
    expect(css).toMatch(/\.prompt-line[^{]*\{[^}]*border-top:/s);
    // Block cursor per the mock.
    expect(html).toContain('term-block-cursor');
    expect(css).toContain('.term-block-cursor');
    // newtab-completion-unzip D4 (2026-12-13): the block cursor belongs
    // at the input position (right after the $ prompt, before the input
    // wrap) — it previously sat after the flex:1 input wrap, blinking
    // next to the run button.
    const cursorIdx = html.indexOf('term-block-cursor');
    expect(cursorIdx).toBeGreaterThan(html.indexOf('search-prompt'));
    expect(cursorIdx).toBeLessThan(html.indexOf('term-input-wrap'));
    expect(cursorIdx).toBeLessThan(html.indexOf('run-btn'));
    // Terminal keeps autofocus (unchanged behaviour).
    expect(html).toMatch(/id="term-input"[^>]*autofocus/);
  });

  it('links / data / scripts are hidden until invoked, inside one overlay', () => {
    expect(html).toMatch(/id="view-overlay" hidden/);
    for (const view of ['view-links', 'view-data', 'view-scripts']) {
      expect(html).toMatch(new RegExp(`id="${view}"[^>]*hidden`));
    }
    // Their existing controls survive intact inside the overlay.
    for (const id of ['widget-links', 'btn-export', 'import-file', 'btn-export-zip', 'import-zip-file', 'btn-reset', 'backup-list', 'uc-code', 'btn-uc-save']) {
      expect(html, id).toContain(`id="${id}"`);
    }
    // Commands open them; main.ts wires the mechanism.
    expect(mainTs).toContain('function showView');
    expect(mainTs).toContain('function hideView');
    for (const cmd of ['links', 'data', 'scripts', 'close']) {
      expect(existsSync(resolve(root, `src/commands/${cmd}.ts`)), cmd).toBe(true);
    }
  });

  it('theme mapping: window stays dark in light theme; only desktop/bar lighten', () => {
    const lightBlock = css.match(/html\[data-theme="light"\]\s*\{([^}]+)\}/s);
    expect(lightBlock).not.toBeNull();
    expect(lightBlock![1]).toContain('--desktop-bg:');
    expect(lightBlock![1]).toContain('--bar-bg:');
    // The light block must NOT redefine the window interior palette.
    expect(lightBlock![1]).not.toContain('--term-bg:');
    expect(lightBlock![1]).not.toContain('--term-text:');
  });

  it('is independent of the vendored suite stylesheet but keeps the suite-theme key', () => {
    expect(existsSync(resolve(root, 'src/theme/suite.css'))).toBe(false);
    expect(mainTs).not.toContain('suite.css');
    expect(css).toContain('box-sizing: border-box');
    expect(css).not.toContain('--color-');
    expect(css).not.toContain('suite-nav');
    expect(html).toContain("localStorage.getItem('suite-theme')");
    const settings = readFileSync(resolve(root, 'src/storage/settings.ts'), 'utf8');
    expect(settings).toContain("THEME_KEY = 'suite-theme'");
  });

  it('narrow widths collapse the window body to a single column', () => {
    const mq = css.match(/@media \(max-width: 900px\)\s*\{([\s\S]*?)\n\}/);
    expect(mq).not.toBeNull();
    expect(mq![1]).toContain('.window-body');
    expect(mq![1]).toContain('grid-template-columns: minmax(0, 1fr)');
  });
});
