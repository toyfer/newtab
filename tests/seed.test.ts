import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedIfEmpty } from '../src/storage/db';

// Seed removal (2026-12-13, job newtab-v2-ui): a fresh environment must
// start with ZERO links; bangs (command/search defaults, not links)
// still seed; pre-existing user bookmarks are never touched.
describe('seed behaviour', () => {
  beforeEach(async () => {
    await db.bookmarks.clear();
    await db.commandSettings.clear();
  });

  it('fresh environment: zero bookmarks after seeding', async () => {
    await seedIfEmpty();
    expect(await db.bookmarks.count()).toBe(0);
    expect(await db.commandSettings.count()).toBe(8);
  });

  it('existing user bookmarks are preserved untouched', async () => {
    await db.bookmarks.put({
      id: 'mine', title: 'mine', order: 0,
      links: [{ name: 'Example', url: 'https://example.com/', desc: 'x' }],
    });
    await seedIfEmpty();
    const groups = await db.bookmarks.toArray();
    expect(groups).toHaveLength(1);
    expect(groups[0].links[0].name).toBe('Example');
  });
});
