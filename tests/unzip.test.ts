// unzip command (job newtab-completion-unzip, 2026-12-13): extraction
// into the workspace with plan-then-write capacity guards, flattening,
// no-overwrite skips, --temp, and normal-file behaviour of the results.
import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';
(globalThis as { Blob: unknown }).Blob = NodeBlob;
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/storage/db';
import { exportZIP, parseZipBackup } from '../src/storage/backup';
import {
  clearTempFiles, listAllFiles, resolveFileText, saveFile, setFileLimits, setTempFile,
} from '../src/workspace/files';
import type { CommandContext, CommandResult } from '../src/terminal/types';
import unzip, { planUnzip } from '../src/commands/unzip';
import csv from '../src/commands/csv';

const ctx = {} as CommandContext;
type Res = { text?: string; panel?: { title: string; lines?: string[] } };
async function run(def: { run: (c: CommandContext, a: string[]) => CommandResult | Promise<CommandResult> }, args: string[]): Promise<Res> {
  return (await def.run(ctx, args)) as Res;
}
const panelText = (r: Res) => `${r.panel?.title ?? ''}\n${(r.panel?.lines ?? []).join('\n')}`;
const blobOf = (s: string, type = 'text/plain') => new Blob([s], { type });

async function saveZip(name: string, entries: Record<string, Uint8Array | string>): Promise<void> {
  const rec: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(entries)) rec[k] = typeof v === 'string' ? strToU8(v) : v;
  const bytes = zipSync(rec);
  await saveFile(name, new Blob([bytes as BlobPart], { type: 'application/zip' }));
}

beforeEach(async () => {
  await db.files.clear();
  clearTempFiles();
  localStorage.removeItem('newtab-v2:file-limits');
});

describe('planUnzip (pure guard planning)', () => {
  const limits = { maxFileBytes: 10, maxTotalBytes: 24 };
  it('skips directories, duplicates, existing, per-file and total overflows with reasons', () => {
    const plan = planUnzip([
      { name: 'dir/', size: 0 },
      { name: 'dir/a.txt', size: 5 },
      { name: 'other/a.txt', size: 5 },
      { name: 'kept.txt', size: 5 },
      { name: 'big.bin', size: 11 },
      { name: 'b.txt', size: 10 },
      { name: 'c.txt', size: 10 },
    ], new Set(['kept.txt']), limits, 0);
    const by = Object.fromEntries(plan.map((p) => [p.entry, p]));
    expect(by['dir/']).toMatchObject({ action: 'skip' });
    expect(by['dir/'].reason).toContain('ディレクトリ');
    expect(by['dir/a.txt']).toMatchObject({ action: 'extract', name: 'a.txt' });
    expect(by['other/a.txt'].action).toBe('skip');
    expect(by['other/a.txt'].reason).toContain('重複');
    expect(by['kept.txt'].reason).toContain('同名ファイル');
    expect(by['big.bin'].reason).toContain('1ファイル上限');
    expect(by['b.txt']).toMatchObject({ action: 'extract' }); // total 15
    expect(by['c.txt'].reason).toContain('容量上限'); // 15 + 10 > 24
  });
});

describe('unzip command', () => {
  it('extracts flattened, skips directories / duplicates / existing, and reports reasons', async () => {
    await saveFile('exists.txt', blobOf('original'));
    await saveZip('arc.zip', {
      'a.txt': 'hello',
      'dir/b.txt': 'world',
      'dir/': '',
      'x/dup.txt': 'one',
      'y/dup.txt': 'two',
      'exists.txt': 'overwrite attempt',
      'data.csv': 'name,age\nTanaka,30',
    });
    const r = await run(unzip, ['arc.zip']);
    const text = panelText(r);
    expect(r.panel?.title).toContain('展開 4 件');
    expect(r.panel?.title).toContain('スキップ 3 件');
    expect(text).toContain('ディレクトリ');
    expect(text).toContain('重複');
    expect(text).toContain('同名ファイル');
    const names = (await listAllFiles()).map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['a.txt', 'b.txt', 'dup.txt', 'data.csv', 'exists.txt']));
    // Existing file is NOT overwritten; first duplicate wins.
    expect(await resolveFileText('exists.txt')).toBe('original');
    expect(await resolveFileText('dup.txt')).toBe('one');
    expect(await resolveFileText('b.txt')).toBe('world');
    // Extracted files behave as normal workspace files for P3 commands.
    const csvRes = await run(csv, ['check', 'data.csv']);
    expect(JSON.stringify(csvRes)).toContain('行数: 2');
  });

  it('--temp extracts as session-only files', async () => {
    await saveZip('arc.zip', { 't.txt': 'temp body' });
    const r = await run(unzip, ['arc.zip', '--temp']);
    expect(r.panel?.title).toContain('[temp]');
    const files = await listAllFiles();
    expect(files.find((f) => f.name === 't.txt')?.temp).toBe(true);
    expect(await db.files.get('t.txt')).toBeUndefined();
    expect(await resolveFileText('t.txt')).toBe('temp body');
  });

  it('honours configured per-file and total limits, skipping with reasons', async () => {
    // The archive itself rides as a temp file so the tiny test limits
    // apply to the extracted entries, not to storing the archive.
    const rec = { 'small.txt': strToU8('abc'), 'big.txt': strToU8('x'.repeat(150)), 'mid.txt': strToU8('y'.repeat(100)), 'more.txt': strToU8('z'.repeat(50)) };
    setTempFile('arc.zip', new Blob([zipSync(rec) as BlobPart], { type: 'application/zip' }));
    setFileLimits({ maxFileBytes: 100, maxTotalBytes: 120 });
    const r = await run(unzip, ['arc.zip']);
    const text = panelText(r);
    expect(text).toContain('1ファイル上限');
    expect(text).toContain('容量上限');
    const names = (await listAllFiles()).map((f) => f.name);
    expect(names).toContain('small.txt');
    expect(names).toContain('mid.txt');
    expect(names).not.toContain('big.txt');
    expect(names).not.toContain('more.txt');
  });

  it('extracted files are included in ZIP backup export', async () => {
    await saveZip('arc.zip', { 'kept.txt': 'payload' });
    await run(unzip, ['arc.zip']);
    const bytes = new Uint8Array(await (await exportZIP()).arrayBuffer());
    const parsed = parseZipBackup(bytes);
    expect(parsed.files.map((f) => f.meta.name)).toContain('kept.txt');
  });

  it('missing file and non-zip input are contained errors', async () => {
    expect((await run(unzip, ['nope.zip'])).text).toContain('unzip: error:');
    await saveFile('not.zip', blobOf('definitely not a zip'));
    expect((await run(unzip, ['not.zip'])).text).toContain('unzip: error:');
    expect((await run(unzip, [])).text).toContain('unzip: error:');
  });
});
