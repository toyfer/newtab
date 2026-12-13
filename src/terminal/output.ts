// output.ts — terminal output foundation (DESIGN.md §3.2 / §5-P2).
// A command result of {text} is printed to the terminal log; {panel: …}
// is rendered as a panel/card. This is the connection point P3+ commands
// use — they return values, output.ts routes them. All rendering uses
// createElement/textContent; no data-derived innerHTML (§3.0).

import type { OutputSink, PanelPayload } from './types';

export class TerminalOutput implements OutputSink {
  constructor(
    private logEl: HTMLElement,
    private panelEl: HTMLElement,
  ) {}

  /** Echo a submitted input line into the log. */
  echo(input: string): void {
    const line = document.createElement('div');
    line.className = 'term-echo';
    const prompt = document.createElement('span');
    prompt.className = 'term-echo-prompt';
    prompt.textContent = '$ ';
    line.append(prompt, document.createTextNode(input));
    this.logEl.append(line);
    this.scroll();
  }

  print(text: string): void {
    for (const part of String(text).split('\n')) {
      const line = document.createElement('div');
      line.className = 'term-line';
      line.textContent = part;
      this.logEl.append(line);
    }
    this.scroll();
  }

  showPanel(panel: PanelPayload): void {
    const section = document.createElement('section');
    section.className = 'panel term-panel';
    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = panel.title;
    section.append(title);
    for (const text of panel.lines ?? []) {
      const p = document.createElement('p');
      p.className = 'term-panel-line';
      p.textContent = text;
      section.append(p);
    }
    if (panel.links?.length) {
      const grid = document.createElement('div');
      grid.className = 'link-grid';
      for (const link of panel.links) {
        const a = document.createElement('a');
        a.className = 'link-card';
        a.href = link.url;
        a.target = '_blank';
        a.rel = 'noopener';
        const name = document.createElement('span');
        name.className = 'link-name';
        name.textContent = link.name;
        a.append(name);
        if (link.desc) {
          const desc = document.createElement('span');
          desc.className = 'link-desc';
          desc.textContent = link.desc;
          a.append(desc);
        }
        grid.append(a);
      }
      section.append(grid);
    }
    this.panelEl.append(section);
    this.scroll();
  }

  clear(): void {
    this.logEl.replaceChildren();
    this.panelEl.replaceChildren();
  }

  private scroll(): void {
    const target = this.panelEl.lastElementChild ?? this.logEl.lastElementChild;
    target?.scrollIntoView?.({ block: 'nearest' });
  }
}

/** Route a command's return value: {text} → log, {panel} → panel. */
export function routeResult(output: OutputSink, result: unknown): void {
  if (!result || typeof result !== 'object') return;
  const r = result as { text?: unknown; panel?: unknown };
  if (typeof r.text === 'string') output.print(r.text);
  else if (r.panel && typeof r.panel === 'object') output.showPanel(r.panel as PanelPayload);
}
