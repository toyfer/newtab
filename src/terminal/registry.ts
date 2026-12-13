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
  FlatLink,
} from './types';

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
      out.push({ value: d.name, kind: 'command', label });
      for (const a of d.aliases ?? []) out.push({ value: a, kind: 'command', label });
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
