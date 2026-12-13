// P4 file workspace — Dexie v3 migration, file save/list/delete,
// capacity guards, file arguments for P3 commands, temp loads (never
// persisted), the zip command, and the ZIP full-backup round-trip.
import 'fake-indexeddb/auto';
// jsdom's Blob is not structured-cloneable by fake-indexeddb (it round-
// trips as an empty object), while real browsers clone Blobs in
// IndexedDB natively. Use Node's Blob in this test file so Blob storage
// behaves as it does in a browser.
import { Blob as NodeBlob } from 'node:buffer';
(globalThis as { Blob: unknown }).Blob = NodeBlob;
import Dexie from 'dexie';
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, NewtabDB } from '../src/storage/db';
import { collectBackup, exportZIP, importJSON, importZIP, parseZipBackup, restoreBackup } from '../src/storage/backup';
import {
  clearTempFiles, getFileLimits, listAllFiles, loadBlob, removeFile,
  resolveFileText, saveFile, setFileLimits, setTempFile,
} from '../src/workspace/files';
import { sha256Hex } from '../src/commands/hash';
import type { CommandContext, CommandResult } from '../src/terminal/types';
import csv from '../src/commands/csv';
import json from '../src/commands/json';
import ls from '../src/commands/ls';
import rm from '../src/commands/rm';
import zip from '../src/commands/zip';
import { isTempFlag } from '../src/commands/load';

const ctx = {} as CommandContext;
type Res = { text?: string; panel?: { title: string; lines?: string[] } };
async function run(def: { run: (c: CommandContext, a: string[]) => CommandResult | Promise<CommandResult> }, args: string[]): Promise<Res> {
  return (await def.run(ctx, args)) as Res;
}
const panelText = (r: Res) => `${r.panel?.title ?? ''}\n${(r.panel?.lines ?? []).join('\n')}`;
const blobOf = (s: string, type = 'text/plain') => new Blob([s], { type });

beforeEach(async () => {
  await db.files.clear();
  await db.bookmarks.clear();
  await db.backups.clear();
  clearTempFiles();
  localStorage.removeItem('newtab-v2:file-limits');
});

describe('Dexie v3 migration', () => {
  it('preserves v1/v2 data (bookmarks + history) when upgrading to v3', async () => {
    const name = 'newtab-v2-migration-test';
    await Dexie.delete(name);
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      bookmarks: 'id, order', widgetSettings: 'id', commandSettings: 'key', backups: '++id, createdAt',
    });
    legacy.version(2).stores({ history: '++id, createdAt' });
    await legacy.open();
    await legacy.table('bookmarks').put({
      id: 'g1', title: '旧データ', order: 0,
      links: [{ name: 'Example', url: 'https://example.com/', desc: 'x' }],
    });
    await legacy.table('history').add({ text: 'help', createdAt: '2026-01-01T00:00:00.000Z' });
    await legacy.table('commandSettings').put({ key: 'g', template: 'https://www.google.com/search?q={q}' });
    legacy.close();

    const upgraded = new NewtabDB(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(4); // P5: v4 adds the userCommands table (additive)
    const groups = await upgraded.bookmarks.toArray();
    expect(groups).toHaveLength(1);
    expect(groups[0].links[0].name).toBe('Example');
    expect(await upgraded.history.count()).toBe(1);
    expect(await upgraded.commandSettings.count()).toBe(1);
    expect(await upgraded.files.count()).toBe(0);
    // files table is usable after migration
    await upgraded.files.put({
      name: 'a.txt', size: 1, type: 'text/plain',
      addedAt: '2026-01-01T00:00:00.000Z', lastUsed: '2026-01-01T00:00:00.000Z', blob: blobOf('x'),
    });
    expect(await upgraded.files.count()).toBe(1);
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe('file workspace (persisted)', () => {
  it('save / list / resolve / delete with metadata', async () => {
    const meta = await saveFile('budget.csv', blobOf('a,b\n1,2', 'text/csv'));
    expect(meta.size).toBe(7);
    expect(meta.type).toBe('text/csv');
    expect(meta.temp).toBe(false);
    expect(meta.addedAt).toBeTruthy();

    const listed = await listAllFiles();
    expect(listed.map((f) => f.name)).toEqual(['budget.csv']);
    expect(await resolveFileText('budget.csv')).toBe('a,b\n1,2');
    expect(await resolveFileText('missing.txt')).toBeNull();

    expect(await removeFile('budget.csv')).toBe('stored');
    expect(await listAllFiles()).toEqual([]);
    expect(await removeFile('budget.csv')).toBeNull();
  });

  it('ls command lists files and rm command deletes by name', async () => {
    await saveFile('notes.txt', blobOf('hello'));
    const r = await run(ls, []);
    expect(panelText(r)).toContain('notes.txt');
    expect(panelText(r)).toContain('5 B');
    expect((await run(rm, ['notes.txt'])).text).toContain('削除しました');
    expect((await run(rm, ['notes.txt'])).text).toContain('rm: error:');
    expect((await run(ls, [])).text).toContain('ファイルはありません');
  });

  it('capacity guard: per-file limit is an explicit error', async () => {
    setFileLimits({ maxFileBytes: 4, maxTotalBytes: 1000 });
    await expect(saveFile('big.txt', blobOf('12345'))).rejects.toThrow(/大きすぎます/);
    expect(await db.files.count()).toBe(0);
  });

  it('capacity guard: total limit is an explicit error', async () => {
    setFileLimits({ maxFileBytes: 1000, maxTotalBytes: 10 });
    await saveFile('a.txt', blobOf('123456'));
    await expect(saveFile('b.txt', blobOf('12345'))).rejects.toThrow(/容量超過/);
    expect(await db.files.count()).toBe(1);
    // overwriting the same name does not double-count
    await saveFile('a.txt', blobOf('1234567890'));
    expect(getFileLimits().maxTotalBytes).toBe(10);
  });
});

describe('P3 commands accept file arguments', () => {
  it('csv check reads a stored file by name', async () => {
    await saveFile('budget.csv', blobOf('name,age\nTanaka,30\nSato,25', 'text/csv'));
    const r = await run(csv, ['check', 'budget.csv']);
    expect(panelText(r)).toContain('列数: 2');
    expect(panelText(r)).toContain('データ 2');
    const sum = await run(csv, ['sum', 'age', 'budget.csv']);
    expect(sum.text).toContain('55');
  });

  it('json format/validate read a stored file by name', async () => {
    await saveFile('data.json', blobOf('{"a":1,"b":[2,3]}', 'application/json'));
    const r = await run(json, ['data.json']);
    expect(r.text).toContain('"a": 1');
    expect((await run(json, ['validate', 'data.json'])).text).toContain('妥当');
  });

  it('pasted text still works when no file matches', async () => {
    const r = await run(csv, ['check', 'a,b\n1,2']);
    expect(panelText(r)).toContain('列数: 2');
    expect((await run(json, ['{"x":true}'])).text).toContain('"x": true');
  });
});

describe('temporary load (§6 Q4)', () => {
  it('temp files are usable as arguments but NEVER written to Dexie', async () => {
    await loadBlob('scratch.csv', blobOf('x,y\n1,2', 'text/csv'), { temp: true });
    expect(await db.files.count()).toBe(0);
    expect(await resolveFileText('scratch.csv')).toBe('x,y\n1,2');
    const r = await run(csv, ['check', 'scratch.csv']);
    expect(panelText(r)).toContain('列数: 2');
    // Still nothing persisted after use.
    expect(await db.files.count()).toBe(0);
  });

  it('temp files are visibly distinguished in ls output', async () => {
    await saveFile('kept.txt', blobOf('k'));
    setTempFile('scratch.txt', blobOf('s'));
    const r = await run(ls, []);
    const t = panelText(r);
    expect(t).toContain('[temp] scratch.txt');
    expect(t).not.toContain('[temp] kept.txt');
    expect(t).toContain('kept.txt');
  });

  it('temp files are gone after the session store is cleared (reload equivalent)', async () => {
    setTempFile('once.txt', blobOf('1'));
    clearTempFiles(); // what a reload does: in-memory map is fresh/empty
    expect(await resolveFileText('once.txt')).toBeNull();
    expect(await db.files.get('once.txt')).toBeUndefined();
  });

  it('load --temp flag parsing', () => {
    expect(isTempFlag('--temp')).toBe(true);
    expect(isTempFlag('temp')).toBe(true);
    expect(isTempFlag('budget.csv')).toBe(false);
  });
});

describe('zip command', () => {
  it('lists the contents of a stored zip by name', async () => {
    const bytes = zipSync({ 'a.txt': strToU8('hello'), 'dir/b.txt': strToU8('world!') });
    await saveFile('arc.zip', new Blob([bytes as BlobPart], { type: 'application/zip' }));
    const r = await run(zip, ['list', 'arc.zip']);
    const t = panelText(r);
    expect(t).toContain('a.txt');
    expect(t).toContain('dir/b.txt');
    expect(t).toContain('2 件');
  });

  it('non-zip stored file is a contained error', async () => {
    await saveFile('not.zip', blobOf('definitely not a zip'));
    expect((await run(zip, ['not.zip'])).text).toContain('zip: error:');
    expect((await run(zip, ['missing.zip'])).text).toContain('zip: error:');
  });
});

describe('ZIP full backup (§3.5 fixed procedure)', () => {
  it('export → wipe → import round-trip preserves file bytes (hash equality)', async () => {
    const content = 'name,age\nTanaka,30\nSato,25\n';
    await saveFile('budget.csv', blobOf(content, 'text/csv'));
    await db.bookmarks.put({
      id: 'g1', title: '仕事', order: 0,
      links: [{ name: 'Example', url: 'https://example.com/', desc: 'x' }],
    });
    const before = sha256Hex(new TextEncoder().encode(content));

    const zipBlob = await exportZIP();
    const bytes = new Uint8Array(await zipBlob.arrayBuffer());

    // wipe
    await db.files.clear();
    await db.bookmarks.clear();
    expect(await db.files.count()).toBe(0);

    await importZIP(bytes, 'replace');
    const restored = await resolveFileText('budget.csv');
    expect(restored).toBe(content);
    expect(sha256Hex(new TextEncoder().encode(restored!))).toBe(before);
    const groups = await db.bookmarks.toArray();
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe('仕事');
    // auto-backup of the (wiped) pre-import state was recorded
    expect(await db.backups.count()).toBeGreaterThan(0);
  });

  it('merge mode keeps existing files and adds imported ones', async () => {
    await saveFile('only-import.csv', blobOf('i,j\n3,4', 'text/csv'));
    const bytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.clear();
    await saveFile('only-local.txt', blobOf('local'));
    await importZIP(bytes, 'merge');
    expect(await resolveFileText('only-local.txt')).toBe('local');
    expect(await resolveFileText('only-import.csv')).toBe('i,j\n3,4');
  });

  it('validation failure changes nothing (bad zip / tampered manifest)', async () => {
    await saveFile('keep.txt', blobOf('precious'));
    await db.bookmarks.put({ id: 'g1', title: 'keep', order: 0, links: [] });
    const backupsBefore = await db.backups.count();

    await expect(importZIP(new Uint8Array([1, 2, 3]), 'replace')).rejects.toThrow();
    // structurally a zip, but the manifest lies about the file size
    const tampered = zipSync({
      'backup.json': strToU8(JSON.stringify({
        ...(await collectBackup()),
        files: [{ entry: 'files/0', name: 'x.txt', size: 999, type: 'text/plain', addedAt: 't', lastUsed: 't' }],
      })),
      'files/0': strToU8('abc'),
    });
    expect(() => parseZipBackup(tampered)).toThrow(/一致しません/);
    await expect(importZIP(tampered, 'replace')).rejects.toThrow();

    expect(await resolveFileText('keep.txt')).toBe('precious');
    expect(await db.bookmarks.count()).toBe(1);
    expect(await db.backups.count()).toBe(backupsBefore);
  });

  it('restore after replace import returns file bodies intact (review B)', async () => {
    // Incoming ZIP state: only incoming.txt.
    await saveFile('incoming.txt', blobOf('incoming-body'));
    const zipBytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.clear();

    // Pre-import state: doomed.txt, which the replace import will delete.
    const content = 'name,age\nDoomed,99\n';
    await saveFile('doomed.txt', blobOf(content));
    const before = sha256Hex(new TextEncoder().encode(content));

    await importZIP(zipBytes, 'replace');
    expect(await resolveFileText('doomed.txt')).toBeNull();
    expect(await resolveFileText('incoming.txt')).toBe('incoming-body');

    // The auto-backup taken by that import must restore the deleted
    // file's BODY, not just its metadata/settings side.
    const records = await db.backups.toArray();
    expect(records.length).toBeGreaterThan(0);
    await restoreBackup(records[records.length - 1]);
    const restored = await resolveFileText('doomed.txt');
    expect(restored).toBe(content);
    expect(sha256Hex(new TextEncoder().encode(restored!))).toBe(before);
    expect(await resolveFileText('incoming.txt')).toBeNull();
  });

  it('oversized ZIP import (per-file) is rejected with state unchanged (review C)', async () => {
    await saveFile('keep.txt', blobOf('precious'));
    await saveFile('big.txt', blobOf('x'.repeat(100)));
    const zipBytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.delete('big.txt');
    const backupsBefore = await db.backups.count();

    setFileLimits({ maxFileBytes: 50, maxTotalBytes: 50 * 1024 * 1024 });
    await expect(importZIP(zipBytes, 'replace')).rejects.toThrow(/大きすぎます/);

    expect(await resolveFileText('keep.txt')).toBe('precious');
    expect(await db.files.count()).toBe(1);
    expect(await db.backups.count()).toBe(backupsBefore);
  });

  it('oversized ZIP import (total, replace) is rejected with state unchanged (review C)', async () => {
    await saveFile('keep.txt', blobOf('precious'));
    await saveFile('a.txt', blobOf('a'.repeat(60)));
    await saveFile('b.txt', blobOf('b'.repeat(60)));
    const zipBytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.delete('a.txt');
    await db.files.delete('b.txt');
    const backupsBefore = await db.backups.count();

    setFileLimits({ maxFileBytes: 1000, maxTotalBytes: 100 });
    await expect(importZIP(zipBytes, 'replace')).rejects.toThrow(/容量超過/);

    expect(await resolveFileText('keep.txt')).toBe('precious');
    expect(await db.files.count()).toBe(1);
    expect(await db.backups.count()).toBe(backupsBefore);
  });

  it('oversized ZIP import (total, merge counts the resulting union) is rejected (review C)', async () => {
    await saveFile('inc.txt', blobOf('i'.repeat(60)));
    const zipBytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.clear();
    await saveFile('local.txt', blobOf('l'.repeat(60)));
    const backupsBefore = await db.backups.count();

    // Neither side alone exceeds 100 B, but the merged result (120 B) does.
    setFileLimits({ maxFileBytes: 1000, maxTotalBytes: 100 });
    await expect(importZIP(zipBytes, 'merge')).rejects.toThrow(/容量超過/);
    expect(await resolveFileText('local.txt')).toBe('l'.repeat(60));
    expect(await db.files.count()).toBe(1);
    expect(await db.backups.count()).toBe(backupsBefore);

    // Overwriting the same name in merge replaces (not adds) its size:
    // a 60 B incoming file over a stored 60 B file of the same name fits
    // the 100 B total limit (union = 60 B, not 120 B).
    setFileLimits({ maxFileBytes: 1000, maxTotalBytes: 50 * 1024 * 1024 });
    await db.files.clear();
    await saveFile('same.txt', blobOf('s'.repeat(60)));
    const zip2 = new Uint8Array(await (await exportZIP()).arrayBuffer());
    await db.files.clear();
    await saveFile('same.txt', blobOf('o'.repeat(60)));
    setFileLimits({ maxFileBytes: 1000, maxTotalBytes: 100 });
    await importZIP(zip2, 'merge');
    expect(await resolveFileText('same.txt')).toBe('s'.repeat(60));
  });

  it('P1 JSON backup still works alongside ZIP', async () => {
    await db.bookmarks.put({ id: 'g1', title: 'json側', order: 0, links: [] });
    const data = await collectBackup();
    await db.bookmarks.clear();
    await importJSON(JSON.stringify(data), 'replace');
    const groups = await db.bookmarks.toArray();
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe('json側');
  });
});
