import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DexieHistoryStore, HISTORY_MAX } from '../src/terminal/history';
import { db, seedIfEmpty } from '../src/storage/db';

describe('Dexie history (schema v2; DB is now v3 after P4)', () => {
  it('persists across store instances (reload) and keeps v1 data intact', async () => {
    await seedIfEmpty(); // bangs seeded; links are NOT seeded (2026-12-13)
    const s1 = new DexieHistoryStore();
    await s1.add('help');
    await s1.add('theme dark');

    // A fresh store instance over the same DB = a page reload.
    const s2 = new DexieHistoryStore();
    expect(await s2.list()).toEqual(['theme dark', 'help']);
    expect(await s2.chronological()).toEqual(['help', 'theme dark']);

    // v1 data untouched by the v2/v3 upgrades; no seeded links (2026-12-13)
    expect(await db.bookmarks.count()).toBe(0);
    expect(await db.commandSettings.count()).toBe(8);
    expect(db.verno).toBe(4); // v4 = P5 userCommands table (additive; v1/v2/v3 data preserved)
  });

  it('enforces the cap (500 by default; small cap honoured)', async () => {
    const s = new DexieHistoryStore(3);
    for (const t of ['a', 'b', 'c', 'd', 'e']) await s.add(t);
    expect(await s.list()).toEqual(['e', 'd', 'c']);
    expect(HISTORY_MAX).toBe(500);
  });

  it('clear empties the history', async () => {
    const s = new DexieHistoryStore();
    await s.add('x');
    await s.clear();
    expect(await s.list()).toEqual([]);
  });
});
