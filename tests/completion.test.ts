// Context-aware argument completion (job newtab-completion-unzip,
// 2026-12-13): CommandDef.complete providers + registry.matchInput +
// token-scoped ghost/Tab behaviour in TerminalInput. Command-position
// completion is covered by input.test.ts and must stay unchanged.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CommandRegistry, discoverCommands, splitCurrentToken } from '../src/terminal/registry';
import { TerminalInput } from '../src/terminal/input';
import { TerminalOutput } from '../src/terminal/output';
import { MemoryHistoryStore } from '../src/terminal/history';
import { SEED_BANGS } from '../src/storage/db';
import type { CommandDef, FlatLink } from '../src/terminal/types';

const flatLinks: FlatLink[] = [
  { name: 'GitHub', url: 'https://github.com/', desc: 'repos', group: 'g' },
  { name: 'Gmail', url: 'https://mail.google.com/', desc: 'mail', group: 'g' },
];
const FILES = ['arc.zip', 'budget.csv', 'notes.txt'];

function setup() {
  document.body.innerHTML = '<div id="ghost"></div><input id="term" type="text" />';
  const input = document.getElementById('term') as HTMLInputElement;
  const ghost = document.getElementById('ghost') as HTMLElement;
  const registry = new CommandRegistry();
  registry.registerAll(discoverCommands());
  registry.setData({ bangs: SEED_BANGS, links: flatLinks, files: FILES });
  const history = new MemoryHistoryStore();
  const term = new TerminalInput(input, ghost, { registry, history, onSubmit: () => {} });
  return { input, registry, term };
}

function key(input: HTMLInputElement, k: string, shift = false) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
}
const values = (term: TerminalInput) => term.candidates().map((c) => c.value);

describe('splitCurrentToken', () => {
  it('splits command position, argument position and trailing space', () => {
    expect(splitCurrentToken('th')).toEqual({ base: '', partial: 'th', completed: [] });
    expect(splitCurrentToken('theme a')).toEqual({ base: 'theme ', partial: 'a', completed: ['theme'] });
    expect(splitCurrentToken('theme ')).toEqual({ base: 'theme ', partial: '', completed: ['theme'] });
    expect(splitCurrentToken('csv check bu')).toEqual({ base: 'csv check ', partial: 'bu', completed: ['csv', 'check'] });
    expect(splitCurrentToken('')).toEqual({ base: '', partial: '', completed: [] });
  });
});

describe('argument completion providers', () => {
  it('theme: legacy modes + preset ids', () => {
    const { input, term } = setup();
    input.value = 'theme ';
    expect(values(term)).toEqual(expect.arrayContaining(['light', 'dark', 'system', 'ayu', 'ayu-mirage', 'github', 'vscode']));
    input.value = 'theme a';
    expect(values(term)).toEqual(['ayu', 'ayu-mirage']);
  });

  it('font: font ids', () => {
    const { input, term } = setup();
    input.value = 'font j';
    expect(values(term)).toEqual(['jetbrains']);
    input.value = 'font ';
    expect(values(term)).toEqual(expect.arrayContaining(['default', 'mplus1code', 'noto-mono-cjk', 'biz-udgothic']));
  });

  it('file names for rm / zip / unzip, with zip list subcommand position', () => {
    const { input, term } = setup();
    input.value = 'rm bu';
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'zip ';
    expect(values(term)).toEqual(expect.arrayContaining(['list', 'arc.zip']));
    input.value = 'zip list ar';
    expect(values(term)).toEqual(['arc.zip']);
    input.value = 'unzip ar';
    expect(values(term)).toEqual(['arc.zip']);
  });

  it('load offers --temp (and only once)', () => {
    const { input, term } = setup();
    input.value = 'load ';
    expect(values(term)).toEqual(['--temp']);
    input.value = 'load --t';
    expect(values(term)).toEqual(['--temp']);
    input.value = 'load --temp ';
    expect(values(term)).toEqual([]);
  });

  it('open: bookmark link names', () => {
    const { input, term } = setup();
    input.value = 'open Gi';
    expect(values(term)).toEqual(['GitHub']);
  });

  it('P3 file positions: csv subcommands and data arg, hash algo, diff, json', () => {
    const { input, term } = setup();
    input.value = 'csv bu';
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'csv check bu';
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'csv sum amount bu'; // column position skipped, data position completes files
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'csv sum bu';
    expect(values(term)).toEqual([]);
    input.value = 'hash sha256 bu';
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'hash s';
    expect(values(term)).toEqual(expect.arrayContaining(['sha1', 'sha256', 'sha384', 'sha512']));
    input.value = 'diff notes.txt bu';
    expect(values(term)).toEqual(['budget.csv']);
    input.value = 'json compare bu';
    expect(values(term)).toEqual(['budget.csv']);
  });

  it('ucmd: subcommands, then user-command names for rm/edit', () => {
    const { input, registry, term } = setup();
    const greet: CommandDef = {
      name: 'greet', description: 'hi', userDefined: true, run: () => {},
    };
    registry.register(greet);
    input.value = 'ucmd ';
    expect(values(term)).toEqual(expect.arrayContaining(['list', 'rm', 'edit']));
    input.value = 'ucmd rm gr';
    expect(values(term)).toEqual(['greet']);
    input.value = 'ucmd list gr';
    expect(values(term)).toEqual([]);
  });

  it('a file loaded moments ago is completable in the follow-up command (registry data refresh)', () => {
    const { input, registry, term } = setup();
    input.value = 'csv check fr';
    expect(values(term)).toEqual([]);
    // main.ts refreshes registry file data on `newtab:files-changed`.
    registry.setData({ files: [...FILES, 'fresh.csv'] });
    expect(values(term)).toEqual(['fresh.csv']);
  });

  it('commands without a provider complete nothing in argument position', () => {
    const { input, term } = setup();
    input.value = 'js th';
    expect(values(term)).toEqual([]);
  });
});

describe('token-scoped ghost / Tab behaviour', () => {
  it('ghost shows the full line with the argument completed; → accepts only the token', () => {
    const { input, term } = setup();
    input.value = 'rm bu';
    input.dispatchEvent(new Event('input'));
    expect(term.ghostText()).toBe('rm budget.csv');
    input.setSelectionRange(5, 5);
    key(input, 'ArrowRight');
    expect(input.value).toBe('rm budget.csv');
  });

  it('Tab cycles argument candidates, preserving the command prefix', () => {
    const { input } = setup();
    input.value = 'theme ';
    input.dispatchEvent(new Event('input'));
    key(input, 'Tab');
    expect(input.value.startsWith('theme ')).toBe(true);
    const first = input.value;
    key(input, 'Tab');
    expect(input.value.startsWith('theme ')).toBe(true);
    expect(input.value).not.toBe(first);
    key(input, 'Tab', true);
    expect(input.value).toBe(first);
  });

  it('command-position completion is unchanged', () => {
    const { input, term } = setup();
    input.value = 'th';
    input.dispatchEvent(new Event('input'));
    expect(term.ghostText()).toBe('theme');
  });
});

describe('new-tab outbound navigation (addendum D3)', () => {
  it('panel link cards open in a new tab', () => {
    document.body.innerHTML = '<div id="log"></div><div id="panels"></div>';
    const out = new TerminalOutput(
      document.getElementById('log') as HTMLElement,
      document.getElementById('panels') as HTMLElement,
    );
    out.showPanel({ title: 't', links: [{ name: 'GitHub', url: 'https://github.com/' }] });
    const a = document.querySelector('#panels a') as HTMLAnchorElement;
    expect(a.target).toBe('_blank');
    expect(a.rel).toContain('noopener');
  });

  it('the single programmatic openUrl funnel and the links widget use new-tab navigation', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("window.open(url, '_blank', 'noopener')");
    expect(main).not.toContain('location.href = url');
    const links = readFileSync('src/widgets/links.ts', 'utf8');
    expect(links).toContain("a.target = '_blank'");
  });
});
