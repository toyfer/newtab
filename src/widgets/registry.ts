// registry.ts — widget registry (DESIGN.md §3.3).
// A widget is { id, title, mount(el, ctx) }. Adding a widget = adding one
// file under src/widgets/ and one line in WIDGETS in main.ts registration;
// main.ts startup logic does not change.

export interface WidgetContext {
  /** Re-render hook for DB-driven widgets after the DB phase completes. */
  onDbReady?: () => void;
}

export interface Widget {
  id: string;
  title: string;
  mount(el: HTMLElement, ctx: WidgetContext): void | Promise<void>;
}

export class WidgetRegistry {
  private widgets = new Map<string, Widget>();

  register(w: Widget): void {
    this.widgets.set(w.id, w);
  }

  get(id: string): Widget | undefined {
    return this.widgets.get(id);
  }

  all(): Widget[] {
    return [...this.widgets.values()];
  }

  /** Mount a widget, containing any failure inside the widget itself
      (fail-silent contract, §3.3: a widget must never break the page). */
  mountInto(id: string, el: HTMLElement, ctx: WidgetContext): void {
    const w = this.widgets.get(id);
    if (!w) return;
    try {
      const r = w.mount(el, ctx);
      if (r instanceof Promise) r.catch(() => { /* fail-silent */ });
    } catch { /* fail-silent */ }
  }
}
