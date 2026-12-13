import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Layout revision (2026-12-13, job newtab-v2-ui2): tmux = tiling, not
// stacking. The shipped stylesheet must tile btop-style boxes in a grid
// with the terminal as the main/largest area; index.html must place
// every pane inside that grid. These are headless assertions over the
// source files that Vite ships (terminal.css is bundled verbatim).

const root = process.cwd();
const css = readFileSync(resolve(root, 'src/theme/terminal.css'), 'utf8');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const mainTs = readFileSync(resolve(root, 'src/main.ts'), 'utf8');

/** Count how many grid cells a named area occupies in the desktop areas map. */
function areaCellCount(areasBlock: string, name: string): number {
  return areasBlock.split(/\s+/).filter((tok) => tok === name).length;
}

function desktopAreasBlock(): string {
  const m = css.match(/\.dashboard-grid\s*\{[^}]*grid-template-areas:([^;]+);/s);
  expect(m, 'dashboard-grid must declare grid-template-areas').not.toBeNull();
  return m![1];
}

describe('tiled dashboard layout', () => {
  it('dashboard is a CSS grid with named areas and 4 columns', () => {
    expect(css).toMatch(/\.dashboard-grid\s*\{[^}]*display:\s*grid/s);
    expect(css).toMatch(/grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
    desktopAreasBlock();
  });

  it('boxes are placed side-by-side (areas share rows, not a vertical stack)', () => {
    const rows = [...desktopAreasBlock().matchAll(/"([^"]+)"/g)].map((r) => r[1].split(/\s+/));
    expect(rows.length).toBeGreaterThanOrEqual(3);
    // First row tiles clock / terminal / weather side-by-side.
    expect(rows[0]).toEqual(['clock', 'terminal', 'terminal', 'weather']);
    expect(rows[1]).toEqual(['links', 'terminal', 'terminal', 'data']);
  });

  it('terminal is the largest/main area of the grid', () => {
    const block = desktopAreasBlock();
    const terminal = areaCellCount(block, 'terminal');
    for (const other of ['clock', 'weather', 'links', 'data', 'scripts']) {
      expect(terminal, `terminal (${terminal}) must exceed ${other}`).toBeGreaterThan(areaCellCount(block, other));
    }
    expect(terminal).toBe(4);
    expect(css).toMatch(/\.pane-terminal\s*\{[^}]*grid-area:\s*terminal/s);
    expect(css).toMatch(/\.pane-terminal\s*\{[^}]*min-height:\s*480px/s);
  });

  it('every pane is assigned to its named grid area', () => {
    for (const [cls, area] of [
      ['pane-clock', 'clock'], ['pane-weather', 'weather'], ['pane-links', 'links'],
      ['pane-data', 'data'], ['pane-scripts', 'scripts'],
    ] as const) {
      expect(css).toMatch(new RegExp(`\\.${cls}\\s*\\{[^}]*grid-area:\\s*${area}`));
      expect(html).toContain(cls);
    }
  });

  it('index.html places all panes and the terminal inside the grid, terminal keeps autofocus', () => {
    const gridStart = html.indexOf('class="dashboard-grid"');
    const gridEnd = html.indexOf('tmux-statusbar');
    expect(gridStart).toBeGreaterThan(-1);
    for (const marker of ['pane-clock', 'pane-terminal', 'pane-weather', 'pane-links', 'pane-data', 'pane-scripts', 'id="term-input"']) {
      const idx = html.indexOf(marker);
      expect(idx, marker).toBeGreaterThan(gridStart);
      expect(idx, marker).toBeLessThan(gridEnd);
    }
    // Terminal holds input focus on load (unchanged behaviour).
    expect(html).toMatch(/id="term-input"[^>]*autofocus/);
  });

  it('is independent of the vendored suite stylesheet but keeps the suite-theme key', () => {
    // The vendored file is gone and nothing imports it.
    expect(existsSync(resolve(root, 'src/theme/suite.css'))).toBe(false);
    expect(mainTs).not.toContain('suite.css');
    // Terminal styles are self-contained: own reset/base, no suite tokens.
    expect(css).toContain('box-sizing: border-box');
    expect(css).not.toContain('--color-');
    expect(css).not.toContain('suite-nav');
    // The shared theme KEY is a localStorage string, not a CSS dependency:
    // it stays (settings + pre-render script), per the 2026-12-13 judgment.
    expect(html).toContain("localStorage.getItem('suite-theme')");
    const settings = readFileSync(resolve(root, 'src/storage/settings.ts'), 'utf8');
    expect(settings).toContain("THEME_KEY = 'suite-theme'");
  });

  it('narrow widths collapse to a single column including the terminal', () => {
    const mq = css.match(/@media \(max-width: 900px\)\s*\{\s*\.dashboard-grid\s*\{([^}]+)\}/s);
    expect(mq).not.toBeNull();
    expect(mq![1]).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(mq![1]).toContain('"terminal"');
  });
});
