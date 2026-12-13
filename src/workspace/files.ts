// files.ts — file workspace (DESIGN.md §3.4, P4).
// Files are received via file picker or drag & drop, stored as Blobs in
// the Dexie `files` table (v3) with metadata, and referred to BY NAME
// from commands (e.g. `csv check budget.csv`). Files never leave the
// browser. Capacity guards: per-file and total limits held in settings
// (localStorage `newtab-v2:file-limits`), overflow is an explicit error.
//
// Temporary loads (§6 Q4, mandatory): a file loaded with the temp flag
// lives ONLY in an in-memory map for this session — it is never written
// to Dexie and is gone on reload. `ls` marks temp files with [temp].

import { db, type StoredFile } from '../storage/db';

export interface FileMeta {
  name: string;
  size: number;
  type: string;
  addedAt: string;
  lastUsed: string;
  temp: boolean;
}

export interface FileLimits {
  maxFileBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_FILE_LIMITS: FileLimits = {
  maxFileBytes: 10 * 1024 * 1024, // 10 MB per file
  maxTotalBytes: 50 * 1024 * 1024, // 50 MB total (persisted workspace)
};

const LIMITS_KEY = 'newtab-v2:file-limits';

export function getFileLimits(): FileLimits {
  try {
    const raw = localStorage.getItem(LIMITS_KEY);
    if (raw) return { ...DEFAULT_FILE_LIMITS, ...(JSON.parse(raw) as Partial<FileLimits>) };
  } catch { /* ignore */ }
  return { ...DEFAULT_FILE_LIMITS };
}

export function setFileLimits(limits: Partial<FileLimits>): void {
  try { localStorage.setItem(LIMITS_KEY, JSON.stringify({ ...getFileLimits(), ...limits })); } catch { /* ignore */ }
}

/** Notify listeners (main.ts refreshes completion candidates). */
export function notifyFilesChanged(): void {
  try { window.dispatchEvent(new CustomEvent('newtab:files-changed')); } catch { /* ignore */ }
}

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

// ---------- temporary (session-only) files ----------

interface TempFile extends FileMeta { blob: Blob }
const tempFiles = new Map<string, TempFile>();

export function setTempFile(name: string, blob: Blob): FileMeta {
  const now = new Date().toISOString();
  const meta: TempFile = {
    name, size: blob.size, type: blob.type || 'application/octet-stream',
    addedAt: now, lastUsed: now, temp: true, blob,
  };
  tempFiles.set(name, meta);
  notifyFilesChanged();
  return meta;
}

export function getTempFile(name: string): TempFile | undefined {
  return tempFiles.get(name);
}

export function listTempFiles(): FileMeta[] {
  return [...tempFiles.values()].map(({ blob: _b, ...m }) => m);
}

export function deleteTempFile(name: string): boolean {
  return tempFiles.delete(name);
}

export function clearTempFiles(): void {
  tempFiles.clear();
}

// ---------- persisted files (Dexie) ----------

function checkPerFile(size: number, limits: FileLimits): void {
  if (size > limits.maxFileBytes) {
    throw new Error(`ファイルが大きすぎます: ${fmtSize(size)}（1ファイル上限 ${fmtSize(limits.maxFileBytes)}）`);
  }
}

export async function totalStoredBytes(excludeName?: string): Promise<number> {
  const all = await db.files.toArray();
  return all.reduce((s, f) => s + (f.name === excludeName ? 0 : f.size), 0);
}

/** Capacity validation for a bulk import (ZIP), run during the import's
    VALIDATION phase — before any mutation or auto-backup. Same limits
    and same error style as saveFile's guards. Per-file: every incoming
    file must fit the per-file limit. Total: the RESULTING workspace
    total must fit — for 'replace' that is just the incoming sum; for
    'merge' it is the union by name (an incoming file overwrites a
    stored file of the same name, so the stored size is replaced, not
    added). Throws an explicit error on violation; callers must treat a
    throw as "change nothing". */
export async function checkImportCapacity(
  incoming: { name: string; size: number }[],
  mode: 'replace' | 'merge',
): Promise<void> {
  const limits = getFileLimits();
  for (const f of incoming) checkPerFile(f.size, limits);
  let total: number;
  if (mode === 'replace') {
    total = incoming.reduce((s, f) => s + f.size, 0);
  } else {
    const incomingNames = new Set(incoming.map((f) => f.name));
    const kept = (await db.files.toArray())
      .filter((f) => !incomingNames.has(f.name))
      .reduce((s, f) => s + f.size, 0);
    total = kept + incoming.reduce((s, f) => s + f.size, 0);
  }
  if (total > limits.maxTotalBytes) {
    throw new Error(`ワークスペース容量超過: 合計 ${fmtSize(total)}（上限 ${fmtSize(limits.maxTotalBytes)}）。不要なファイルを rm で削除してください`);
  }
}

/** Save (or overwrite) a file in the persisted workspace, with guards. */
export async function saveFile(name: string, blob: Blob): Promise<FileMeta> {
  const limits = getFileLimits();
  checkPerFile(blob.size, limits);
  const total = (await totalStoredBytes(name)) + blob.size;
  if (total > limits.maxTotalBytes) {
    throw new Error(`ワークスペース容量超過: 合計 ${fmtSize(total)}（上限 ${fmtSize(limits.maxTotalBytes)}）。不要なファイルを rm で削除してください`);
  }
  const now = new Date().toISOString();
  const rec: StoredFile = {
    name, size: blob.size, type: blob.type || 'application/octet-stream',
    addedAt: now, lastUsed: now, blob,
  };
  await db.files.put(rec);
  notifyFilesChanged();
  return { name, size: rec.size, type: rec.type, addedAt: now, lastUsed: now, temp: false };
}

/** Save a file either persisted or temp-only, per the temp flag. */
export async function loadBlob(name: string, blob: Blob, opts: { temp?: boolean } = {}): Promise<FileMeta> {
  if (opts.temp) {
    checkPerFile(blob.size, getFileLimits());
    return setTempFile(name, blob);
  }
  return saveFile(name, blob);
}

/** Load browser File objects (picker / drag & drop). Returns saved metas. */
export async function loadBrowserFiles(
  files: Iterable<File>, opts: { temp?: boolean } = {},
): Promise<FileMeta[]> {
  const out: FileMeta[] = [];
  for (const f of files) out.push(await loadBlob(f.name, f, opts));
  return out;
}

export async function listStoredFiles(): Promise<FileMeta[]> {
  const all = await db.files.toArray();
  return all
    .map((f) => ({ name: f.name, size: f.size, type: f.type, addedAt: f.addedAt, lastUsed: f.lastUsed, temp: false }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** All files visible to commands: persisted + temp, name-sorted. */
export async function listAllFiles(): Promise<FileMeta[]> {
  const stored = await listStoredFiles();
  const tempNames = new Set(listTempFiles().map((t) => t.name));
  // Resolution prefers temp (§ files.ts resolveFileBlob), so a temp file
  // shadowing a stored name is listed once — as the temp entry.
  const visibleStored = stored.filter((f) => !tempNames.has(f.name));
  return [...visibleStored, ...listTempFiles()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function getStoredFile(name: string): Promise<StoredFile | undefined> {
  return db.files.get(name);
}

/** Resolve a file by name to its Blob. Temp files take precedence over
    a stored file of the same name (the session load was the most recent
    explicit act). Updates lastUsed for stored files. */
export async function resolveFileBlob(name: string): Promise<{ blob: Blob; temp: boolean } | null> {
  const t = tempFiles.get(name);
  if (t) { t.lastUsed = new Date().toISOString(); return { blob: t.blob, temp: true }; }
  const rec = await db.files.get(name);
  if (!rec) return null;
  // Touch lastUsed via put (not Dexie update(), whose internal deep
  // clone can mangle Blob values in some environments).
  await db.files.put({ ...rec, lastUsed: new Date().toISOString() });
  return { blob: rec.blob, temp: false };
}

/** Resolve a file by name to its text content, or null if not found. */
export async function resolveFileText(name: string): Promise<string | null> {
  const r = await resolveFileBlob(name);
  if (!r) return null;
  return r.blob.text();
}

export async function fileExists(name: string): Promise<boolean> {
  if (tempFiles.has(name)) return true;
  return (await db.files.get(name)) !== undefined;
}

/** Delete a stored file; returns true if it existed. */
export async function deleteStoredFile(name: string): Promise<boolean> {
  const existed = (await db.files.get(name)) !== undefined;
  if (existed) await db.files.delete(name);
  return existed;
}

/** Delete from wherever the name lives (temp first). */
export async function removeFile(name: string): Promise<'temp' | 'stored' | 'both' | null> {
  const hadTemp = tempFiles.delete(name);
  const hadStored = await deleteStoredFile(name);
  if (hadTemp || hadStored) notifyFilesChanged();
  if (hadTemp && hadStored) return 'both';
  if (hadTemp) return 'temp';
  if (hadStored) return 'stored';
  return null;
}
