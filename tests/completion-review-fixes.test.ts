import { describe, expect, it } from 'vitest';
import { escapeToken, tokenize } from '../src/terminal/parser';
import { CommandRegistry } from '../src/terminal/registry';
import { TerminalInput } from '../src/terminal/input';
import { MemoryHistoryStore } from '../src/terminal/history';

describe('completion review fixes', () => {
  it('escapes whitespace, quotes and backslashes into one parser token', () => {
    const filename = 'report 2026' + String.fromCharCode(92) + "draft\"final'.csv";
    expect(tokenize('rm ' + escapeToken(filename))).toEqual(['rm', filename]);
  });

  it('keeps short candidates when fuzzy matching their metadata', () => {
    const registry = new CommandRegistry();
    registry.register({
      name: 'probe',
      description: 'test',
      complete: () => [{ value: 'x', kind: 'arg', label: 'short item', keywords: ['longneedle'] }],
      run: () => {},
    });
    expect(registry.suggestInput('probe longneedle').candidates.map((item) => item.value)).toContain('x');
  });

  it('inserts a filename with spaces as one escaped argument and exposes combobox semantics', () => {
    document.body.innerHTML = '<div class="term-input-wrap"><div id="ghost"></div><input id="term" /></div>';
    const input = document.getElementById('term') as HTMLInputElement;
    const ghost = document.getElementById('ghost') as HTMLElement;
    const registry = new CommandRegistry();
    registry.register({
      name: 'rm',
      description: 'remove file',
      complete: () => [{ value: 'report 2026.csv', kind: 'file', label: 'report 2026.csv' }],
      run: () => {},
    });
    new TerminalInput(input, ghost, {
      registry,
      history: new MemoryHistoryStore(),
      onSubmit: () => {},
    });

    input.value = 'rm rep';
    input.dispatchEvent(new Event('input'));
    const panel = document.getElementById('term-completion-panel');
    expect(panel?.getAttribute('role')).toBe('listbox');
    expect(panel?.firstElementChild?.getAttribute('role')).toBe('option');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const activeId = input.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    expect(document.getElementById(activeId!)?.getAttribute('role')).toBe('option');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));

    const expected = 'rm report' + String.fromCharCode(92) + ' 2026.csv';
    expect(input.value).toBe(expected);
    expect(tokenize(input.value)).toEqual(['rm', 'report 2026.csv']);
    expect(input.getAttribute('role')).toBe('combobox');
  });
});
