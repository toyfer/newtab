// db.ts — Dexie schema for newtab v2.
// DB name is namespaced `newtab-v2` because all suite tools share the
// toyfer.github.io origin. v1 tables are fixed by DESIGN.md §3.5:
// bookmarks / widgetSettings / commandSettings / backups.
// (history arrives in version(2) at P2, files in version(3) at P4.)

import Dexie, { type Table } from 'dexie';

export interface BookmarkLink {
  name: string;
  url: string;
  desc: string;
  mono?: string;
}

export interface BookmarkGroup {
  id: string;
  title: string;
  subtle?: boolean;
  order: number;
  links: BookmarkLink[];
}

export interface WidgetSetting {
  id: string; // widget id
  params: Record<string, unknown>;
}

export interface CommandSetting {
  key: string; // bang key
  template: string;
}

export interface BackupRecord {
  id?: number;
  createdAt: string;
  reason: string;
  data: unknown;
}

export interface HistoryRecord {
  id?: number;
  text: string;
  createdAt: string;
}

/** P4: a workspace file stored as a Blob plus metadata (§3.4). */
export interface StoredFile {
  name: string; // primary key — commands refer to files BY NAME (§3.4)
  size: number;
  type: string; // MIME type
  addedAt: string;
  lastUsed: string;
  blob: Blob;
}

/** P5: a user-defined command — JS source the user wrote, registered as
    a named command alongside the built-ins (DESIGN.md §5-P5). */
export interface UserCommand {
  name: string; // primary key, lowercase command name
  description: string;
  code: string;
  updatedAt: string;
}

export class NewtabDB extends Dexie {
  bookmarks!: Table<BookmarkGroup, string>;
  widgetSettings!: Table<WidgetSetting, string>;
  commandSettings!: Table<CommandSetting, string>;
  backups!: Table<BackupRecord, number>;
  history!: Table<HistoryRecord, number>;
  files!: Table<StoredFile, string>;
  userCommands!: Table<UserCommand, string>;

  constructor(name = 'newtab-v2') {
    super(name);
    this.version(1).stores({
      bookmarks: 'id, order',
      widgetSettings: 'id',
      commandSettings: 'key',
      backups: '++id, createdAt',
    });
    // P2: history table added in version(2) (§3.5 plan). The v1 tables
    // are inherited unchanged; existing v1 data is preserved by Dexie's
    // version upgrade (no upgrade function needed for an additive table).
    this.version(2).stores({
      history: '++id, createdAt',
    });
    // P4: files table added in version(3) (§3.5 plan). Additive only —
    // v1/v2 tables are inherited unchanged and existing data is
    // preserved by Dexie's version upgrade (no upgrade fn needed).
    this.version(3).stores({
      files: 'name, addedAt',
    });
    // P5: userCommands table added in version(4) (§5-P5). Additive only.
    this.version(4).stores({
      userCommands: 'name, updatedAt',
    });
  }
}

export const db = new NewtabDB();

/** v1 bang dataset, seeded into commandSettings (dispatch itself is P2;
    P1's minimal search box reads the same table). */
export const SEED_BANGS: CommandSetting[] = [
  { key: 'g', template: 'https://www.google.com/search?q={q}' },
  { key: 'y', template: 'https://www.youtube.com/results?search_query={q}' },
  { key: 'gh', template: 'https://github.com/search?q={q}' },
  { key: 'w', template: 'https://ja.wikipedia.org/w/index.php?search={q}' },
  { key: 'm', template: 'https://www.google.com/maps/search/{q}' },
  { key: 'z', template: 'https://toyfer.github.io/zengin-search/' },
  { key: 'p', template: 'https://toyfer.github.io/postal-search/' },
  { key: 'a', template: 'https://toyfer.github.io/abr-address-normalizer/' },
];

/** Seed bangs on first run only.
    Links are NOT seeded (2026-12-13, job newtab-v2-ui): a fresh
    environment starts with zero bookmarks so people other than the
    author can use the page. Existing stored bookmarks are untouched —
    this only ever fills an empty commandSettings table. */
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.commandSettings, async () => {
    if ((await db.commandSettings.count()) === 0) {
      await db.commandSettings.bulkPut(SEED_BANGS);
    }
  });
}
