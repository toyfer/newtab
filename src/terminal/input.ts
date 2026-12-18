// input.ts — terminal input field (DESIGN.md §3.2 / §5-P2).
// Ghost text shows strict prefix matches; Tab / Shift+Tab cycle ranked
// candidates. ↑/↓ remain history navigation for the terminal's existing
// muscle memory. The suggestion list can also be accepted with the pointer.

import type { CompletionCandidate, HistoryLike } from './types';
import { escapeToken } from './parser';
import { rankCompletions, type RankedCompletion } from './completion';
import type { CommandRegistry } from './registry';

export interface TerminalInputOptions {
  registry: CommandRegistry;
  history: HistoryLike & { chronological(): Promise<string[]> };
  onSubmit(input: string): void | Promise<void>;
}

let nextPanelId = 0;

export class TerminalInput {
  private cycleList: CompletionCandidate[] = [];
  private cycleIndex = -1;
  /** Input text before the current token when cycling started. */
  private cycleBase = '';
  private historyItems: string[] = [];
  private historyIndex: number | null = null;
  private draft = '';
  private suggestionItems: RankedCompletion[] = [];
  private suggestionIndex = -1;
  private suggestionPanel: HTMLElement;
  private composing = false;
  private currentBase = '';
  private strictCandidates: CompletionCandidate[] = [];
  private currentPartial = '';
  private cachedInputValue = '';

  constructor(
    private inputEl: HTMLInputElement,
    private ghostEl: HTMLElement,
    private opts: TerminalInputOptions,
  ) {
    this.suggestionPanel = document.createElement('div');
    this.suggestionPanel.className = 'completion-panel';
    this.suggestionPanel.id = 'term-completion-panel-' + (++nextPanelId);
    this.suggestionPanel.hidden = true;
    this.suggestionPanel.setAttribute('role', 'listbox');
    (inputEl.parentElement ?? inputEl).append(this.suggestionPanel);
    inputEl.setAttribute('role', 'combobox');
    inputEl.setAttribute('aria-haspopup', 'listbox');
    inputEl.setAttribute('aria-controls', this.suggestionPanel.id);
    inputEl.setAttribute('aria-autocomplete', 'list');
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.addEventListener('compositionstart', () => {
      this.composing = true;
      this.clearCompletionState();
      this.ghostEl.replaceChildren();
    });
    inputEl.addEventListener('compositionend', () => {
      this.composing = false;
      this.refreshCompletionState();
    });
    inputEl.addEventListener('input', () => {
      if (this.composing) return;
      this.refreshCompletionState();
    });
    inputEl.addEventListener('keydown', (e) => this.onKeyDown(e));
    void this.reloadHistory();
    opts.registry.onChange(() => {
      if (!this.composing) this.refreshCompletionState();
    });
  }

  async reloadHistory(): Promise<void> {
    try {
      this.historyItems = await this.opts.history.chronological();
    } catch {
      this.historyItems = [];
    }
    this.historyIndex = null;
  }

  /** Strict prefix candidates used by Ghost Text and exposed to callers. */
  candidates(): CompletionCandidate[] {
    // Keep the public query method compatible with callers that update the
    // input value directly instead of dispatching an input event.
    if (!this.composing && this.cachedInputValue !== this.inputEl.value) {
      this.refreshCompletionState();
    }
    if (!this.inputEl.value) return [];
    return this.currentPartial ? this.strictCandidates : this.suggestionItems;
  }

  /** Full input text with the ghost candidate in place, or ''. */
  ghostText(): string {
    const candidate = this.cycleIndex >= 0
      ? this.cycleList[this.cycleIndex]
      : this.strictCandidates[0];
    if (!candidate) return '';
    const base = this.cycleIndex >= 0 ? this.cycleBase : this.currentBase;
    const full = base + escapeToken(candidate.value);
    if (this.cycleIndex >= 0) return full;
    return full.toLocaleLowerCase().startsWith(this.inputEl.value.toLocaleLowerCase()) ? full : '';
  }

  refreshGhost(): void {
    const ghost = this.ghostText();
    const value = this.inputEl.value;
    this.ghostEl.replaceChildren();
    if (ghost && ghost.length > value.length && ghost.toLocaleLowerCase().startsWith(value.toLocaleLowerCase())) {
      const typed = document.createElement('span');
      typed.className = 'ghost-typed';
      typed.textContent = value;
      const rest = document.createElement('span');
      rest.className = 'ghost-rest';
      rest.textContent = ghost.slice(value.length);
      this.ghostEl.append(typed, rest);
    }
  }

  /** Accept the current Ghost Text candidate (→ key). */
  acceptGhost(): void {
    const candidate = this.cycleIndex >= 0
      ? this.cycleList[this.cycleIndex]
      : this.strictCandidates[0];
    if (!candidate) return;
    const base = this.cycleIndex >= 0 ? this.cycleBase : this.currentBase;
    this.inputEl.value = base + escapeToken(candidate.value);
    this.inputEl.setSelectionRange(this.inputEl.value.length, this.inputEl.value.length);
    this.clearCompletionState();
    this.refreshGhost();
  }

  /** Cycle the ranked candidate snapshot without re-running providers. */
  cycle(dir: 1 | -1): void {
    if (this.cycleIndex < 0) {
      if (this.suggestionItems.length === 0) return;
      this.cycleList = this.suggestionItems;
      this.cycleBase = this.currentBase;
      this.cycleIndex = dir === 1 ? 0 : this.cycleList.length - 1;
    } else {
      this.cycleIndex = (this.cycleIndex + dir + this.cycleList.length) % this.cycleList.length;
    }
    this.inputEl.value = this.cycleBase + escapeToken(this.cycleList[this.cycleIndex].value);
    this.inputEl.setSelectionRange(this.inputEl.value.length, this.inputEl.value.length);
    this.suggestionIndex = this.cycleIndex;
    this.renderSuggestions();
    this.refreshGhost();
  }

  private refreshCompletionState(): void {
    const { base, partial, candidates } = this.opts.registry.suggestInput(this.inputEl.value);
    this.cachedInputValue = this.inputEl.value;
    this.currentBase = base;
    this.currentPartial = partial;
    this.strictCandidates = partial
      ? candidates.filter((candidate) => {
          const value = candidate.value.normalize('NFKC').toLocaleLowerCase();
          const prefix = partial.normalize('NFKC').toLocaleLowerCase();
          return value.startsWith(prefix) && value !== prefix;
        })
      : [];
    this.suggestionItems = rankCompletions(candidates, partial, 8);
    this.cycleList = [];
    this.cycleIndex = -1;
    this.suggestionIndex = -1;
    this.renderSuggestions();
    this.refreshGhost();
  }

  private renderSuggestions(): void {
    const items = this.suggestionItems;
    this.suggestionPanel.replaceChildren();
    if (this.composing || !this.inputEl.value.trim() || items.length === 0) {
      this.suggestionPanel.hidden = true;
      this.inputEl.setAttribute('aria-expanded', 'false');
      this.inputEl.removeAttribute('aria-activedescendant');
      return;
    }
    const fragment = document.createDocumentFragment();
    items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'completion-item';
      row.id = this.suggestionPanel.id + '-option-' + index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(index === this.suggestionIndex));
      if (index === this.suggestionIndex) row.classList.add('is-active');
      const value = document.createElement('span');
      value.className = 'completion-value';
      value.textContent = item.value;
      const meta = document.createElement('span');
      meta.className = 'completion-meta';
      meta.textContent = item.kind.toUpperCase() + (item.label && item.label !== item.value ? ' · ' + item.label : '');
      row.append(value, meta);
      row.addEventListener('mousedown', (event) => event.preventDefault());
      row.addEventListener('click', () => this.acceptSuggestion(index));
      fragment.append(row);
    });
    this.suggestionPanel.append(fragment);
    this.suggestionPanel.hidden = false;
    this.inputEl.setAttribute('aria-expanded', 'true');
    if (this.suggestionIndex >= 0) {
      this.inputEl.setAttribute('aria-activedescendant', this.suggestionPanel.id + '-option-' + this.suggestionIndex);
    } else {
      this.inputEl.removeAttribute('aria-activedescendant');
    }
  }

  private acceptSuggestion(index: number): void {
    const item = this.suggestionItems[index];
    if (!item) return;
    this.inputEl.value = this.currentBase + escapeToken(item.value);
    this.inputEl.setSelectionRange(this.inputEl.value.length, this.inputEl.value.length);
    this.clearCompletionState();
    this.refreshGhost();
    // Preserve the input event for any other consumers of the terminal field.
    this.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    this.clearCompletionState();
  }

  private hideSuggestions(): void {
    this.suggestionPanel.hidden = true;
    this.suggestionPanel.replaceChildren();
    this.inputEl.setAttribute('aria-expanded', 'false');
    this.inputEl.removeAttribute('aria-activedescendant');
    this.suggestionIndex = -1;
  }

  private clearCompletionState(): void {
    this.hideSuggestions();
    this.suggestionItems = [];
    this.strictCandidates = [];
    this.cycleList = [];
    this.cycleIndex = -1;
    this.currentBase = '';
    this.currentPartial = '';
    this.cachedInputValue = this.inputEl.value;
    this.ghostEl.replaceChildren();
  }

  private navigateHistory(dir: 1 | -1): void {
    if (this.historyItems.length === 0) return;
    if (this.historyIndex === null) {
      if (dir === 1) return;
      this.draft = this.inputEl.value;
      this.historyIndex = this.historyItems.length - 1;
    } else {
      this.historyIndex += dir;
    }
    if (this.historyIndex < 0) this.historyIndex = 0;
    if (this.historyIndex >= this.historyItems.length) {
      this.historyIndex = null;
      this.inputEl.value = this.draft;
    } else {
      this.inputEl.value = this.historyItems[this.historyIndex];
    }
    this.refreshCompletionState();
  }

  /** Clear transient completion state when a command is submitted. */
  beforeSubmit(): void {
    this.clearCompletionState();
    this.ghostEl.replaceChildren();
    this.historyIndex = null;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.composing || e.isComposing) return;
    if (e.key === 'Escape' && !this.suggestionPanel.hidden) {
      e.preventDefault();
      this.hideSuggestions();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.cycle(e.shiftKey ? -1 : 1);
    } else if (e.key === 'ArrowRight') {
      const ghost = this.ghostText();
      const atEnd = this.inputEl.selectionStart === this.inputEl.value.length;
      if (ghost && atEnd && ghost !== this.inputEl.value) {
        e.preventDefault();
        this.acceptGhost();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.navigateHistory(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.navigateHistory(1);
    } else if (e.key === 'Enter') {
      this.beforeSubmit();
    }
  }

  async afterSubmit(): Promise<void> {
    await this.reloadHistory();
    this.refreshCompletionState();
  }
}

/** '/' focuses the terminal input (inherited muscle memory, §5-P2). */
export function installSlashFocus(inputEl: HTMLInputElement): () => void {
  const handler = (e: KeyboardEvent) => {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement;
    if (active === inputEl) return;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) return;
    e.preventDefault();
    inputEl.focus();
  };
  document.addEventListener('keydown', handler);
  return () => document.removeEventListener('keydown', handler);
}
