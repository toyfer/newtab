// links.ts — bookmark groups from Dexie.
// Renders nothing until the DB phase supplies data (the shell and clock
// are already on screen by then — two-phase startup, DESIGN.md §3.0).
// All rendering via createElement/textContent; no innerHTML from data.

import { db, type BookmarkGroup } from '../storage/db';
import type { Widget } from './registry';

function firstGrapheme(name: string): string {
  return [...name][0] ?? '';
}

function renderEmpty(el: HTMLElement): void {
  const section = document.createElement('section');
  section.className = 'link-group links-empty';
  const msg = document.createElement('p');
  msg.className = 'links-empty-msg';
  msg.textContent = 'リンクはまだありません。';
  const guide = document.createElement('p');
  guide.className = 'links-empty-guide';
  guide.textContent = '追加するには、ターミナルで data コマンドを開き、JSON バックアップを import してください（export した bookmarks が取り込まれます）。取り込んだリンクはここに表示され、ターミナルから open <名前> でも開けます。';
  section.append(msg, guide);
  el.replaceChildren(section);
}

function renderGroups(el: HTMLElement, groups: BookmarkGroup[]): void {
  if (groups.length === 0) { renderEmpty(el); return; }
  const frag = document.createDocumentFragment();
  for (const group of [...groups].sort((a, b) => a.order - b.order)) {
    const section = document.createElement('section');
    section.className = group.subtle ? 'link-group subtle' : 'link-group';
    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = group.title;
    const grid = document.createElement('div');
    grid.className = 'link-grid';
    for (const link of group.links) {
      const a = document.createElement('a');
      a.className = 'link-card';
      a.href = link.url;
      a.target = '_blank';
      a.rel = 'noopener';
      const mono = document.createElement('span');
      mono.className = 'link-mono';
      mono.textContent = link.mono ?? firstGrapheme(link.name);
      const texts = document.createElement('span');
      const name = document.createElement('span');
      name.className = 'link-name';
      name.textContent = link.name;
      const desc = document.createElement('span');
      desc.className = 'link-desc';
      desc.textContent = link.desc;
      texts.append(name, desc);
      a.append(mono, texts);
      grid.append(a);
    }
    section.append(title, grid);
    frag.append(section);
  }
  el.replaceChildren(frag);
}

export const linksWidget: Widget = {
  id: 'links',
  title: 'リンク',
  mount(el) {
    // DB phase: open Dexie, then render (no link seeding — a fresh
    // environment shows the empty-state guidance). Any failure leaves
    // the slot empty (fail-silent) without affecting the shell.
    void (async () => {
      try {
        const groups = await db.bookmarks.orderBy('order').toArray();
        renderGroups(el, groups);
      } catch { /* fail-silent */ }
    })();
  },
};

/** Re-render after an import/reset so the visible links follow the data. */
export async function refreshLinks(el: HTMLElement): Promise<void> {
  try {
    const groups = await db.bookmarks.orderBy('order').toArray();
    renderGroups(el, groups);
  } catch { /* fail-silent */ }
}

export default linksWidget;
