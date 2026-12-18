// date.ts — date differences, business days (weekends only; no holiday
// table — a maintained Japanese holiday table would go stale, so the
// help text states weekends-only explicitly), date ± N days (P3).
// All dates are local-timezone calendar dates: parseDate builds a local
// midnight, fmtDate/isBiz read local fields, and day arithmetic goes
// through setDate so DST transitions never shift the calendar day.
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';

const DAY = 86400000;

export function parseDate(s: string): Date {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s.trim());
  if (!m) throw new Error(`日付の形式が不正です: ${s}（YYYY-MM-DD）`);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    throw new Error(`存在しない日付です: ${s}`);
  }
  return dt;
}

export function fmtDate(dt: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

const isBiz = (dt: Date) => { const w = dt.getDay(); return w !== 0 && w !== 6; };

const startOfDay = (dt: Date) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());

/** Business days in (from, to] when to>=from (sign-aware). */
export function bizDaysBetween(from: Date, to: Date): number {
  let sign = 1;
  let a = startOfDay(from), b = startOfDay(to);
  if (b < a) { sign = -1; [a, b] = [b, a]; }
  let count = 0;
  const cur = new Date(a);
  while (cur < b) {
    cur.setDate(cur.getDate() + 1);
    if (isBiz(cur)) count++;
  }
  return sign * count;
}

export function addBizDays(from: Date, n: number): Date {
  const cur = startOfDay(from);
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  while (left > 0) { cur.setDate(cur.getDate() + step); if (isBiz(cur)) left--; }
  return cur;
}

export function addDays(from: Date, n: number): Date {
  const cur = startOfDay(from);
  cur.setDate(cur.getDate() + n);
  return cur;
}

/** Today in the local timezone. */
export function todayLocal(now: Date = new Date()): Date {
  return startOfDay(now);
}

const date: CommandDef = {
  name: 'date',
  description: '日付の差・営業日計算（土日のみ除外、祝日は対象外）',
  completion: { keywords: ["日付","時刻","日時"] },
  usage: 'date diff <日付> <日付> | date biz <日付> <日付> | date add <日付> <日数> | date bizadd <日付> <営業日数> — 営業日は土日のみ除外（日本の祝日は未対応）',
  run(_ctx, args) {
    try {
      const sub = args[0]?.toLowerCase();
      if (sub === 'diff' || sub === 'biz') {
        if (args.length < 3) return err('date', `usage: date ${sub} <日付1> <日付2>`);
        const a = parseDate(args[1]), b = parseDate(args[2]);
        if (sub === 'diff') {
          const days = Math.round((b.getTime() - a.getTime()) / DAY);
          return { text: `${fmtDate(a)} から ${fmtDate(b)} まで: ${days} 日` };
        }
        return { text: `営業日: ${bizDaysBetween(a, b)} 日（${fmtDate(a)} の翌日から ${fmtDate(b)} まで、土日を除外。祝日は未対応）` };
      }
      if (sub === 'add' || sub === 'bizadd') {
        if (args.length < 3) return err('date', `usage: date ${sub} <日付> <日数>`);
        const a = parseDate(args[1]);
        const n = Number(args[2]);
        if (!Number.isInteger(n)) return err('date', `日数が不正です: ${args[2]}`);
        const out = sub === 'add' ? addDays(a, n) : addBizDays(a, n);
        return { text: `${fmtDate(a)} ${n >= 0 ? '+' : ''}${n} ${sub === 'add' ? '日' : '営業日'} = ${fmtDate(out)}` };
      }
      if (sub === 'today') return { text: `今日: ${fmtDate(todayLocal())}（ローカルタイムゾーン基準）` };
      return err('date', 'usage: date diff|biz|add|bizadd …（help date を参照）');
    } catch (e) {
      return err('date', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default date;
