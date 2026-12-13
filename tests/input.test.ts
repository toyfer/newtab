import { describe, expect, it } from 'vitest';
import { CommandRegistry, discoverCommands } from '../src/terminal/registry';
import { TerminalInput, installSlashFocus } from '../src/terminal/input';
import { MemoryHistoryStore } from '../src/terminal/history';
import { SEED_BANGS } from '../src/storage/db';
import type { FlatLink } from '../src/terminal/types';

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
  document.body.innerHTML = '<div id="ghost"></div><input id="term" type="text" />';
  const input = document.getElementById('term') as HTMLInputElement;
  const ghost = document.getElementById('ghost') as HTMLElement;
  const registry = new CommandRegistry();
  registry.registerAll(discoverCommands());
  registry.setData({ bangs: SEED_BANGS, links: flatLinks });
  const history = new MemoryHistoryStore();
  const term = new TerminalInput(input, ghost, { registry, history, onSubmit: () => {} });
  return { input, ghost, registry, history, term };
}

function key(input: HTMLInputElement, k: string, shift = false) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
}

describe('ghost completion', () => {
  it('shows the top candidate as ghost text', () => {
    const { input, term } = setup();
    input.value = 'th';
    input.dispatchEvent(new Event('input'));
    expect(term.ghostText()).toBe('theme');
  });

  it('→ accepts the ghost candidate', () => {
    const { input } = setup();
    input.value = 'th';
    input.dispatchEvent(new Event('input'));
    input.setSelectionRange(2, 2);
    key(input, 'ArrowRight');
    expect(input.value).toBe('theme');
  });

  it('Tab cycles candidates, Shift+Tab cycles back', () => {
    const { input } = setup();
    input.value = 'h';
    input.dispatchEvent(new Event('input'));
    key(input, 'Tab');
    const first = input.value;
    expect(['hash', 'help', 'history']).toContain(first);
    key(input, 'Tab');
    const second = input.value;
    expect(['hash', 'help', 'history']).toContain(second);
    expect(second).not.toBe(first);
    key(input, 'Tab', true);
    expect(input.value).toBe(first);
  });

  it('candidates rebuild when data changes (§3.2)', () => {
    const { input, registry, term } = setup();
    input.value = '!x';
    input.dispatchEvent(new Event('input'));
    expect(term.candidates()).toEqual([]);
    registry.setData({ bangs: [...SEED_BANGS, { key: 'xyz', template: 'https://example.com/?q={q}' }] });
    expect(term.candidates().map((c) => c.value)).toContain('!xyz');
    // and a newly added link becomes a candidate too
    input.value = 'NewT';
    registry.setData({ links: [...flatLinks, { name: 'NewTool', url: 'https://example.com/', desc: '', group: 'g' }] });
    expect(term.candidates().map((c) => c.value)).toContain('NewTool');
  });
});

describe('history navigation', () => {
  it('↑/↓ walk history and restore the draft', async () => {
    const { input, history, term } = setup();
    await history.add('theme dark');
    await history.add('help');
    await term.reloadHistory();
    input.value = 'draft';
    key(input, 'ArrowUp');
    expect(input.value).toBe('help');
    key(input, 'ArrowUp');
    expect(input.value).toBe('theme dark');
    key(input, 'ArrowDown');
    expect(input.value).toBe('help');
    key(input, 'ArrowDown');
    expect(input.value).toBe('draft');
  });
});

describe('/ focus', () => {
  it('pressing / focuses the input when focus is elsewhere', () => {
    const { input } = setup();
    installSlashFocus(input);
    expect(document.activeElement).not.toBe(input);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(input);
  });
});
