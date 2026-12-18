// json.ts — JSON format / validate / structural compare (P3).
import type { CommandDef } from '../terminal/types';
import { decodeEscapes, err, fileTextIfFile, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

/** Try raw text first (valid JSON escapes stay intact), then the
 *  \n-expanded form (multi-line paste mechanism). */
function parseJsonLoose(raw: string): unknown {
  try { return JSON.parse(raw); } catch { return JSON.parse(decodeEscapes(raw)); }
}

/**
 * Locate the first syntax error position with a small hand-rolled JSON
 * scanner (V8's error messages no longer reliably carry a position).
 * Returns null when the input scans as valid JSON.
 */
export function findJsonError(input: string): { pos: number; reason: string } | null {
  let i = 0;
  const fail = (reason: string) => ({ pos: i, reason });
  const ws = () => { while (i < input.length && /\s/.test(input[i])) i++; };
  function value(): { pos: number; reason: string } | null {
    ws();
    if (i >= input.length) return fail('値がありません');
    const ch = input[i];
    if (ch === '{') {
      i++; ws();
      if (input[i] === '}') { i++; return null; }
      for (;;) {
        ws();
        if (input[i] !== '"') return fail('オブジェクトのキーは文字列が必要です');
        const s = str(); if (s) return s;
        ws();
        if (input[i] !== ':') return fail('":" が必要です');
        i++;
        const v = value(); if (v) return v;
        ws();
        if (input[i] === ',') { i++; continue; }
        if (input[i] === '}') { i++; return null; }
        return fail('"}" または "," が必要です');
      }
    }
    if (ch === '[') {
      i++; ws();
      if (input[i] === ']') { i++; return null; }
      for (;;) {
        const v = value(); if (v) return v;
        ws();
        if (input[i] === ',') { i++; continue; }
        if (input[i] === ']') { i++; return null; }
        return fail('"]" または "," が必要です');
      }
    }
    if (ch === '"') return str();
    if (input.startsWith('true', i)) { i += 4; return null; }
    if (input.startsWith('false', i)) { i += 5; return null; }
    if (input.startsWith('null', i)) { i += 4; return null; }
    const num = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(input.slice(i));
    if (num) { i += num[0].length; return null; }
    return fail(`予期しない文字です: ${JSON.stringify(ch)}`);
  }
  function str(): { pos: number; reason: string } | null {
    // input[i] === '"'
    i++;
    while (i < input.length) {
      const ch = input[i];
      if (ch === '"') { i++; return null; }
      if (ch === '\\') {
        const n = input[i + 1];
        if (n === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(input.slice(i + 2, i + 6))) return fail('不正な \\u エスケープです'); i += 6; continue; }
        if (!'"\\/bfnrt'.includes(n ?? '')) return fail('不正なエスケープです');
        i += 2; continue;
      }
      if (ch < ' ') return fail('文字列内に制御文字があります');
      i++;
    }
    return fail('文字列が閉じていません');
  }
  const v = value();
  if (v) return v;
  ws();
  if (i < input.length) return fail('末尾に余分な文字があります');
  return null;
}

function errorPosition(raw: string, e: unknown): string {
  const msg = e instanceof Error ? e.message : 'parse error';
  const m = /position (\d+)/.exec(msg);
  const scanned = m ? null : findJsonError(decodeEscapes(raw)) ?? findJsonError(raw);
  const pos = m ? Number(m[1]) : scanned?.pos;
  if (pos === undefined) return msg;
  const upto = decodeEscapes(raw).slice(0, pos);
  const line = upto.split('\n').length;
  const col = pos - upto.lastIndexOf('\n');
  const reason = scanned ? ` — ${scanned.reason}` : '';
  return `${msg}（${line} 行目 ${col} 文字目付近${reason}）`;
}

export function diffJson(a: unknown, b: unknown, path: string, out: string[]): void {
  if (Object.is(a, b)) return;
  const ta = Array.isArray(a) ? 'array' : typeof a;
  const tb = Array.isArray(b) ? 'array' : typeof b;
  if (ta !== tb || a === null || b === null || ta !== 'object') {
    out.push(`~ ${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const max = Math.max(a.length, b.length);
    for (let i = 0; i < max; i++) {
      if (i >= a.length) out.push(`+ ${path}[${i}]: ${JSON.stringify(b[i])}`);
      else if (i >= b.length) out.push(`- ${path}[${i}]: ${JSON.stringify(a[i])}`);
      else diffJson(a[i], b[i], `${path}[${i}]`, out);
    }
    return;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  for (const k of Object.keys(ao)) {
    if (!(k in bo)) out.push(`- ${path}.${k}: ${JSON.stringify(ao[k])}`);
    else diffJson(ao[k], bo[k], `${path}.${k}`, out);
  }
  for (const k of Object.keys(bo)) {
    if (!(k in ao)) out.push(`+ ${path}.${k}: ${JSON.stringify(bo[k])}`);
  }
}

const json: CommandDef = {
  name: 'json',
  description: 'JSON の整形・検証・比較',
  completion: { keywords: ["json","データ","整形"] },
  usage: `json [format] '<json>|<file>' | json validate '<json>|<file>' | json compare '<json1>|<file1>' '<json2>|<file2>' — 保存済みファイル名も可。${MULTILINE_HINT}`,
  complete: (c) => (c.argIndex === 0 ? ['format', 'validate', 'compare', ...fileCandidates(c)] : fileCandidates(c)),
  async run(_ctx, args) {
    let sub = 'format';
    let rest = args;
    if (args[0] && ['format', 'pretty', 'validate', 'check', 'compare', 'diff'].includes(args[0].toLowerCase())) {
      sub = args[0].toLowerCase(); rest = args.slice(1);
    }
    if (!rest.length) return err('json', `usage: json [format|validate|compare] '<json>'`);
    if (sub === 'compare' || sub === 'diff') {
      if (rest.length < 2) return err('json', `usage: json compare '<json1>' '<json2>'（2つの引数が必要）`);
      let a: unknown, b: unknown;
      const ra = (await fileTextIfFile(rest[0])) ?? rest[0];
      const rb = (await fileTextIfFile(rest[1])) ?? rest[1];
      try { a = parseJsonLoose(ra); } catch (e) { return err('json', `1つ目: ${errorPosition(ra, e)}`); }
      try { b = parseJsonLoose(rb); } catch (e) { return err('json', `2つ目: ${errorPosition(rb, e)}`); }
      const out: string[] = [];
      diffJson(a, b, '$', out);
      return { panel: { title: `json compare — 差分 ${out.length} 件`, lines: out.length ? out : ['差分はありません（構造的に同一）'] } };
    }
    const raw = (rest.length === 1 ? await fileTextIfFile(rest[0]) : null) ?? rest.join(' ');
    let value: unknown;
    try { value = parseJsonLoose(raw); } catch (e) { return err('json', errorPosition(raw, e)); }
    if (sub === 'validate' || sub === 'check') return { text: 'json validate: 妥当な JSON です' };
    return { text: JSON.stringify(value, null, 2) };
  },
};

export default json;
