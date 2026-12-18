// main.ts — two-phase startup (DESIGN.md §3.0).
// Phase 1 (synchronous, no IndexedDB): shell + clock + theme toggle +
// terminal render from localStorage / the static bundle alone. The
// terminal works immediately on the built-in bang defaults;
// links start empty (no seeding) and fill in from the DB if present.
// Phase 2 (async): Dexie opens, links fill in, data panel activates,
// terminal data (bangs / bookmarks / history) is refreshed from the DB.
//
// Widgets and commands are auto-discovered via import.meta.glob
// (widgets/discover.ts, terminal/registry.ts): adding a file under
// src/widgets/ or src/commands/ needs no edit here (§3.1).

import './theme/terminal.css';

import { WidgetRegistry } from './widgets/registry';
import { discoverWidgets } from './widgets/discover';
import { refreshLinks } from './widgets/links';
import {
  getTheme, setTheme, getLastExport, setLastExport, getSearchTemplate,
} from './storage/settings';
import { initAppearance } from './theme/appearance';
import { db, SEED_BANGS, seedIfEmpty, type BookmarkGroup } from './storage/db';
import { exportJSON, importJSON, exportZIP, importZIP, fullReset, restoreBackup } from './storage/backup';
import { checkScriptSyntax } from './runtime/sandbox';
import {
  deleteUserCommand, getUserCommand, listUserCommands, saveUserCommand,
  setUserCommandHooks, syncUserCommands,
} from './runtime/userCommands';
import { listAllFiles, loadBrowserFiles, fmtSize } from './workspace/files';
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

// Theme is changed only through the terminal (`theme` command) —
// input is consolidated into the command line (2026-12-13). The
// `suite-theme` key/mechanism itself is unchanged. Named presets and
// webfonts (job newtab-themes) layer on top via newtab-only keys;
// initAppearance re-asserts the preset attribute and triggers the
// saved font's lazy load (default state fetches nothing).
initAppearance();

// ---------- Terminal (P2) ----------

function flattenLinks(groups: BookmarkGroup[]): FlatLink[] {
  return [...groups]
    .sort((a, b) => a.order - b.order)
    .flatMap((g) => g.links.map((l) => ({ name: l.name, url: l.url, desc: l.desc, group: g.title })));
}

let bangs = new Map(SEED_BANGS.map((b) => [b.key, b.template]));
let flatLinks: FlatLink[] = [];

const commandRegistry = new CommandRegistry();
commandRegistry.registerAll(discoverCommands());
const builtinNames = (): string[] => commandRegistry.all().filter((d) => !d.userDefined).flatMap((d) => [d.name, ...(d.aliases ?? [])]);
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

// Outbound navigation opens in a NEW tab (job newtab-completion-unzip
// addendum, 2026-12-13): newtab itself must stay open. Every programmatic
// navigation funnels through here (dispatch stages 2–5 and the `open`
// command), and dispatch reaches this synchronously within the Enter
// key's user-activation, so popup blockers do not block the new tab.
const openUrl = (url: string): void => { window.open(url, '_blank', 'noopener'); };

// ---------- UI3: on-demand overlay (links / data / scripts) ----------
// Composition revision (2026-12-13, newtab-v2-ui3): links, data
// management and the scripts editor are no longer always-visible panes.
// They live in ONE overlay inside the window, hidden until invoked by
// the `links` / `data` / `scripts` commands, the bottom-bar icons, or
// `ucmd edit`. Their DOM and all existing wiring below are reused
// unchanged — only visibility is toggled here.
type ViewName = 'links' | 'data' | 'scripts';
const VIEW_TITLES: Record<ViewName, string> = {
  links: 'links', data: 'data — バックアップ / データ管理', scripts: 'scripts — ユーザー定義コマンド',
};

function showView(view: ViewName): void {
  const overlay = document.getElementById('view-overlay');
  if (!overlay) return;
  overlay.hidden = false;
  for (const name of Object.keys(VIEW_TITLES) as ViewName[]) {
    const section = document.getElementById(`view-${name}`);
    if (section) section.hidden = name !== view;
  }
  const title = document.getElementById('overlay-title');
  if (title) title.textContent = VIEW_TITLES[view];
}

function hideView(): void {
  const overlay = document.getElementById('view-overlay');
  if (overlay) overlay.hidden = true;
  document.getElementById('term-input')?.focus();
}

document.getElementById('overlay-close')?.addEventListener('click', hideView);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const overlay = document.getElementById('view-overlay');
  if (overlay && !overlay.hidden) hideView();
});
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view as ViewName | undefined;
    if (!view) return;
    const overlay = document.getElementById('view-overlay');
    const section = document.getElementById(`view-${view}`);
    if (overlay && !overlay.hidden && section && !section.hidden) hideView();
    else showView(view);
  });
}

// Bottom-bar clock/date (the bar spans the full viewport width; its
// right side carries the time, mirroring the window's clock pane).
function renderBarClock(): void {
  const clockEl = document.getElementById('bar-clock');
  const dateEl = document.getElementById('bar-date');
  if (!clockEl) return;
  const now = new Date();
  clockEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (dateEl) dateEl.textContent = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
}
renderBarClock();
window.setInterval(renderBarClock, 10000);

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
    setTheme: (t) => { setTheme(t); },
    openView: (view) => { showView(view); },
    closeView: () => { hideView(); },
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
  termInput?.beforeSubmit();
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

/** P4: push workspace file names into completion candidates (§3.2:
    candidates are rebuilt whenever data changes). */
async function refreshFileData(): Promise<void> {
  try {
    const files = await listAllFiles();
    commandRegistry.setData({ files: files.map((f) => f.name) });
  } catch { /* workspace unavailable: completion simply has no files */ }
}
window.addEventListener('newtab:files-changed', () => { void refreshFileData(); });

// Drag & drop: dropping files anywhere on the page loads them into the
// persisted workspace (§3.4). Files never leave the browser.
document.addEventListener('dragover', (e) => { e.preventDefault(); });
document.addEventListener('drop', (e) => {
  e.preventDefault();
  const dropped = e.dataTransfer?.files;
  if (!dropped || dropped.length === 0) return;
  void (async () => {
    try {
      const saved = await loadBrowserFiles([...dropped]);
      for (const m of saved) output.print(`load: 保存しました: ${m.name} (${fmtSize(m.size)})`);
    } catch (err) {
      output.print(`load: error: ${err instanceof Error ? err.message : '不明なエラー'}`);
    }
    await refreshFileData();
  })();
});

async function initDbPhase(): Promise<void> {
  try {
    await seedIfEmpty();
    const [rows, groups] = await Promise.all([
      db.commandSettings.toArray(),
      db.bookmarks.orderBy('order').toArray(),
    ]);
    if (rows.length > 0) bangs = new Map(rows.map((r) => [r.key, r.template]));
    flatLinks = flattenLinks(groups);
    syncTerminalData();
    // P5: register stored user commands alongside the built-ins.
    try { await syncUserCommands(commandRegistry); renderUserCommandList(); } catch { /* registry keeps built-ins */ }
  } catch { /* terminal keeps working on built-in bang defaults */ }
  await refreshFileData();
  await refreshDataMeta();
  renderBackupList();
}
void initDbPhase();


// ---------- P5: user commands + editor pane ----------

const ucStatusEl = document.getElementById('uc-status');
function setUcStatus(msg: string): void { if (ucStatusEl) ucStatusEl.textContent = msg; }
const ucNameEl = document.getElementById('uc-name') as HTMLInputElement | null;
const ucDescEl = document.getElementById('uc-desc') as HTMLInputElement | null;
const ucCodeEl = document.getElementById('uc-code') as HTMLTextAreaElement | null;

function openScriptEditor(name?: string): void {
  showView('scripts');
  const pane = document.getElementById('uc-code');
  pane?.scrollIntoView({ block: 'nearest' });
  if (!name) { if (ucNameEl) ucNameEl.value = ''; if (ucDescEl) ucDescEl.value = ''; if (ucCodeEl) ucCodeEl.value = ''; ucNameEl?.focus(); return; }
  void (async () => {
    const rec = await getUserCommand(name);
    if (!rec) { setUcStatus(`ucmd: 見つかりません: ${name}`); return; }
    if (ucNameEl) ucNameEl.value = rec.name;
    if (ucDescEl) ucDescEl.value = rec.description;
    if (ucCodeEl) ucCodeEl.value = rec.code;
    ucCodeEl?.focus();
  })();
}
setUserCommandHooks({ registry: commandRegistry, builtinNames, openEditor: openScriptEditor });

function renderUserCommandList(): void {
  const list = document.getElementById('uc-list');
  if (!list) return;
  void (async () => {
    const recs = await listUserCommands().catch(() => []);
    list.replaceChildren();
    for (const rec of recs) {
      const row = document.createElement('div');
      row.className = 'backup-row';
      const label = document.createElement('span');
      label.textContent = `${rec.name} [user] — ${rec.description}（${rec.updatedAt}）`;
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.textContent = '編集';
      editBtn.addEventListener('click', () => openScriptEditor(rec.name));
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', () => {
        void (async () => {
          if (!window.confirm(`ユーザーコマンド ${rec.name} を削除します。よろしいですか？`)) return;
          await deleteUserCommand(rec.name);
          await syncUserCommands(commandRegistry);
          renderUserCommandList();
          setUcStatus(`削除しました: ${rec.name}`);
        })();
      });
      row.append(label, editBtn, delBtn);
      list.append(row);
    }
  })();
}

document.getElementById('btn-uc-check')?.addEventListener('click', () => {
  void (async () => {
    const code = ucCodeEl?.value ?? '';
    if (!code.trim()) { setUcStatus('スクリプトが空です'); return; }
    const err = await checkScriptSyntax(code);
    setUcStatus(err ? `構文エラー: ${err}` : '構文 OK');
  })();
});

document.getElementById('btn-uc-save')?.addEventListener('click', () => {
  void (async () => {
    try {
      const rec = await saveUserCommand(
        { name: ucNameEl?.value ?? '', description: ucDescEl?.value ?? '', code: ucCodeEl?.value ?? '' },
        builtinNames(),
      );
      await syncUserCommands(commandRegistry);
      renderUserCommandList();
      setUcStatus(`保存して登録しました: ${rec.name} [user]（help / 補完に反映済み）`);
    } catch (err) {
      setUcStatus(`保存失敗: ${err instanceof Error ? err.message : '不明なエラー'}（保存されていません）`);
    }
  })();
});

document.getElementById('btn-uc-new')?.addEventListener('click', () => openScriptEditor());

// ---------- Finishing A: backups list + confirmed restore ----------

function renderBackupList(): void {
  const list = document.getElementById('backup-list');
  if (!list) return;
  void (async () => {
    const records = await db.backups.orderBy('createdAt').reverse().toArray().catch(() => []);
    list.replaceChildren();
    if (records.length === 0) {
      const p = document.createElement('p');
      p.className = 'data-note';
      p.textContent = '自動バックアップはまだありません（import 時に作成されます）';
      list.append(p);
      return;
    }
    for (const rec of records) {
      const row = document.createElement('div');
      row.className = 'backup-row';
      const label = document.createElement('span');
      label.textContent = `#${rec.id ?? '?'} ${rec.createdAt} — ${rec.reason}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'このバックアップに復元';
      btn.addEventListener('click', () => {
        void (async () => {
          // Explicit confirmation step before applying a restore.
          if (!window.confirm(`${rec.createdAt} のバックアップ（${rec.reason}）に復元します。現在のデータは置き換わります。よろしいですか？`)) return;
          try {
            const full = rec.data as { backup?: unknown } | null;
            const isFull = !!full && typeof full === 'object' && 'backup' in full;
            await restoreBackup(rec);
            if (linksSlot) await refreshLinks(linksSlot);
            await initDbPhase();
            renderBackupList();
            setStatus(isFull
              ? 'バックアップから復元しました（設定＋ファイル）'
              : 'バックアップから復元しました（設定のみ — このレコードはファイルを含みません）');
          } catch (err) {
            setStatus(`復元失敗: ${err instanceof Error ? err.message : '不明なエラー'}`);
          }
        })();
      });
      row.append(label, btn);
      list.append(row);
    }
  })();
}
document.getElementById('btn-backups-refresh')?.addEventListener('click', renderBackupList);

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

// ZIP full backup (P4): settings/bookmarks/widget/command data plus the
// stored file bodies, in one archive. Import follows the same fixed
// procedure as JSON (validate → auto-backup → replace/merge → apply).
document.getElementById('btn-export-zip')?.addEventListener('click', () => {
  void (async () => {
    try {
      const blob = await exportZIP();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `newtab-full-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setLastExport(new Date().toISOString());
      await refreshDataMeta();
      setStatus('ZIP export しました（ファイル含む完全バックアップ）');
    } catch {
      setStatus('ZIP export に失敗しました');
    }
  })();
});

const importZipFile = document.getElementById('import-zip-file') as HTMLInputElement | null;
importZipFile?.addEventListener('change', () => {
  void (async () => {
    const file = importZipFile.files?.[0];
    if (!file) return;
    const merge = (document.getElementById('import-merge') as HTMLInputElement | null)?.checked;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await importZIP(bytes, merge ? 'merge' : 'replace');
      if (linksSlot) await refreshLinks(linksSlot);
      await initDbPhase();
      setStatus(`ZIP import しました（${merge ? 'merge' : 'replace'}、適用前の自動バックアップ済み）`);
    } catch (err) {
      setStatus(`ZIP import 失敗: ${err instanceof Error ? err.message : '不明なエラー'}（データは変更されていません）`);
    } finally {
      importZipFile.value = '';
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
      setStatus('初期化しました（リンクは空の状態です）');
    } catch {
      setStatus('初期化に失敗しました');
    }
  })();
});
