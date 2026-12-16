import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandContext } from '../src/terminal/types';
import date from '../src/commands/date';

const ctx = {} as CommandContext;

type Res = { text?: string; panel?: { title: string; lines?: string[] } };

async function run(args: string[]): Promise<Res> {
  return (await date.run(ctx, args)) as Res;
}

const ORIGINAL_TZ = process.env.TZ;
const TIMEZONES = ['UTC', 'Asia/Tokyo', 'America/New_York'] as const;

function setTimezone(tz: string): void {
  process.env.TZ = tz;
}

function setNow(iso: string): void {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('date today uses the local timezone', () => {
  it('Asia/Tokyo: 2026-12-15T16:30:00Z is already 2026-12-16 locally', async () => {
    setTimezone('Asia/Tokyo');
    setNow('2026-12-15T16:30:00Z');
    const r = await run(['today']);
    expect(r.text).toBeDefined();
    expect(r.text).toContain('2026-12-16');
    expect(r.text).not.toContain('2026-12-15');
  });

  it('America/New_York: 2026-12-15T16:30:00Z is still 2026-12-15 locally', async () => {
    setTimezone('America/New_York');
    setNow('2026-12-15T16:30:00Z');
    const r = await run(['today']);
    expect(r.text).toBeDefined();
    expect(r.text).toContain('2026-12-15');
    expect(r.text).not.toContain('2026-12-16');
  });

  it('Asia/Tokyo: midday 2026-12-15T03:00:00Z (12:00 JST) is 2026-12-15 locally', async () => {
    setTimezone('Asia/Tokyo');
    setNow('2026-12-15T03:00:00Z');
    const r = await run(['today']);
    expect(r.text).toBeDefined();
    expect(r.text).toContain('2026-12-15');
    expect(r.text).not.toContain('2026-12-16');
  });
});

async function outputsAcrossTimezones(args: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const tz of TIMEZONES) {
    setTimezone(tz);
    setNow('2026-12-15T16:30:00Z');
    const r = await run(args);
    out[tz] = r.text ?? '';
  }
  return out;
}

describe('explicit-date arithmetic is timezone-independent', () => {
  it('diff gives the same result in every local timezone', async () => {
    const outputs = await outputsAcrossTimezones(['diff', '2026-01-01', '2026-01-31']);
    expect(outputs['UTC']).toContain('30 日');
    expect(outputs['Asia/Tokyo']).toBe(outputs['UTC']);
    expect(outputs['America/New_York']).toBe(outputs['UTC']);
  });

  it('add gives the same result in every local timezone', async () => {
    const plus = await outputsAcrossTimezones(['add', '2026-01-31', '1']);
    expect(plus['UTC']).toContain('2026-02-01');
    expect(plus['Asia/Tokyo']).toBe(plus['UTC']);
    expect(plus['America/New_York']).toBe(plus['UTC']);

    const minus = await outputsAcrossTimezones(['add', '2026-03-01', '-1']);
    expect(minus['UTC']).toContain('2026-02-28');
    expect(minus['Asia/Tokyo']).toBe(minus['UTC']);
    expect(minus['America/New_York']).toBe(minus['UTC']);
  });

  it('business-day checks give the same result in every local timezone', async () => {
    const count = await outputsAcrossTimezones(['biz', '2026-01-02', '2026-01-05']);
    expect(count['UTC']).toContain('営業日: 1 日');
    expect(count['Asia/Tokyo']).toBe(count['UTC']);
    expect(count['America/New_York']).toBe(count['UTC']);

    const added = await outputsAcrossTimezones(['bizadd', '2026-01-02', '1']);
    expect(added['UTC']).toContain('2026-01-05');
    expect(added['Asia/Tokyo']).toBe(added['UTC']);
    expect(added['America/New_York']).toBe(added['UTC']);
  });
});
