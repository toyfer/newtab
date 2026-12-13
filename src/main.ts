// main.ts — two-phase startup (DESIGN.md §3.0).
// Phase 1 (synchronous, no IndexedDB): shell + clock + theme toggle +
// terminal render from localStorage / the static bundle alone. The
// terminal works immediately on seed data (bangs / links).
// Phase 2 (async): Dexie opens, links fill in, data panel activates,
// terminal data (bangs / bookmarks / history) is refreshed from the DB.
//
// Widgets and commands are auto-discovered via import.meta.glob
// (widgets/discover.ts, terminal/registry.ts): adding a file under
// src/widgets/ or src/commands/ needs no edit here (§3.1).

import './theme/suite.css';
import './theme/terminal.css';

import { WidgetRegistry } from './widgets/registry';
import { discoverWidgets } from './widgets/discover';
import { refreshLinks } from './widgets/links';
import {
  getTheme, setTheme, getLastExport, setLastExport, getSearchTemplate,
  type Theme,
} from './storage/settings';
import { db, SEED_BANGS, SEED_BOOKMARKS, seedIfEmpty, type BookmarkGroup } from './storage/db';
import { exportJSON, importJSON, fullReset } from './storage/backup';
import { CommandRegistry, discoverCommands } from './terminal/registry';
import { Dispatcher } from './terminal/dispatch';
import { TerminalOutput } from './terminal/output';
import { TerminalInput, installSlashFocus } from './terminal/input';
import { DexieHistoryStore, MemoryHistoryStore } from './terminal/history';
import type { CommandContext, FlatLink } from './terminal/types';

// ---------- Phase 1: shell (no DB) ----------

const widgetRegistry = new WidgetRegistry();
for (const w of discoverWidgets()) widgetRegistry.register(w);

// Mount each discovered widget into its slot (`widget-<id>`) when present.
for (const w of widgetRegistry.all()) {
  const slot = document.getElementById(`widget-${w.id}`);
  if (slot) widgetRegistry.mountInto(w.id, slot, {});
}

// Theme toggle UI (key `suite-theme`, shared with the other suite tools).
function syncThemeToggle(): void {
  const current = getTheme();
  document.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.themeSet === current));
  });
}
document.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setTheme(btn.dataset.themeSet as Theme);
    syncThemeToggle();
  });
});
syncThemeToggle();

// ---------- Terminal (P2) ----------

function flattenLinks(groups: BookmarkGroup[]): FlatLink[] {
  return [...groups]
    .sort((a, b) => a.order - b.order)
    .flatMap((g) => g.links.map((l) => ({ name: l.name, url: l.url, desc: l.desc, group: g.title })));
}

let bangs = new Map(SEED_BANGS.map((b) => [b.key, b.template]));
let flatLinks = flattenLinks(SEED_BOOKMARKS);

const commandRegistry = new CommandRegistry();
commandRegistry.registerAll(discoverCommands());
commandRegistry.setData({
  bangs: SEED_BANGS.map((b) => ({ key: b.key, template: b.template })),
  links: flatLinks,
});

// History: Dexie-backed, with an in-memory fallback if IndexedDB fails.
const dexieHistory = new DexieHistoryStore();
const memoryHistory = new MemoryHistoryStore();
let historyDegraded = false;
const historyStore = {
  async add(text: string): Promise<void> {
    if (!historyDegraded) {
      try { await dexieHistory.add(text); return; } catch { historyDegraded = true; }
    }
    await memoryHistory.add(text);
  },
  async list(limit = 50): Promise<string[]> {
    if (!historyDegraded) {
      try { return await dexieHistory.list(limit); } catch { historyDegraded = true; }
    }
    return memoryHistory.list(limit);
  },
  async chronological(): Promise<string[]> {
    if (!historyDegraded) {
      try { return await dexieHistory.chronological(); } catch { historyDegraded = true; }
    }
    return memoryHistory.chronological();
  },
  async clear(): Promise<void> {
    if (!historyDegraded) {
      try { await dexieHistory.clear(); return; } catch { historyDegraded = true; }
    }
    await memoryHistory.clear();
  },
};

const logEl = document.getElementById('term-log') as HTMLElement;
const panelsEl = document.getElementById('term-panels') as HTMLElement;
const output = new TerminalOutput(logEl, panelsEl);

const openUrl = (url: string): void => { location.href = url; };

function makeContext(): CommandContext {
  return {
    output,
    openUrl,
    registry: {
      all: () => commandRegistry.all(),
      helpLines: () => commandRegistry.helpLines(),
    },
    history: historyStore,
    links: () => flatLinks,
    bangs: () => bangs,
    getTheme,
    setTheme: (t) => { setTheme(t); syncThemeToggle(); },
  };
}

const dispatcher = new Dispatcher({
  registry: commandRegistry,
  bangs,
  links: flatLinks,
  searchTemplate: getSearchTemplate(),
  openUrl,
  output,
  makeContext,
});

const form = document.getElementById('terminal-form') as HTMLFormElement | null;
const input = document.getElementById('term-input') as HTMLInputElement | null;
const ghost = document.getElementById('term-ghost') as HTMLElement | null;

let termInput: TerminalInput | null = null;
if (input && ghost) {
  termInput = new TerminalInput(input, ghost, {
    registry: commandRegistry,
    history: historyStore,
    onSubmit: () => {},
  });
  installSlashFocus(input);
}

form?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!input) return;
  const value = input.value;
  if (!value.trim()) return;
  output.echo(value);
  input.value = '';
  termInput?.refreshGhost();
  void (async () => {
    await historyStore.add(value);
    await dispatcher.dispatch(value);
    await termInput?.afterSubmit();
  })();
});

// Bang hints derived from the registry's completion candidates
// (which are derived from the bang definitions — no hand-synced list).
function renderBangHints(): void {
  const hint = document.getElementById('bang-hint');
  if (!hint) return;
  const frag = document.createDocumentFragment();
  commandRegistry.completions()
    .filter((c) => c.kind === 'bang')
    .forEach((c, i) => {
      if (i > 0) frag.append(document.createTextNode(' · '));
      const code = document.createElement('code');
      code.textContent = c.value;
      frag.append(code);
    });
  hint.replaceChildren(frag);
}
renderBangHints();
commandRegistry.onChange(renderBangHints);

/** Push the current bang/link dataset into the terminal (chain + completion). */
function syncTerminalData(): void {
  dispatcher.update({ bangs, links: flatLinks, searchTemplate: getSearchTemplate() });
  commandRegistry.setData({
    bangs: [...bangs.entries()].map(([key, template]) => ({ key, template })),
    links: flatLinks,
  });
}

// ---------- Phase 2: DB-driven content ----------

const linksSlot = document.getElementById('widget-links');

const statusEl = document.getElementById('data-status');
function setStatus(msg: string): void {
  if (statusEl) statusEl.textContent = msg;
}

async function refreshDataMeta(): Promise<void> {
  const meta = document.getElementById('data-meta');
  if (!meta) return;
  const last = getLastExport();
  let usage = 'IndexedDB 使用量: 取得不可';
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') {
        usage = `ストレージ使用量: 約 ${(est.usage / 1024).toFixed(1)} KB`;
      }
    }
  } catch { /* keep fallback text */ }
  meta.textContent = `最終 export: ${last ?? '未実施'} / ${usage}`;
}

async function initDbPhase(): Promise<void> {
  try {
    await seedIfEmpty();
    const [rows, groups] = await Promise.all([
      db.commandSettings.toArray(),
      db.bookmarks.orderBy('order').toArray(),
    ]);
    if (rows.length > 0) bangs = new Map(rows.map((r) => [r.key, r.template]));
    if (groups.length > 0) flatLinks = flattenLinks(groups);
    syncTerminalData();
  } catch { /* terminal keeps working on seed defaults */ }
  await refreshDataMeta();
}
void initDbPhase();

// Data management UI.
document.getElementById('btn-export')?.addEventListener('click', () => {
  void (async () => {
    try {
      const blob = await exportJSON();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `newtab-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setLastExport(new Date().toISOString());
      await refreshDataMeta();
      setStatus('export しました');
    } catch {
      setStatus('export に失敗しました');
    }
  })();
});

const importFile = document.getElementById('import-file') as HTMLInputElement | null;
importFile?.addEventListener('change', () => {
  void (async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    const merge = (document.getElementById('import-merge') as HTMLInputElement | null)?.checked;
    try {
      const text = await file.text();
      await importJSON(text, merge ? 'merge' : 'replace');
      if (linksSlot) await refreshLinks(linksSlot);
      await initDbPhase();
      setStatus(`import しました（${merge ? 'merge' : 'replace'}、適用前の自動バックアップ済み）`);
    } catch (err) {
      // Invalid import changes nothing (validation happens before any write).
      setStatus(`import 失敗: ${err instanceof Error ? err.message : '不明なエラー'}（データは変更されていません）`);
    } finally {
      importFile.value = '';
    }
  })();
});

document.getElementById('btn-reset')?.addEventListener('click', () => {
  void (async () => {
    if (!window.confirm('すべてのデータ（ブックマーク・設定・バックアップ）を消去して初期化します。よろしいですか？')) return;
    try {
      await fullReset();
      if (linksSlot) await refreshLinks(linksSlot);
      await initDbPhase();
      setStatus('初期化しました（seed データで再構築）');
    } catch {
      setStatus('初期化に失敗しました');
    }
  })();
});
