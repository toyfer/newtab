import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../src/terminal/registry';
import { TerminalInput } from '../src/terminal/input';
import { MemoryHistoryStore } from '../src/terminal/history';

function setup() {
  document.body.innerHTML = '<div class="term-input-wrap"><div id="ghost"></div><input id="term" /></div>';
  const input = document.getElementById('term') as HTMLInputElement;
  const ghost = document.getElementById('ghost') as HTMLElement;
  const registry = new CommandRegistry();
  registry.registerAll([
    { name: 'help', description: 'ヘルプ', run: () => {} },
    { name: 'hello', description: '挨拶', run: () => {} },
  ]);
  const term = new TerminalInput(input, ghost, {
    registry,
    history: new MemoryHistoryStore(),
    onSubmit: () => {},
  });
  return { input, term };
}

function key(input: HTMLInputElement, keyName: string) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }));
}

describe('completion suggestion panel', () => {
  it('opens for matching input and accepts the active candidate with Tab', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    const panel = document.getElementById('term-completion-panel') as HTMLElement;
    expect(panel.hidden).toBe(false);
    key(input, 'ArrowDown');
    const activeId = input.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    const expected = document.querySelector(`#${activeId} .completion-value`)?.textContent;
    key(input, 'Tab');
    expect(input.value).toBe(expected);
    expect(panel.hidden).toBe(true);
  });

  it('Escape dismisses the panel without changing the input', () => {
    const { input } = setup();
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    key(input, 'Escape');
    expect(document.getElementById('term-completion-panel')?.hasAttribute('hidden')).toBe(true);
    expect(input.value).toBe('he');
  });

  it('does not show or intercept suggestions during IME composition', () => {
    const { input } = setup();
    input.dispatchEvent(new Event('compositionstart'));
    input.value = 'he';
    input.dispatchEvent(new Event('input'));
    expect(document.getElementById('term-completion-panel')?.hasAttribute('hidden')).toBe(true);
    input.dispatchEvent(new Event('compositionend'));
    expect(document.getElementById('term-completion-panel')?.hasAttribute('hidden')).toBe(false);
  });
});
