// discover.ts — widget auto-discovery (P1 review follow-up (a)).
// Every module under src/widgets/ that default-exports a Widget is
// collected via import.meta.glob, so adding a widget file requires no
// edit to main.ts or this file (DESIGN.md §3.1, taken literally).

import type { Widget } from './registry';

export function discoverWidgets(): Widget[] {
  const mods = import.meta.glob('./*.ts', { eager: true });
  const widgets: Widget[] = [];
  for (const mod of Object.values(mods)) {
    const d = (mod as { default?: unknown }).default;
    if (d && typeof d === 'object' && 'id' in d && 'mount' in d) {
      widgets.push(d as Widget);
    }
  }
  return widgets.sort((a, b) => a.id.localeCompare(b.id));
}
