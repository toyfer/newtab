// P5 — QuickJS sandbox, user-defined commands, backup integration,
// editor syntax check, and the legacy plain-record restore path
// (p4fix review note B: previously only statically verified).
import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';
(globalThis as { Blob: unknown }).Blob = NodeBlob;
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/storage/db';
import {
  collectBackup, collectFullBackup, exportJSON, importJSON, restoreBackup, validateBackup,
} from '../src/storage/backup';
import { runScript, checkScriptSyntax } from '../src/runtime/sandbox';
import { runUserScript } from '../src/runtime/runner';
import {
  deleteUserCommand, listUserCommands, saveUserCommand, syncUserCommands, userCommandDef,
} from '../src/runtime/userCommands';
import { CommandRegistry } from '../src/terminal/registry';
import type { CommandContext, CommandResult } from '../src/terminal/types';
import help from '../src/commands/help';
import js from '../src/commands/js';

const ctx = {
  registry: { all: () => [], helpLines: () => [] },
} as unknown as CommandContext;

type Res = { text?: string; panel?: { title: string; lines?: string[] } };
async function runDef(def: { run: (c: CommandContext, a: string[]) => CommandResult | Promise<CommandResult> }, c: CommandContext, args: string[]): Promise<Res> {
  return (await def.run(c, args)) as Res;
}

beforeEach(async () => {
  await db.userCommands.clear();
  await db.bookmarks.clear();
  await db.widgetSettings.clear();
  await db.commandSettings.clear();
  await db.backups.clear();
  await db.files.clear();
  localStorage.clear();
});

describe('QuickJS sandbox contract', () => {
  it('runs print/args/result and exposes only the host API', async () => {
    const r = await runScript("print('hi ' + args[0]); print(typeof window, typeof document, typeof fetch, typeof XMLHttpRequest); 40 + 2", ['bob']);
    expect(r.error).toBeUndefined();
    expect(r.output[0]).toBe('hi bob');
    expect(r.output[1]).toBe('undefined undefined undefined undefined');
    expect(r.result).toBe('42');
  });

  it('cannot touch the page or user data even when it tries', async () => {
    const r = await runScript("globalThis.leaked = 1; document.title = 'x';", []);
    expect(r.error).toBeTruthy();
    expect((globalThis as Record<string, unknown>).leaked).toBeUndefined();
  });

  it('surfaces syntax and runtime errors as data, not throws', async () => {
    const syn = await runScript('print(', []);
    expect(syn.error).toBeTruthy();
    const rt = await runScript("throw new Error('boom')", []);
    expect(rt.error).toContain('boom');
  });

  it('kills an infinite loop at the time limit', async () => {
    const started = Date.now();
    const r = await runUserScript('while (true) {}', [], { timeoutMs: 300 });
    expect(r.timedOut).toBe(true);
    expect(r.error).toContain('タイムアウト');
    expect(Date.now() - started).toBeLessThan(10000);
  }, 15000);

  it('enforces the memory limit', async () => {
    const r = await runScript("const a = []; while (true) { a.push(new Array(10000).fill('x')); }", [], { timeoutMs: 5000, memoryLimitBytes: 4 * 1024 * 1024 });
    expect(r.error).toBeTruthy();
  }, 15000);

  it('panel() crosses the boundary as a panel payload', async () => {
    const r = await runScript("panel('T', 'l1', 'l2')", []);
    expect(r.panel).toEqual({ title: 'T', lines: ['l1', 'l2'] });
  });
});

describe('syntax check (editor gate)', () => {
  it('accepts valid code and rejects invalid code', async () => {
    expect(await checkScriptSyntax("print('ok')")).toBeNull();
    expect(await checkScriptSyntax('print(')).toBeTruthy();
  });

  it('saveUserCommand refuses syntactically invalid code and stores nothing', async () => {
    await expect(saveUserCommand({ name: 'bad', description: 'x', code: 'print(' }, ['help']))
      .rejects.toThrow(/構文エラー/);
    expect(await listUserCommands()).toEqual([]);
  });

  it('refuses builtin name collisions and bad names', async () => {
    await expect(saveUserCommand({ name: 'help', description: 'x', code: 'print(1)' }, ['help']))
      .rejects.toThrow(/組み込み/);
    await expect(saveUserCommand({ name: '1bad', description: 'x', code: 'print(1)' }, []))
      .rejects.toThrow();
  });
});

describe('user-defined commands', () => {
  it('define → run → persistence across reload (Dexie round-trip)', async () => {
    await saveUserCommand({ name: 'greet', description: '挨拶する', code: "print('hello ' + (args[0] ?? 'world'))" }, ['help', 'js']);
    // Simulate reload: a fresh registry synced purely from Dexie.
    const registry = new CommandRegistry();
    const recs = await syncUserCommands(registry);
    expect(recs.map((r) => r.name)).toEqual(['greet']);
    const def = registry.find('greet');
    expect(def?.userDefined).toBe(true);
    const res = await runDef(def!, ctx, ['muse']);
    expect(res.text).toBe('hello muse');
    // Raw Dexie row is the stored definition itself.
    const row = await db.userCommands.get('greet');
    expect(row?.code).toContain('hello');
  });

  it('user command panel output uses the built-in panel contract', async () => {
    const def = userCommandDef({ name: 'p', description: 'd', code: "panel('T','a')", updatedAt: 'x' });
    const res = await runDef(def, ctx, []);
    expect(res.panel).toEqual({ title: 'T', lines: ['a'] });
  });

  it('script errors in a user command become a text line, not a throw', async () => {
    const def = userCommandDef({ name: 'e', description: 'd', code: "throw new Error('zzz')", updatedAt: 'x' });
    const res = await runDef(def, ctx, []);
    expect(res.text).toContain('error:');
    expect(res.text).toContain('zzz');
  });

  it('help and completion include user commands, distinctly marked', async () => {
    const registry = new CommandRegistry();
    registry.registerAll([help]);
    await saveUserCommand({ name: 'greet', description: '挨拶する', code: 'print(1)' }, ['help']);
    await syncUserCommands(registry);
    const lines = registry.helpLines();
    expect(lines.some((l) => l.startsWith('greet') && l.includes('[user]'))).toBe(true);
    expect(lines.some((l) => l.startsWith('help') && !l.includes('[user]'))).toBe(true);
    const cand = registry.completions().find((c) => c.value === 'greet');
    expect(cand?.label).toContain('[user]');
    // help command itself lists it too.
    const helpCtx = { ...ctx, registry: { all: () => registry.all(), helpLines: () => registry.helpLines() } } as CommandContext;
    const res = await runDef(help, helpCtx, []);
    expect(res.panel?.lines?.some((l) => l.includes('greet') && l.includes('[user]'))).toBe(true);
  });

  it('delete removes the command from Dexie and the registry', async () => {
    const registry = new CommandRegistry();
    await saveUserCommand({ name: 'gone', description: 'd', code: 'print(1)' }, []);
    await syncUserCommands(registry);
    expect(registry.find('gone')).toBeTruthy();
    await deleteUserCommand('gone');
    await syncUserCommands(registry);
    expect(registry.find('gone')).toBeUndefined();
  });
});

describe('js command', () => {
  it('runs ad-hoc code through the sandbox', async () => {
    const res = await runDef(js, ctx, ['print(1', '+', '2)']);
    // args are joined with spaces: "print(1 + 2)"
    expect(res.text).toBe('3');
  });
});

describe('backup integration (P5)', () => {
  it('JSON backup round-trips user commands', async () => {
    await saveUserCommand({ name: 'greet', description: '挨拶', code: "print('hi')" }, []);
    const text = await (await exportJSON()).text();
    const parsed = validateBackup(JSON.parse(text));
    expect(parsed.userCommands?.map((u) => u.name)).toEqual(['greet']);
    await db.userCommands.clear();
    await importJSON(text, 'replace');
    expect((await listUserCommands()).map((u) => u.name)).toEqual(['greet']);
  });

  it('an old backup without userCommands still imports and leaves existing user commands untouched', async () => {
    await saveUserCommand({ name: 'keep', description: '残る', code: 'print(1)' }, []);
    const oldBackup = {
      app: 'newtab', schema_version: 1, exported_at: '2026-01-01T00:00:00.000Z',
      settings: {}, bookmarks: [], widgets: [], commands: [], workspace: {},
    };
    await importJSON(JSON.stringify(oldBackup), 'replace');
    expect((await listUserCommands()).map((u) => u.name)).toEqual(['keep']);
  });

  it('collectBackup always carries userCommands (ZIP manifest reuses it)', async () => {
    await saveUserCommand({ name: 'z1', description: 'd', code: 'print(1)' }, []);
    const b = await collectBackup();
    expect(b.userCommands?.map((u) => u.name)).toEqual(['z1']);
  });
});

describe('legacy plain-record restore (finishing A / p4fix note B)', () => {
  it('restores settings-side data only and does NOT touch files', async () => {
    // A workspace file that must survive the restore untouched.
    await db.files.put({
      name: 'keep.txt', size: 4, type: 'text/plain',
      addedAt: '2026-01-01T00:00:00.000Z', lastUsed: '2026-01-01T00:00:00.000Z',
      blob: new Blob(['keep']),
    });
    await db.bookmarks.put({ id: 'new', title: '現在', order: 0, links: [] });
    // A legacy plain BackupFile record (as JSON-import auto-backups store).
    const legacy = {
      app: 'newtab', schema_version: 1, exported_at: '2025-12-31T00:00:00.000Z',
      settings: {},
      bookmarks: [{ id: 'old', title: '旧', order: 0, links: [{ name: 'Ex', url: 'https://example.com/', desc: 'd' }] }],
      widgets: [], commands: [], workspace: {},
    };
    await restoreBackup({ createdAt: '2025-12-31T00:00:00.000Z', reason: 'pre-import (replace)', data: legacy });
    const groups = await db.bookmarks.toArray();
    expect(groups.map((g) => g.id)).toEqual(['old']);
    const files = await db.files.toArray();
    expect(files.map((f) => f.name)).toEqual(['keep.txt']);
    expect(await files[0].blob.text()).toBe('keep');
  });

  it('a full snapshot record restores files too (contrast case)', async () => {
    await db.files.put({
      name: 'doomed.txt', size: 6, type: 'text/plain',
      addedAt: '2026-01-01T00:00:00.000Z', lastUsed: '2026-01-01T00:00:00.000Z',
      blob: new Blob(['doomed']),
    });
    const snapshot = await collectFullBackup();
    // Mutate current state, then restore the snapshot.
    await db.files.clear();
    await restoreBackup({ createdAt: '2026-01-02T00:00:00.000Z', reason: 'pre-zip-import (replace)', data: snapshot });
    const files = await db.files.toArray();
    expect(files.map((f) => f.name)).toEqual(['doomed.txt']);
  });
});
