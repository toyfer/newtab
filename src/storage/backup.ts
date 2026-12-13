// backup.ts — JSON export/import per DESIGN.md §3.5.
// Export shape: {app:"newtab", schema_version:1, exported_at, settings,
//   bookmarks, widgets, commands, workspace}
// Import procedure is fixed: (1) parse + schema validation, (2) auto-backup
// current data into the backups table BEFORE applying, (3) user chooses
// replace or merge, (4) apply in one transaction. An invalid import
// changes nothing.

import { db, type BookmarkGroup, type CommandSetting, type WidgetSetting } from './db';
import { applyLocalSettings, snapshotLocalSettings } from './settings';

export interface BackupFile {
  app: 'newtab';
  schema_version: 1;
  exported_at: string;
  settings: Record<string, unknown>;
  bookmarks: BookmarkGroup[];
  widgets: WidgetSetting[];
  commands: CommandSetting[];
  workspace: Record<string, unknown>;
}

export async function collectBackup(): Promise<BackupFile> {
  const [bookmarks, widgets, commands] = await Promise.all([
    db.bookmarks.orderBy('order').toArray(),
    db.widgetSettings.toArray(),
    db.commandSettings.toArray(),
  ]);
  return {
    app: 'newtab',
    schema_version: 1,
    exported_at: new Date().toISOString(),
    settings: snapshotLocalSettings(),
    bookmarks,
    widgets,
    commands,
    workspace: {},
  };
}

export async function exportJSON(): Promise<Blob> {
  const data = await collectBackup();
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Schema validation — parseability alone is NOT validation (§3.5). */
export function validateBackup(v: unknown): BackupFile {
  if (!isRecord(v)) throw new Error('トップレベルがオブジェクトではありません');
  if (v.app !== 'newtab') throw new Error('app が "newtab" ではありません');
  if (v.schema_version !== 1) throw new Error(`未対応の schema_version: ${String(v.schema_version)}`);
  if (typeof v.exported_at !== 'string') throw new Error('exported_at がありません');
  if (!isRecord(v.settings)) throw new Error('settings の形状が不正です');
  if (!Array.isArray(v.bookmarks)) throw new Error('bookmarks が配列ではありません');
  for (const g of v.bookmarks as unknown[]) {
    if (!isRecord(g) || typeof g.id !== 'string' || typeof g.title !== 'string'
      || typeof g.order !== 'number' || !Array.isArray(g.links)) {
      throw new Error('bookmarks のグループ形状が不正です');
    }
    for (const l of g.links as unknown[]) {
      if (!isRecord(l) || typeof l.name !== 'string' || typeof l.url !== 'string'
        || typeof l.desc !== 'string') {
        throw new Error('bookmarks のリンク形状が不正です');
      }
    }
  }
  if (!Array.isArray(v.widgets)) throw new Error('widgets が配列ではありません');
  for (const w of v.widgets as unknown[]) {
    if (!isRecord(w) || typeof w.id !== 'string' || !isRecord(w.params)) {
      throw new Error('widgets の形状が不正です');
    }
  }
  if (!Array.isArray(v.commands)) throw new Error('commands が配列ではありません');
  for (const c of v.commands as unknown[]) {
    if (!isRecord(c) || typeof c.key !== 'string' || typeof c.template !== 'string') {
      throw new Error('commands の形状が不正です');
    }
  }
  if (!isRecord(v.workspace)) throw new Error('workspace の形状が不正です');
  return v as unknown as BackupFile;
}

export async function importJSON(text: string, mode: 'replace' | 'merge'): Promise<void> {
  // (1) parse + schema validation — nothing has changed yet at this point.
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('JSON として解析できません');
  }
  const incoming = validateBackup(parsed);

  // (2) auto-backup current data into the backups table BEFORE applying.
  const current = await collectBackup();
  await db.backups.add({
    createdAt: new Date().toISOString(),
    reason: `pre-import (${mode})`,
    data: current,
  });

  // (3)+(4) user-chosen mode, applied in one transaction.
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, async () => {
    if (mode === 'replace') {
      await db.bookmarks.clear();
      await db.widgetSettings.clear();
      await db.commandSettings.clear();
      await db.bookmarks.bulkPut(incoming.bookmarks);
      await db.widgetSettings.bulkPut(incoming.widgets);
      await db.commandSettings.bulkPut(incoming.commands);
    } else {
      // merge: bookmarks merge per group (same id overwrites the group,
      // new groups are added); widgets/commands merge per key (incoming wins).
      await db.bookmarks.bulkPut(incoming.bookmarks);
      await db.widgetSettings.bulkPut(incoming.widgets);
      await db.commandSettings.bulkPut(incoming.commands);
    }
  });
  // localStorage settings are merged key-wise in both modes (theme/layout
  // are shell-level preferences; replace of DB data does not wipe them
  // unless the file carries them, which applyLocalSettings honours).
  applyLocalSettings(incoming.settings);
}

/** Full reset: clear all Dexie tables and newtab-v2 localStorage keys. */
export async function fullReset(): Promise<void> {
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, db.backups, async () => {
    await db.bookmarks.clear();
    await db.widgetSettings.clear();
    await db.commandSettings.clear();
    await db.backups.clear();
  });
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('newtab-v2')) localStorage.removeItem(k);
    }
  } catch { /* ignore */ }
}
