// registry.ts — command registry + completion candidate construction
// (DESIGN.md §3.2). Names, aliases, help lines and completion candidates
// are all DERIVED from the registered definitions and the live data
// (bangs / bookmark links / workspace files); nothing is hand-synced.
// The candidate list is rebuilt whenever commands or data change, and
// subscribers (input.ts, hint rendering) are notified.

import type {
  BangDef,
  CommandDef,
  CompletionCandidate,
  CompletionContext,
  FlatLink,
} from './types';
import { tokenize } from './parser';

export interface RegistryData {
  bangs: BangDef[];
  links: FlatLink[];
  files: string[];
}

export class CommandRegistry {
  private commands = new Map<string, CommandDef>();
  private lookup = new Map<string, CommandDef>(); // name + aliases, lowercase
  private data: RegistryData = { bangs: [], links: [], files: [] };
  private candidates: CompletionCandidate[] = [];
  private listeners = new Set<() => void>();

  register(def: CommandDef): void {
    this.commands.set(def.name.toLowerCase(), def);
    this.lookup.set(def.name.toLowerCase(), def);
    for (const a of def.aliases ?? []) this.lookup.set(a.toLowerCase(), def);
    this.rebuild();
  }

  registerAll(defs: CommandDef[]): void {
    for (const d of defs) {
      this.commands.set(d.name.toLowerCase(), d);
      this.lookup.set(d.name.toLowerCase(), d);
      for (const a of d.aliases ?? []) this.lookup.set(a.toLowerCase(), d);
    }
    this.rebuild();
  }

  /** Remove a command by name (P5: user commands can be deleted). */
  unregister(name: string): void {
    const key = name.toLowerCase();
    const def = this.commands.get(key);
    if (!def) return;
    this.commands.delete(key);
    this.lookup.delete(key);
    for (const a of def.aliases ?? []) this.lookup.delete(a.toLowerCase());
    this.rebuild();
  }

  /** Exact match on name or alias (fallback chain stage 1). */
  find(nameOrAlias: string): CommandDef | undefined {
    return this.lookup.get(nameOrAlias.toLowerCase());
  }

  all(): CommandDef[] {
    return [...this.commands.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Replace the data-derived part and rebuild candidates (§3.2). */
  setData(data: Partial<RegistryData>): void {
    this.data = { ...this.data, ...data };
    this.rebuild();
  }

  getData(): RegistryData {
    return this.data;
  }

  completions(): CompletionCandidate[] {
    return this.candidates;
  }

  /** Candidates whose value starts with `prefix` (case-insensitive). */
  match(prefix: string): CompletionCandidate[] {
    if (!prefix) return [];
    const p = prefix.toLowerCase();
    return this.candidates.filter((c) => c.value.toLowerCase().startsWith(p) && c.value.length > prefix.length);
  }

  /**
   * Context-aware completion for a whole input line (job
   * newtab-completion-unzip). Returns the raw `base` (everything before
   * the token being completed, including its trailing space) and the
   * candidates for that token. In command position this is the classic
   * flat match; in an argument position the command's own `complete`
   * provider (CommandDef.complete) supplies the candidates, filtered
   * by the current partial token.
   */
  matchInput(value: string): { base: string; candidates: CompletionCandidate[] } {
    return this.collectInputCandidates(value, false);
  }

  /** Full candidate pool for ranked, fuzzy suggestion UI. */
  suggestInput(value: string): { base: string; partial: string; candidates: CompletionCandidate[] } {
    const result = this.collectInputCandidates(value, true);
    const { partial } = splitCurrentToken(value);
    return { ...result, partial };
  }

  private collectInputCandidates(value: string, includeFuzzy: boolean): { base: string; candidates: CompletionCandidate[] } {
    const { base, partial, completed } = splitCurrentToken(value);
    if (completed.length === 0) {
      if (!partial) {
        return { base, candidates: includeFuzzy && value.trim() ? this.candidates : [] };
      }
      const p = partial.normalize('NFKC').toLocaleLowerCase();
      const pool = this.candidates.filter((c) => c.value.normalize('NFKC').toLocaleLowerCase() !== p);
      return { base, candidates: includeFuzzy ? pool : this.match(partial) };
    }
    const def = this.find(completed[0]);
    if (!def?.complete) return { base, candidates: [] };
    const ctx: CompletionContext = {
      args: completed.slice(1),
      argIndex: completed.length - 1,
      partial,
      data: this.data,
      commands: this.all(),
    };
    let provided: (CompletionCandidate | string)[];
    try {
      provided = def.complete(ctx) ?? [];
    } catch {
      return { base, candidates: [] };
    }
    const p = partial.toLowerCase();
    const out: CompletionCandidate[] = [];
    for (const c of provided) {
      const cand: CompletionCandidate = typeof c === 'string'
        ? { value: c, kind: 'arg', label: c }
        : c;
      const normalizedValue = cand.value.normalize('NFKC').toLocaleLowerCase();
      const normalizedPartial = partial.normalize('NFKC').toLocaleLowerCase();
      if (!includeFuzzy && !normalizedValue.startsWith(normalizedPartial)) continue;
      // Keep shorter values when fuzzy matching can hit their label or
      // keywords; only suppress a candidate when its value is already exact.
      if (normalizedPartial && normalizedValue === normalizedPartial) continue;
      out.push({ ...cand, keywords: cand.keywords ?? def.completion?.keywords, priority: cand.priority ?? def.completion?.priority });
    }
    return { base, candidates: out };
  }

  helpLines(): string[] {
    return this.all().map((d) => {
      const alias = d.aliases?.length ? ` (${d.aliases.join(', ')})` : '';
      const usage = d.usage ? ` — ${d.usage}` : '';
      const mark = d.userDefined ? ' [user]' : '';
      return `${d.name}${alias}${mark}: ${d.description}${usage}`;
    });
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private rebuild(): void {
    const out: CompletionCandidate[] = [];
    for (const d of this.commands.values()) {
      const label = d.userDefined ? `[user] ${d.description}` : d.description;
      out.push({ value: d.name, kind: 'command', label, keywords: d.completion?.keywords, priority: d.completion?.priority });
      for (const a of d.aliases ?? []) out.push({ value: a, kind: 'command', label, keywords: d.completion?.keywords, priority: d.completion?.priority });
    }
    for (const b of this.data.bangs) {
      out.push({ value: `!${b.key}`, kind: 'bang', label: `!${b.key}` });
    }
    for (const l of this.data.links) {
      out.push({ value: l.name, kind: 'link', label: l.name });
    }
    for (const f of this.data.files) {
      out.push({ value: f, kind: 'file', label: f });
    }
    this.candidates = out;
    for (const fn of this.listeners) fn();
  }
}

/**
 * Auto-discovery: every module under src/commands/ that default-exports a
 * CommandDef is registered without touching this file or main.ts
 * (DESIGN.md §3.1: adding a module must not require editing the core).
 */
export function discoverCommands(): CommandDef[] {
  const mods = import.meta.glob('../commands/*.ts', { eager: true });
  const defs: CommandDef[] = [];
  for (const mod of Object.values(mods)) {
    const d = (mod as { default?: unknown }).default;
    if (d && typeof d === 'object' && 'name' in d && 'run' in d) {
      defs.push(d as CommandDef);
    }
  }
  return defs.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Split a raw input line into the tokens already completed, the raw
 * base before the current token, and the current token's unquoted
 * partial text. Mirrors parser.ts quoting/escaping: the current token
 * starts at the last token-start position a parser-style scan finds;
 * a line ending in unquoted whitespace starts a fresh empty token.
 */
export function splitCurrentToken(value: string): {
  base: string;
  partial: string;
  completed: string[];
} {
  let quote: "'" | '"' | null = null;
  let tokenStart = -1; // raw index where the current token began
  let inToken = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      else if (ch === '\\' && value[i + 1] === "'") i++;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === '\\' && i + 1 < value.length) i++;
      continue;
    }
    if (ch === '\\' && i + 1 < value.length) {
      if (!inToken) { tokenStart = i; inToken = true; }
      i++;
    } else if (ch === "'" || ch === '"') {
      if (!inToken) { tokenStart = i; inToken = true; }
      quote = ch;
    } else if (/\s/.test(ch)) {
      inToken = false;
      tokenStart = -1;
    } else if (!inToken) {
      tokenStart = i;
      inToken = true;
    }
  }
  const tokens = tokenize(value);
  if (!inToken) {
    // Ends with unquoted whitespace (or is empty): a fresh token.
    return { base: value, partial: '', completed: tokens };
  }
  const rawPartial = value.slice(tokenStart);
  return {
    base: value.slice(0, tokenStart),
    partial: tokenize(rawPartial)[0] ?? '',
    completed: tokens.slice(0, -1),
  };
}
