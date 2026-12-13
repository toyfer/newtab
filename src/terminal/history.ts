// history.ts — command history persistence (DESIGN.md §3.2 / §5-P2).
// Stored in IndexedDB via the Dexie `history` table (schema version 2).
// Cap: 500 entries (the §3.2 example value; one entry is a short string +
// timestamp, ~100B, so 500 entries stay in the tens-of-KB range and cover
// far more than ↑/↓ navigation realistically walks back through).

import { db } from '../storage/db';
import type { HistoryLike } from './types';

export const HISTORY_MAX = 500;

export class DexieHistoryStore implements HistoryLike {
  constructor(private max: number = HISTORY_MAX) {}

  async add(text: string): Promise<void> {
    const t = text.trim();
    if (!t) return;
    await db.history.add({ text: t, createdAt: new Date().toISOString() });
    const count = await db.history.count();
    if (count > this.max) {
      const excess = count - this.max;
      const oldest = await db.history.orderBy('id').limit(excess).primaryKeys();
      await db.history.bulkDelete(oldest);
    }
  }

  /** Newest first. */
  async list(limit = 50): Promise<string[]> {
    const rows = await db.history.orderBy('id').reverse().limit(limit).toArray();
    return rows.map((r) => r.text);
  }

  /** Oldest → newest, for ↑/↓ navigation. */
  async chronological(): Promise<string[]> {
    const rows = await this.list(1000);
    return rows.reverse();
  }

  async clear(): Promise<void> {
    await db.history.clear();
  }
}

/** In-memory store: fallback when IndexedDB is unavailable, and tests. */
export class MemoryHistoryStore implements HistoryLike {
  private items: string[] = [];
  constructor(private max: number = HISTORY_MAX) {}

  async add(text: string): Promise<void> {
    const t = text.trim();
    if (!t) return;
    this.items.push(t);
    if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max);
  }

  async list(limit = 50): Promise<string[]> {
    return [...this.items].reverse().slice(0, limit);
  }

  async chronological(): Promise<string[]> {
    return [...this.items];
  }

  async clear(): Promise<void> {
    this.items = [];
  }
}
