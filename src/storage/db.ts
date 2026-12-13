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

export class NewtabDB extends Dexie {
  bookmarks!: Table<BookmarkGroup, string>;
  widgetSettings!: Table<WidgetSetting, string>;
  commandSettings!: Table<CommandSetting, string>;
  backups!: Table<BackupRecord, number>;
  history!: Table<HistoryRecord, number>;

  constructor() {
    super('newtab-v2');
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
  }
}

export const db = new NewtabDB();

/** v1 seed dataset: 3 groups / 11 links, order matters (suite tools first). */
export const SEED_BOOKMARKS: BookmarkGroup[] = [
  {
    id: 'tools',
    title: 'ツール',
    order: 0,
    links: [
      { name: '全銀コード検索', url: 'https://toyfer.github.io/zengin-search/', desc: '金融機関・支店コード' },
      { name: '住所正規化', url: 'https://toyfer.github.io/abr-address-normalizer/', desc: 'ABR 正規表記に変換' },
      { name: '郵便番号検索', url: 'https://toyfer.github.io/postal-search/', desc: '郵便番号・住所の検索' },
    ],
  },
  {
    id: 'frequent',
    title: 'よく使う',
    order: 1,
    links: [
      { name: 'GitHub', url: 'https://github.com/', desc: 'リポジトリ', mono: 'GH' },
      { name: 'Gmail', url: 'https://mail.google.com/', desc: 'メール', mono: 'GM' },
      { name: 'Google カレンダー', url: 'https://calendar.google.com/', desc: '予定', mono: 'GC' },
      { name: 'Google ドライブ', url: 'https://drive.google.com/', desc: 'ファイル', mono: 'GD' },
      { name: 'YouTube', url: 'https://www.youtube.com/', desc: '動画', mono: 'YT' },
    ],
  },
  {
    id: 'other-tools',
    title: 'そのほかのツール',
    subtle: true,
    order: 2,
    links: [
      { name: 'カスタムカレンダー', url: 'https://toyfer.github.io/custom-calendar/', desc: 'Google カレンダー UI' },
      { name: 'ブックマーク変換', url: 'https://toyfer.github.io/bookmarks-to-html/', desc: 'ブックマークを HTML へ' },
      { name: '子供向け時計', url: 'https://toyfer.github.io/child_clock/', desc: 'アナログ時計の学習' },
    ],
  },
];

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

/** Seed bookmarks and bangs on first run only. */
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.bookmarks, db.commandSettings, async () => {
    if ((await db.bookmarks.count()) === 0) {
      await db.bookmarks.bulkPut(SEED_BOOKMARKS);
    }
    if ((await db.commandSettings.count()) === 0) {
      await db.commandSettings.bulkPut(SEED_BANGS);
    }
  });
}
