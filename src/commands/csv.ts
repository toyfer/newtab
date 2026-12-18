// csv.ts — CSV structure inspection, aggregation, duplicate detection (P3).
import type { CommandDef } from '../terminal/types';
import { dataFromResolved, err, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

/** Minimal RFC-4180-ish CSV parser: quotes, escaped quotes, CRLF. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const pushField = () => { row.push(field); field = ''; fieldStarted = false; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  const s = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && !fieldStarted && field === '') { inQuotes = true; fieldStarted = true; continue; }
    if (ch === ',') { pushField(); continue; }
    if (ch === '\n') { pushRow(); continue; }
    field += ch; fieldStarted = true;
  }
  if (inQuotes) throw new Error('引用符が閉じていません');
  if (field !== '' || fieldStarted || row.length > 0) pushRow();
  // Drop a single trailing empty row produced by a final newline.
  while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  return rows;
}

function colIndex(header: string[], ref: string): number {
  const n = Number(ref);
  if (Number.isInteger(n) && n >= 1 && n <= header.length) return n - 1;
  const idx = header.findIndex((h) => h === ref);
  if (idx >= 0) return idx;
  throw new Error(`列が見つかりません: ${ref}（列名: ${header.join(', ')} / 1〜${header.length} の番号でも指定可）`);
}

const SUBS = ['check', 'count', 'sum', 'avg', 'dup'];

const csv: CommandDef = {
  name: 'csv',
  description: 'CSV の構造検査・集計・重複検出',
  completion: { keywords: ["表","データ","カンマ区切り"] },
  usage: `csv [check] '<data>|<file>' | csv count '<data>|<file>' | csv sum|avg <列名|番号> '<data>|<file>' | csv dup [列名|番号] '<data>|<file>' — データの代わりに保存済みファイル名も可（例: csv check budget.csv）。${MULTILINE_HINT}`,
  complete: (c) => {
    const sub = (c.args[0] ?? '').toLowerCase();
    if (c.argIndex === 0) return [...SUBS, ...fileCandidates(c)];
    if (SUBS.includes(sub)) {
      // sum/avg take a column first: the file is the argument after it.
      if ((sub === 'sum' || sub === 'avg') && c.argIndex === 1) return [];
      return fileCandidates(c);
    }
    return fileCandidates(c);
  },
  async run(_ctx, args) {
    try {
      let sub = 'check';
      let rest = args;
      if (args[0] && SUBS.includes(args[0].toLowerCase())) { sub = args[0].toLowerCase(); rest = args.slice(1); }
      if (sub === 'sum' || sub === 'avg') {
        if (rest.length < 2) return err('csv', `usage: csv ${sub} <列名|番号> '<data>'`);
        const rows = parseCsv(await dataFromResolved(rest, 1));
        if (!rows.length) return err('csv', 'データが空です');
        const idx = colIndex(rows[0], rest[0]);
        const nums: number[] = [];
        let skipped = 0;
        for (const r of rows.slice(1)) {
          const v = Number((r[idx] ?? '').trim());
          if (Number.isFinite(v) && (r[idx] ?? '').trim() !== '') nums.push(v); else skipped++;
        }
        if (!nums.length) return err('csv', `列 ${rest[0]} に数値がありません`);
        const sum = nums.reduce((a, b) => a + b, 0);
        const val = sub === 'sum' ? sum : sum / nums.length;
        return { text: `csv ${sub} ${rest[0]}: ${val}（数値 ${nums.length} 件${skipped ? `、非数値 ${skipped} 件を除外` : ''}）` };
      }
      const dupColRef = sub === 'dup' && rest.length >= 2 ? rest[0] : null;
      const rows = parseCsv(await dataFromResolved(rest, dupColRef ? 1 : 0));
      if (!rows.length) return err('csv', 'データが空です');
      const header = rows[0];
      const body = rows.slice(1);
      if (sub === 'count') return { text: `csv count: ${body.length} 行（ヘッダー除く）` };
      if (sub === 'check') {
        const cols = header.length;
        const ragged = body.map((r, i) => ({ r, i })).filter(({ r }) => r.length !== cols);
        const lines = [
          `行数: ${rows.length}（ヘッダー1 + データ ${body.length}）`,
          `列数: ${cols}（${header.join(' | ')}）`,
          ragged.length
            ? `列数が不一致の行: ${ragged.length} 件 — ${ragged.map(({ r, i }) => `${i + 2}行目=${r.length}列`).join(', ')}`
            : '列数が不一致の行: なし',
        ];
        return { panel: { title: 'csv check — 構造検査', lines } };
      }
      // dup
      const idx = dupColRef ? colIndex(header, dupColRef) : -1;
      const seen = new Map<string, number>();
      for (const r of body) {
        const key = idx >= 0 ? (r[idx] ?? '') : r.join(',');
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      const dups = [...seen.entries()].filter(([, c]) => c > 1);
      const lines = dups.length
        ? dups.map(([k, c]) => `${c} 回: ${k}`)
        : ['重複はありません'];
      return { panel: { title: `csv dup — 重複検出${dupColRef ? `（列: ${dupColRef}）` : '（行全体）'}: ${dups.length} 件`, lines } };
    } catch (e) {
      return err('csv', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default csv;
