import { describe, expect, it, vi } from 'vitest';
import { CommandRegistry, discoverCommands } from '../src/terminal/registry';
import { Dispatcher } from '../src/terminal/dispatch';
import { SEED_BANGS } from '../src/storage/db';
import type { CommandContext, FlatLink, OutputSink, PanelPayload } from '../src/terminal/types';

const FIXTURE_GROUPS = [
  { title: 'fixture', links: [
    { name: 'GitHub', url: 'https://github.com/', desc: 'repos' },
    { name: 'Gmail', url: 'https://mail.google.com/', desc: 'mail' },
    { name: 'Google カレンダー', url: 'https://calendar.google.com/', desc: 'cal' },
    { name: 'Google ドライブ', url: 'https://drive.google.com/', desc: 'files' },
    { name: 'YouTube', url: 'https://www.youtube.com/', desc: 'video' },
  ] },
];
const flatLinks: FlatLink[] = FIXTURE_GROUPS.flatMap((g) =>
  g.links.map((l) => ({ name: l.name, url: l.url, desc: l.desc, group: g.title })),
);

function setup() {
  const registry = new CommandRegistry();
  registry.registerAll(discoverCommands());
  const opened: string[] = [];
  const printed: string[] = [];
  const panels: PanelPayload[] = [];
  const output: OutputSink = {
    print: (t) => printed.push(t),
    showPanel: (p) => panels.push(p),
    clear: () => { printed.length = 0; panels.length = 0; },
  };
  const bangs = new Map(SEED_BANGS.map((b) => [b.key, b.template]));
  const ctx: CommandContext = {
    output,
    openUrl: (u) => opened.push(u),
    registry: { all: () => registry.all(), helpLines: () => registry.helpLines() },
    history: { add: async () => {}, list: async () => [], clear: async () => {} },
    links: () => flatLinks,
    bangs: () => bangs,
    getTheme: () => 'system',
    setTheme: () => {},
  };
  const dispatcher = new Dispatcher({
    registry,
    bangs,
    links: flatLinks,
    searchTemplate: 'https://www.google.com/search?q={q}',
    openUrl: (u) => opened.push(u),
    output,
    makeContext: () => ctx,
  });
  return { dispatcher, opened, printed, panels, registry };
}

describe('fallback chain (charter order: command → URL → bang → links → search)', () => {
  it('stage 1: registered command wins, incl. alias', async () => {
    const { dispatcher, printed } = setup();
    const out = await dispatcher.dispatch('theme');
    expect(out.kind).toBe('command');
    expect(printed.join('\n')).toContain('現在のテーマ');
  });

  it('stage 1 beats stage 2: a command named like a domain runs as a command', async () => {
    const { dispatcher, opened } = setup();
    const reg = (dispatcher as unknown as { deps: { registry: CommandRegistry } }).deps.registry;
    reg.register({ name: 'example.com', description: 'x', run: () => ({ text: 'ran-as-command' }) });
    const out = await dispatcher.dispatch('example.com');
    expect(out.kind).toBe('command');
    expect(opened).toEqual([]);
  });

  it('stage 2: URL input opens (scheme added when missing)', async () => {
    const { dispatcher, opened } = setup();
    expect((await dispatcher.dispatch('example.org/path')).kind).toBe('url');
    expect(opened).toEqual(['https://example.org/path']);
    expect((await dispatcher.dispatch('https://example.org/a')).kind).toBe('url');
    expect(opened[1]).toBe('https://example.org/a');
  });

  it('stage 3: bang with {q} substitution', async () => {
    const { dispatcher, opened } = setup();
    const out = await dispatcher.dispatch('!gh newtab v2');
    expect(out.kind).toBe('bang');
    expect(opened).toEqual(['https://github.com/search?q=newtab%20v2']);
  });

  it('stage 3: bang without template query opens the tool itself', async () => {
    const { dispatcher, opened } = setup();
    const out = await dispatcher.dispatch('!z');
    expect(out.kind).toBe('bang');
    expect(opened).toEqual(['https://toyfer.github.io/zengin-search/']);
  });

  it('stage 3: unknown bang falls through to default search', async () => {
    const { dispatcher, opened } = setup();
    const out = await dispatcher.dispatch('!nope hello');
    expect(out.kind).toBe('search');
    expect(opened[0]).toContain('google.com/search');
  });

  it('stage 4: single link prefix match opens directly', async () => {
    const { dispatcher, opened } = setup();
    const out = await dispatcher.dispatch('YouT');
    expect(out.kind).toBe('link-open');
    expect(opened).toEqual(['https://www.youtube.com/']);
  });

  it('stage 4: multiple matches present a panel; Enter again opens the first', async () => {
    const { dispatcher, opened, panels } = setup();
    const out1 = await dispatcher.dispatch('G');
    // 'G' prefix-matches GitHub / Gmail / Google カレンダー / Google ドライブ
    expect(out1.kind).toBe('links');
    expect(panels.length).toBe(1);
    expect(panels[0].links!.length).toBeGreaterThan(1);
    const out2 = await dispatcher.dispatch('G');
    expect(out2.kind).toBe('link-open');
    expect(opened).toEqual(['https://github.com/']);
  });

  it('stage 5: default search is the last resort', async () => {
    const { dispatcher, opened } = setup();
    const out = await dispatcher.dispatch('東松島 天気');
    expect(out.kind).toBe('search');
    expect(opened).toEqual(['https://www.google.com/search?q=%E6%9D%B1%E6%9D%BE%E5%B3%B6%20%E5%A4%A9%E6%B0%97']);
  });

  it('ui3: links/data/scripts/close run as stage-1 commands (on-demand panels)', async () => {
    const { dispatcher, printed } = setup();
    for (const name of ['links', 'data', 'scripts', 'close']) {
      const out = await dispatcher.dispatch(name);
      expect(out.kind, name).toBe('command');
    }
    expect(printed.join('\n')).toContain('links パネルを開きました');
    expect(printed.join('\n')).toContain('data パネルを開きました');
    expect(printed.join('\n')).toContain('scripts パネルを開きました');
    expect(printed.join('\n')).toContain('パネルを閉じました');
  });

  it('built-in commands are auto-discovered (glob)', () => {
    const names = discoverCommands().map((d) => d.name).sort();
    // ui3 (2026-12-13): links/data/scripts/close were added as the
    // on-demand mechanism for the formerly always-visible panes.
    // newtab-themes (2026-12-13): `font` was added (lazy webfont switching).
    // newtab-completion-unzip (2026-12-13): `unzip` was added.
    expect(names).toEqual(['calc', 'clear', 'close', 'csv', 'data', 'date', 'diff', 'encode', 'font', 'hash', 'help', 'history', 'js', 'json', 'links', 'list', 'load', 'ls', 'open', 'regex', 'rm', 'scripts', 'text', 'theme', 'ucmd', 'unzip', 'xml', 'zip']);
  });
});
