// dispatch.ts — the fallback chain (job charter order; DESIGN.md §3.2
// lists bang before URL — the charter for P2 specifies URL before bang,
// and this implementation follows the charter):
//   1. registered command (exact name/alias match)
//   2. URL (the input itself is a URL → open it)
//   3. bang / search shortcut (P1 bang data; {q} substitution,
//      no template query = open the tool)
//   4. bookmark/link prefix filter (present candidates; Enter opens)
//   5. default search engine (Google, changeable in settings)

import { parse } from './parser';
import { routeResult } from './output';
import type { CommandContext, FlatLink, OutputSink } from './types';
import type { CommandRegistry } from './registry';

export type DispatchKind = 'empty' | 'command' | 'url' | 'bang' | 'links' | 'link-open' | 'search';

export interface DispatchOutcome {
  kind: DispatchKind;
  url?: string;
  command?: string;
  matches?: FlatLink[];
}

export interface DispatcherDeps {
  registry: CommandRegistry;
  bangs: Map<string, string>;
  links: FlatLink[];
  /** Default search URL template containing {q}. */
  searchTemplate: string;
  openUrl(url: string): void;
  output: OutputSink;
  makeContext(): CommandContext;
}

export { isUrlLike, toAbsoluteUrl } from './url';
import { isUrlLike, toAbsoluteUrl } from './url';

export class Dispatcher {
  /** Links presented by the previous stage-4 hit; Enter on the same
      input opens the first candidate. */
  private pendingLinks: { input: string; matches: FlatLink[] } | null = null;

  constructor(private deps: DispatcherDeps) {}

  update(partial: Partial<DispatcherDeps>): void {
    this.deps = { ...this.deps, ...partial };
  }

  async dispatch(raw: string): Promise<DispatchOutcome> {
    const { registry, output } = this.deps;
    const input = raw.trim();
    if (!input) return { kind: 'empty' };

    // Stage 4 continuation: same input submitted again → open first link.
    if (this.pendingLinks && this.pendingLinks.input === input) {
      const first = this.pendingLinks.matches[0];
      this.pendingLinks = null;
      this.deps.openUrl(first.url);
      return { kind: 'link-open', url: first.url, matches: [first] };
    }
    this.pendingLinks = null;

    const parsed = parse(input);

    // 1. Registered command (exact name/alias).
    const cmd = registry.find(parsed.head);
    if (cmd) {
      try {
        const result = await cmd.run(this.deps.makeContext(), parsed.args);
        routeResult(output, result);
      } catch (err) {
        output.print(`error: ${cmd.name}: ${err instanceof Error ? err.message : '不明なエラー'}`);
      }
      return { kind: 'command', command: cmd.name };
    }

    // 2. URL.
    if (isUrlLike(input)) {
      const url = toAbsoluteUrl(input);
      this.deps.openUrl(url);
      return { kind: 'url', url };
    }

    // 3. bang / search shortcut.
    const bangMatch = /^!(\S+)\s*([\s\S]*)$/.exec(input);
    if (bangMatch) {
      const template = this.deps.bangs.get(bangMatch[1].toLowerCase());
      if (template !== undefined) {
        const url = template.includes('{q}')
          ? template.replace('{q}', encodeURIComponent(bangMatch[2]))
          : template;
        this.deps.openUrl(url);
        return { kind: 'bang', url };
      }
    }

    // 4. Bookmark/link prefix filter.
    const q = input.toLowerCase();
    const matches = this.deps.links.filter((l) => l.name.toLowerCase().startsWith(q));
    if (matches.length > 0) {
      if (matches.length === 1) {
        this.deps.openUrl(matches[0].url);
        return { kind: 'link-open', url: matches[0].url, matches };
      }
      this.pendingLinks = { input, matches };
      output.showPanel({
        title: `links — ${matches.length} 件（Enter でもう一度送ると先頭を開きます）`,
        links: matches.map((m) => ({ name: m.name, url: m.url, desc: m.desc })),
      });
      return { kind: 'links', matches };
    }

    // 5. Default search engine.
    const url = this.deps.searchTemplate.includes('{q}')
      ? this.deps.searchTemplate.replace('{q}', encodeURIComponent(input))
      : `${this.deps.searchTemplate}${encodeURIComponent(input)}`;
    this.deps.openUrl(url);
    return { kind: 'search', url };
  }
}
