// main.ts — two-phase startup (DESIGN.md §3.0).
// Phase 1 (synchronous, no IndexedDB): shell + clock + theme toggle +
// search box render from localStorage / the static bundle alone.
// Phase 2 (async): Dexie opens, links fill in, data panel activates.

import './theme/suite.css';
import './theme/terminal.css';

import { WidgetRegistry } from './widgets/registry';
import { clockWidget } from './widgets/clock';
import { weatherWidget } from './widgets/weather';
import { linksWidget, refreshLinks } from './widgets/links';
import { getTheme, setTheme, getLastExport, setLastExport, type Theme } from './storage/settings';
import { db, SEED_BANGS, seedIfEmpty } from './storage/db';
import { exportJSON, importJSON, fullReset } from './storage/backup';

// ---------- Phase 1: shell (no DB) ----------

const registry = new WidgetRegistry();
registry.register(clockWidget);
registry.register(weatherWidget);
registry.register(linksWidget);

const clockSlot = document.getElementById('widget-clock');
if (clockSlot) registry.mountInto('clock', clockSlot, {});
const weatherSlot = document.getElementById('widget-weather');
if (weatherSlot) registry.mountInto('weather', weatherSlot, {});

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

// Minimal bang search (v1 semantics; the full terminal is P2).
// Works from the seed defaults immediately; DB commandSettings override
// them once phase 2 completes.
let bangs = new Map(SEED_BANGS.map((b) => [b.key, b.template]));

function dispatchSearch(raw: string): void {
  const q = raw.trim();
  if (!q) return;
  const m = /^!(\S+)\s*([\s\S]*)$/.exec(q);
  if (m && bangs.has(m[1].toLowerCase())) {
    const template = bangs.get(m[1].toLowerCase())!;
    location.href = template.includes('{q}')
      ? template.replace('{q}', encodeURIComponent(m[2]))
      : template;
    return;
  }
  location.href = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

const form = document.getElementById('search-form') as HTMLFormElement | null;
const input = document.getElementById('search-input') as HTMLInputElement | null;
form?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (input) dispatchSearch(input.value);
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== input) {
    e.preventDefault();
    input?.focus();
  }
});

// Bang hints derived from the bang definitions (no hand-synced list).
function renderBangHints(): void {
  const hint = document.getElementById('bang-hint');
  if (!hint) return;
  const frag = document.createDocumentFragment();
  [...bangs.keys()].forEach((key, i) => {
    if (i > 0) frag.append(document.createTextNode(' · '));
    const code = document.createElement('code');
    code.textContent = `!${key}`;
    frag.append(code);
  });
  hint.replaceChildren(frag);
}
renderBangHints();

// ---------- Phase 2: DB-driven content ----------

const linksSlot = document.getElementById('widget-links');
if (linksSlot) registry.mountInto('links', linksSlot, {});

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
    const rows = await db.commandSettings.toArray();
    if (rows.length > 0) {
      bangs = new Map(rows.map((r) => [r.key, r.template]));
      renderBangHints();
    }
  } catch { /* search keeps working on seed defaults */ }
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
