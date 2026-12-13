// input.ts — terminal input field (DESIGN.md §3.2 / §5-P2).
// Ghost-text completion: the top candidate is shown faintly behind the
// input; → accepts it, Tab / Shift+Tab cycle candidates (inserting each
// in turn). ↑/↓ navigate history. Candidates come from the registry,
// which rebuilds them whenever commands or data change.

import type { CompletionCandidate, HistoryLike } from './types';
import type { CommandRegistry } from './registry';

export interface TerminalInputOptions {
  registry: CommandRegistry;
  history: HistoryLike & { chronological(): Promise<string[]> };
  onSubmit(input: string): void | Promise<void>;
}

export class TerminalInput {
  private cycleList: CompletionCandidate[] = [];
  private cycleIndex = -1;
  /** Input text before the current token when cycling started. */
  private cycleBase = '';
  private historyItems: string[] = [];
  private historyIndex: number | null = null;
  private draft = '';

  constructor(
    private inputEl: HTMLInputElement,
    private ghostEl: HTMLElement,
    private opts: TerminalInputOptions,
  ) {
    inputEl.addEventListener('input', () => {
      this.cycleIndex = -1;
      this.cycleList = [];
      this.refreshGhost();
    });
    inputEl.addEventListener('keydown', (e) => this.onKeyDown(e));
    void this.reloadHistory();
    opts.registry.onChange(() => this.refreshGhost());
  }

  async reloadHistory(): Promise<void> {
    try {
      this.historyItems = await this.opts.history.chronological();
    } catch {
      this.historyItems = [];
    }
    this.historyIndex = null;
  }

  /** Completion candidates for the token currently being typed —
      command names in command position, context-aware argument
      candidates (registry.matchInput) in argument positions. */
  candidates(): CompletionCandidate[] {
    if (!this.inputEl.value) return [];
    return this.opts.registry.matchInput(this.inputEl.value).candidates;
  }

  /** Raw input text before the current token (kept when a candidate
      is accepted or cycled into place). */
  private completionBase(): string {
    return this.opts.registry.matchInput(this.inputEl.value).base;
  }

  /** Full input text with the ghost candidate in place, or '' . */
  ghostText(): string {
    const c = this.cycleIndex >= 0 ? this.cycleList[this.cycleIndex] : this.candidates()[0];
    if (!c) return '';
    const value = this.inputEl.value;
    const full = this.cycleIndex >= 0
      ? this.cycleBase + c.value
      : this.completionBase() + c.value;
    if (this.cycleIndex >= 0) return full;
    return full.toLowerCase().startsWith(value.toLowerCase()) ? full : '';
  }

  refreshGhost(): void {
    const ghost = this.ghostText();
    const value = this.inputEl.value;
    this.ghostEl.replaceChildren();
    if (ghost && ghost.length > value.length && ghost.toLowerCase().startsWith(value.toLowerCase())) {
      const typed = document.createElement('span');
      typed.className = 'ghost-typed';
      typed.textContent = value;
      const rest = document.createElement('span');
      rest.className = 'ghost-rest';
      rest.textContent = ghost.slice(value.length);
      this.ghostEl.append(typed, rest);
    }
  }

  /** Accept the ghost candidate (→ key). */
  acceptGhost(): void {
    const c = this.cycleIndex >= 0 ? this.cycleList[this.cycleIndex] : this.candidates()[0];
    if (!c) return;
    this.inputEl.value = (this.cycleIndex >= 0 ? this.cycleBase : this.completionBase()) + c.value;
    this.cycleIndex = -1;
    this.cycleList = [];
    this.refreshGhost();
  }

  /** Cycle candidates with Tab / Shift+Tab, inserting each in turn.
      Only the current token is replaced; everything before it (the
      cycle base: command + earlier args) is preserved. */
  cycle(dir: 1 | -1): void {
    if (this.cycleIndex < 0) {
      const list = this.candidates();
      if (list.length === 0) return;
      this.cycleList = list;
      this.cycleBase = this.completionBase();
      this.cycleIndex = dir === 1 ? 0 : list.length - 1;
    } else {
      this.cycleIndex = (this.cycleIndex + dir + this.cycleList.length) % this.cycleList.length;
    }
    this.inputEl.value = this.cycleBase + this.cycleList[this.cycleIndex].value;
    this.refreshGhost();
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
    this.cycleIndex = -1;
    this.cycleList = [];
    this.refreshGhost();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Tab') {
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
      this.cycleIndex = -1;
      this.cycleList = [];
      this.historyIndex = null;
    }
  }

  async afterSubmit(): Promise<void> {
    await this.reloadHistory();
    this.refreshGhost();
  }
}

/** `/` focuses the terminal input (inherited muscle memory, §5-P2). */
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
