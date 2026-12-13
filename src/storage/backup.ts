// backup.ts — JSON export/import per DESIGN.md §3.5.
// Export shape: {app:"newtab", schema_version:1, exported_at, settings,
//   bookmarks, widgets, commands, workspace}
// Import procedure is fixed: (1) parse + schema validation, (2) auto-backup
// current data into the backups table BEFORE applying, (3) user chooses
// replace or merge, (4) apply in one transaction. An invalid import
// changes nothing.

import { db, type BookmarkGroup, type CommandSetting, type UserCommand, type WidgetSetting } from './db';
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
  /** P5: user-defined commands. Optional so backups written before P5
      (which have no such field) remain importable (§5-P5). */
  userCommands?: UserCommand[];
}

export async function collectBackup(): Promise<BackupFile> {
  const [bookmarks, widgets, commands, userCommands] = await Promise.all([
    db.bookmarks.orderBy('order').toArray(),
    db.widgetSettings.toArray(),
    db.commandSettings.toArray(),
    db.userCommands.orderBy('name').toArray(),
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
    userCommands,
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
  // userCommands is optional (pre-P5 backups have none); when present
  // it must be a well-formed array.
  if (v.userCommands !== undefined) {
    if (!Array.isArray(v.userCommands)) throw new Error('userCommands が配列ではありません');
    for (const c of v.userCommands as unknown[]) {
      if (!isRecord(c) || typeof c.name !== 'string' || typeof c.description !== 'string'
        || typeof c.code !== 'string' || typeof c.updatedAt !== 'string') {
        throw new Error('userCommands の形状が不正です');
      }
    }
  }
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
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, db.userCommands, async () => {
    if (mode === 'replace') {
      await db.bookmarks.clear();
      await db.widgetSettings.clear();
      await db.commandSettings.clear();
      await db.bookmarks.bulkPut(incoming.bookmarks);
      await db.widgetSettings.bulkPut(incoming.widgets);
      await db.commandSettings.bulkPut(incoming.commands);
      // Only when the file carries userCommands: a pre-P5 backup leaves
      // existing user commands untouched (it never knew about them).
      if (incoming.userCommands !== undefined) {
        await db.userCommands.clear();
        if (incoming.userCommands.length) await db.userCommands.bulkPut(incoming.userCommands);
      }
    } else {
      // merge: bookmarks merge per group (same id overwrites the group,
      // new groups are added); widgets/commands merge per key (incoming wins).
      await db.bookmarks.bulkPut(incoming.bookmarks);
      await db.widgetSettings.bulkPut(incoming.widgets);
      await db.commandSettings.bulkPut(incoming.commands);
      if (incoming.userCommands?.length) await db.userCommands.bulkPut(incoming.userCommands);
    }
  });
  // localStorage settings are merged key-wise in both modes (theme/layout
  // are shell-level preferences; replace of DB data does not wipe them
  // unless the file carries them, which applyLocalSettings honours).
  applyLocalSettings(incoming.settings);
}

/** Full reset: clear all Dexie tables and newtab-v2 localStorage keys. */
export async function fullReset(): Promise<void> {
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, db.backups, db.userCommands, async () => {
    await db.bookmarks.clear();
    await db.widgetSettings.clear();
    await db.commandSettings.clear();
    await db.backups.clear();
    await db.userCommands.clear();
  });
  await db.transaction('rw', db.history, db.files, async () => {
    await db.history.clear();
    await db.files.clear();
  });
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('newtab-v2')) localStorage.removeItem(k);
    }
  } catch { /* ignore */ }
}

// ---------- ZIP full backup (P4, §3.5) ----------
// One ZIP containing the JSON backup (as `backup.json`, extended with a
// `files` manifest) plus the stored file bodies under `files/<index>`.
// Index-based entry names avoid any path/encoding issues with arbitrary
// file names; the manifest maps index → name/metadata. Import follows
// the same fixed procedure as JSON: (1) parse + schema validation,
// (2) auto-backup of current data BEFORE applying, (3) replace or merge
// (user's choice), (4) apply in one transaction. A failed validation
// changes nothing.

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { BackupRecord, StoredFile } from './db';
import { checkImportCapacity } from '../workspace/files';

export interface ZipFileMeta {
  entry: string;
  name: string;
  size: number;
  type: string;
  addedAt: string;
  lastUsed: string;
}

export interface ZipManifest extends BackupFile {
  files: ZipFileMeta[];
}

export async function exportZIP(): Promise<Blob> {
  const backup = await collectBackup();
  const stored = await db.files.toArray();
  const files: ZipFileMeta[] = [];
  const zippable: Zippable = {};
  for (let i = 0; i < stored.length; i++) {
    const f = stored[i];
    const entry = `files/${i}`;
    files.push({ entry, name: f.name, size: f.size, type: f.type, addedAt: f.addedAt, lastUsed: f.lastUsed });
    zippable[entry] = new Uint8Array(await f.blob.arrayBuffer());
  }
  const manifest: ZipManifest = { ...backup, files };
  zippable['backup.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(zippable);
  return new Blob([zipped as BlobPart], { type: 'application/zip' });
}

export interface ParsedZipBackup {
  backup: BackupFile;
  files: { meta: ZipFileMeta; bytes: Uint8Array }[];
}

/** Parse + fully validate a ZIP backup. Throws on any problem; the
    caller must treat a throw as "change nothing". */
export function parseZipBackup(bytes: Uint8Array): ParsedZipBackup {
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(bytes);
  } catch {
    throw new Error('ZIP として読み取れませんでした');
  }
  const manifestBytes = unzipped['backup.json'];
  if (!manifestBytes) throw new Error('backup.json が ZIP 内にありません');
  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new Error('backup.json が JSON として解析できません');
  }
  // Reuse the JSON schema validation for the shared part.
  const backup = validateBackup(manifestRaw);
  if (!isRecord(manifestRaw) || !Array.isArray(manifestRaw.files)) {
    throw new Error('files マニフェストがありません');
  }
  const files: ParsedZipBackup['files'] = [];
  const seenNames = new Set<string>();
  for (const m of manifestRaw.files as unknown[]) {
    if (!isRecord(m) || typeof m.entry !== 'string' || typeof m.name !== 'string'
      || typeof m.size !== 'number' || typeof m.type !== 'string'
      || typeof m.addedAt !== 'string' || typeof m.lastUsed !== 'string') {
      throw new Error('files マニフェストの形状が不正です');
    }
    if (seenNames.has(m.name)) throw new Error(`ファイル名が重複しています: ${m.name}`);
    seenNames.add(m.name);
    const content = unzipped[m.entry];
    if (!content) throw new Error(`ファイル実体が ZIP 内にありません: ${m.name} (${m.entry})`);
    if (content.length !== m.size) {
      throw new Error(`ファイルサイズがマニフェストと一致しません: ${m.name}`);
    }
    files.push({ meta: m as unknown as ZipFileMeta, bytes: content });
  }
  return { backup, files };
}

/** A full snapshot of current data INCLUDING stored file bodies
    (Blobs), used for the ZIP import auto-backup so that files removed
    or overwritten by the import can actually be restored from the
    backups slot (§3.5: 退避は「復元可能にする」). Plain collectBackup()
    carries settings/bookmarks/widgets/commands only — no file bodies. */
export interface FullBackupSnapshot {
  backup: BackupFile;
  files: StoredFile[];
}

export async function collectFullBackup(): Promise<FullBackupSnapshot> {
  const backup = await collectBackup();
  const files = await db.files.toArray();
  return { backup, files };
}

function isFullSnapshot(v: unknown): v is FullBackupSnapshot {
  return isRecord(v) && isRecord(v.backup) && Array.isArray(v.files);
}

/** Restore a backups-slot record, replacing current data with the
    snapshot it captured. Records holding a full snapshot (ZIP import
    auto-backups) restore the stored files as well — bodies included;
    records holding a plain BackupFile (JSON import auto-backups)
    restore only the settings-side data and leave files untouched
    (that is all those backups ever captured). */
export async function restoreBackup(record: BackupRecord): Promise<void> {
  const snapshot = isFullSnapshot(record.data) ? record.data : null;
  const backup = validateBackup(snapshot ? snapshot.backup : record.data);
  let files: StoredFile[] | null = null;
  if (snapshot) {
    files = snapshot.files.map((f) => {
      if (!isRecord(f) || typeof f.name !== 'string' || typeof f.size !== 'number'
        || typeof f.type !== 'string' || typeof f.addedAt !== 'string'
        || typeof f.lastUsed !== 'string' || !(f.blob instanceof Blob)) {
        throw new Error('バックアップ内のファイル形状が不正です');
      }
      return f as unknown as StoredFile;
    });
  }
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, db.files, db.userCommands, async () => {
    await db.bookmarks.clear();
    await db.widgetSettings.clear();
    await db.commandSettings.clear();
    await db.bookmarks.bulkPut(backup.bookmarks);
    await db.widgetSettings.bulkPut(backup.widgets);
    await db.commandSettings.bulkPut(backup.commands);
    // User commands restore only when the record captured them (a
    // legacy plain record without the field leaves them untouched,
    // exactly as it leaves files untouched).
    if (backup.userCommands !== undefined) {
      await db.userCommands.clear();
      if (backup.userCommands.length) await db.userCommands.bulkPut(backup.userCommands);
    }
    if (files) {
      await db.files.clear();
      if (files.length) await db.files.bulkPut(files);
    }
  });
  applyLocalSettings(backup.settings);
}

export async function importZIP(bytes: Uint8Array, mode: 'replace' | 'merge'): Promise<void> {
  // (1) parse + schema validation — nothing has changed yet.
  const parsed = parseZipBackup(bytes);
  // (1b) capacity guard, also in the validation phase: an over-limit
  // import fails explicitly BEFORE the auto-backup, so state (including
  // the backups table) is completely unchanged.
  await checkImportCapacity(
    parsed.files.map((f) => ({ name: f.meta.name, size: f.meta.size })),
    mode,
  );

  // (2) auto-backup current data into the backups table BEFORE applying.
  // The snapshot includes stored file BODIES (collectFullBackup), so a
  // replace import's deleted files — and a merge import's overwritten
  // ones — can be restored from this slot via restoreBackup().
  const current = await collectFullBackup();
  await db.backups.add({
    createdAt: new Date().toISOString(),
    reason: `pre-zip-import (${mode})`,
    data: current,
  });

  // (3)+(4) user-chosen mode, applied in one transaction.
  const storedFiles: StoredFile[] = parsed.files.map(({ meta, bytes }) => ({
    name: meta.name,
    size: meta.size,
    type: meta.type,
    addedAt: meta.addedAt,
    lastUsed: meta.lastUsed,
    blob: new Blob([bytes as BlobPart], { type: meta.type }),
  }));
  await db.transaction('rw', db.bookmarks, db.widgetSettings, db.commandSettings, db.files, db.userCommands, async () => {
    if (mode === 'replace') {
      await db.bookmarks.clear();
      await db.widgetSettings.clear();
      await db.commandSettings.clear();
      await db.files.clear();
      if (parsed.backup.userCommands !== undefined) await db.userCommands.clear();
    }
    await db.bookmarks.bulkPut(parsed.backup.bookmarks);
    await db.widgetSettings.bulkPut(parsed.backup.widgets);
    await db.commandSettings.bulkPut(parsed.backup.commands);
    if (parsed.backup.userCommands?.length) await db.userCommands.bulkPut(parsed.backup.userCommands);
    if (storedFiles.length) await db.files.bulkPut(storedFiles);
  });
  applyLocalSettings(parsed.backup.settings);
}
