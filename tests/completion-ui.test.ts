import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/terminal/registry';
import { TerminalInput } from '../src/terminal/input';
import { MemoryHistoryStore } from '../src/terminal/history';
import type { CommandDef } from '../src/terminal/types';

function setup(defs: CommandDef[] = [
  { name: 'help', description: 'ヘルプ', run: () => {} },
  { name: 'hello', description: '挨拶', run: () => {} },
]) {
  document.body.innerHTML = '<div class="term-input-wrap"><div id="ghost"></div><input id="term" /></div>';
  const input = document.getElementById('term') as HTMLInputElement;
  const ghost = document.getElementById('ghost') as HTMLElement;
  const registry = new CommandRegistry();
  registry.registerAll(defs);
  const history = new MemoryHistoryStore();
  const term = new TerminalInput(input, ghost, { registry, history, onSubmit: () => {} });
  return { input, ghost, registry, history, term };
}

function key(input: HTMLInputElement, keyName: string, shift = false) {
  const event = new KeyboardEvent('keydown', { key: keyName, shiftKey: shift, bubbles: true, cancelable: true });
  input.dispatchEvent(event);
  return event;
}

function panel(): HTMLElement {
  return document.querySelector('.completion-panel') as HTMLElement;
}

describe('completion suggestion panel', () => {
  it('opens for matching input and Tab cycles the ranked suggestions', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    key(input, 'Tab');
    const selected = input.value;
    expect(['hello', 'help']).toContain(selected);
    expect(input.getAttribute('aria-activedescendant')).toContain('-option-');
    expect(document.getElementById(input.getAttribute('aria-activedescendant')!)?.getAttribute('role')).toBe('option');
    expect(panel().hidden).toBe(false);
  });

  it('Shift+Tab cycles backward instead of accepting the selected candidate', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    key(input, 'Tab');
    const first = input.value;
    key(input, 'Tab', true);
    expect(input.value).not.toBe(first);
    expect(['hello', 'help']).toContain(input.value);
    expect(panel().hidden).toBe(false);
  });

  it('keeps ArrowUp and ArrowDown for history while suggestions are visible', async () => {
    const { input, history, term } = setup();
    await history.add('help');
    await term.reloadHistory();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    key(input, 'ArrowUp');
    expect(input.value).toBe('help');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('Escape dismisses the panel without changing the input', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    key(input, 'Escape');
    expect(panel().hidden).toBe(true);
    expect(input.value).toBe('he');
  });

  it('hides an open panel during IME composition and refreshes after compositionend', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    input.dispatchEvent(new Event('compositionstart'));
    expect(panel().hidden).toBe(true);
    const arrow = key(input, 'ArrowUp');
    expect(arrow.defaultPrevented).toBe(false);
    input.dispatchEvent(new Event('compositionend'));
    expect(panel().hidden).toBe(false);
  });

  it('escapes spaces in Ghost Text so the preview matches the accepted token', () => {
    const { input, term } = setup([
      { name: 'rm', description: 'remove', complete: () => ['report 2026.csv'], run: () => {} },
    ]);
    input.value = 'rm rep';
    input.dispatchEvent(new Event('input'));
    expect(term.ghostText()).toBe('rm report\\ 2026.csv');
  });

  it('Tab reaches fuzzy-only candidates such as hsh -> hash', () => {
    const { input } = setup([
      { name: 'hash', description: 'ハッシュ', run: () => {} },
    ]);
    input.value = 'hsh';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    key(input, 'Tab');
    expect(input.value).toBe('hash');
  });

  it('shows context candidates for an empty argument token', () => {
    const { input } = setup([
      { name: 'choose', description: '選択', complete: () => ['alpha', 'beta'], run: () => {} },
    ]);
    input.value = 'choose ';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    expect(panel().querySelectorAll('[role="option"]').length).toBe(2);
  });

  it('clears panel rows and completion state after a suggestion is accepted', () => {
    const { input, ghost } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    panel().querySelector('.completion-item')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(panel().hidden).toBe(true);
    expect(panel().childElementCount).toBe(0);
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    expect(ghost.childElementCount).toBe(0);
  });

  it('clears completion UI on form submission', () => {
    const { input, term } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(panel().hidden).toBe(false);
    term.beforeSubmit();
    input.value = '';
    term.refreshGhost();
    expect(panel().hidden).toBe(true);
    expect(panel().childElementCount).toBe(0);
  });

  it('uses unique listbox IDs for separate terminal instances', () => {
    const first = setup();
    const firstId = first.input.getAttribute('aria-controls');
    const second = setup();
    expect(second.input.getAttribute('aria-controls')).not.toBe(firstId);
  });

  it('calls a completion provider once per input update', () => {
    let calls = 0;
    const { input } = setup([
      { name: 'files', description: 'files', complete: () => { calls++; return ['file1']; }, run: () => {} },
    ]);
    input.value = 'files fi';
    input.dispatchEvent(new Event('input'));
    expect(calls).toBe(1);
  });
});
