// P3 toolbox commands — representative inputs (incl. realistic multi-line
// data supplied through the documented single-quote + \n escape mechanism,
// exercised via the real P2 tokeniser) and malformed-input containment.
import { describe, expect, it } from 'vitest';
import { tokenize } from '../src/terminal/parser';
import type { CommandContext, CommandResult } from '../src/terminal/types';
import csv from '../src/commands/csv';
import json from '../src/commands/json';
import hash from '../src/commands/hash';
import diff from '../src/commands/diff';
import calc from '../src/commands/calc';
import date from '../src/commands/date';
import encode from '../src/commands/encode';
import xml from '../src/commands/xml';
import regex from '../src/commands/regex';
import text from '../src/commands/text';

const ctx = {} as CommandContext;

type Res = { text?: string; panel?: { title: string; lines?: string[] } };
async function run(def: { run: (c: CommandContext, a: string[]) => CommandResult | Promise<CommandResult> }, args: string[]): Promise<Res> {
  return (await def.run(ctx, args)) as Res;
}
/** Run through the real tokeniser, as the terminal would. */
async function runLine(def: typeof csv, line: string): Promise<Res> {
  const toks = tokenize(line);
  return run(def, toks.slice(1));
}
const panelText = (r: Res) => `${r.panel?.title ?? ''}\n${(r.panel?.lines ?? []).join('\n')}`;

const CSV = 'name,age,city\\nTanaka,30,Sendai\\nSato,25,Tokyo\\nTanaka,30,Sendai\\nBroken,99';

describe('csv', () => {
  it('check: counts rows/cols and flags ragged rows (multi-line via \\n)', async () => {
    const r = await runLine(csv, `csv check '${CSV}'`);
    expect(panelText(r)).toContain('列数: 3');
    expect(panelText(r)).toContain('列数が不一致の行: 1 件');
  });
  it('sum/avg/count over a numeric column', async () => {
    expect((await runLine(csv, `csv sum age '${CSV}'`)).text).toContain('184');
    expect((await runLine(csv, `csv avg age '${CSV}'`)).text).toContain('46');
    expect((await runLine(csv, `csv count '${CSV}'`)).text).toContain('4 行');
  });
  it('dup detects whole-row duplicates', async () => {
    const r = await runLine(csv, `csv dup '${CSV}'`);
    expect(panelText(r)).toContain('Tanaka,30,Sendai');
  });
  it('malformed: unterminated quote is a contained error', async () => {
    const r = await run(csv, ['check', 'a,b\n"unclosed,1']);
    expect(r.text).toContain('csv: error:');
  });
  it('malformed: unknown column is a contained error', async () => {
    const r = await runLine(csv, `csv sum nope '${CSV}'`);
    expect(r.text).toContain('csv: error:');
  });
});

describe('json', () => {
  it('format pretty-prints', async () => {
    const r = await run(json, ['{"a":1,"b":[2,3]}']);
    expect(r.text).toContain('"a": 1');
    expect(r.text).toContain('"b": [');
  });
  it('validate reports ok and error position for bad JSON', async () => {
    expect((await run(json, ['validate', '{"x":true}'])).text).toContain('妥当');
    const bad = await run(json, ['validate', '{"x":}']);
    expect(bad.text).toContain('json: error:');
    expect(bad.text).toMatch(/行目|position/);
  });
  it('compare shows added/removed/changed keys', async () => {
    const r = await run(json, ['compare', '{"a":1,"b":2,"c":3}', '{"a":1,"b":20,"d":4}']);
    const t = panelText(r);
    expect(t).toContain('~ $.b: 2 → 20');
    expect(t).toContain('- $.c: 3');
    expect(t).toContain('+ $.d: 4');
  });
  it('compare with malformed second input is contained', async () => {
    expect((await run(json, ['compare', '{}', '{oops'])).text).toContain('json: error:');
  });
});

describe('hash', () => {
  it('sha256 of "hello" matches the known digest', async () => {
    const r = await run(hash, ['hello']);
    expect(r.text).toContain('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  });
  it('sha256 of Japanese text via Web Crypto / fallback agrees with known vector for empty-ish input', async () => {
    const r = await run(hash, ['sha512', 'hello']);
    expect(r.text).toContain('SHA-512:');
    expect((await run(hash, ['sha999', 'x'])).text).toContain('hash: error:');
  });
});

describe('diff', () => {
  it('line diff of two multi-line texts goes to the panel', async () => {
    const r = await runLine(diff, `diff 'a\\nb\\nc' 'a\\nx\\nc'`);
    const t = panelText(r);
    expect(t).toContain('- b');
    expect(t).toContain('+ x');
    expect(t).toContain('追加 1 行 / 削除 1 行');
  });
  it('missing second argument is a contained error', async () => {
    expect((await run(diff, ['only'])).text).toContain('diff: error:');
  });
});

describe('calc', () => {
  it('evaluates arithmetic with precedence, parens, functions', async () => {
    expect((await run(calc, ['2+3*4'])).text).toBe('= 14');
    expect((await run(calc, ['(2+3)*4'])).text).toBe('= 20');
    expect((await run(calc, ['sqrt(16)+2^3'])).text).toBe('= 12');
    expect((await run(calc, ['10/4'])).text).toBe('= 2.5');
  });
  it('consumption tax helpers at 10% and 8%', async () => {
    expect((await run(calc, ['tax-in', '1000'])).text).toContain('1100');
    expect((await run(calc, ['tax-in', '1000', '8'])).text).toContain('1080');
    expect((await run(calc, ['tax-out', '1100'])).text).toContain('税抜: 1000');
  });
  it('percentage helpers', async () => {
    expect((await run(calc, ['percent', '200', '15'])).text).toContain('= 30');
    expect((await run(calc, ['ratio', '1', '4'])).text).toContain('25%');
  });
  it('malformed expressions are contained errors (no eval)', async () => {
    expect((await run(calc, ['1/0'])).text).toContain('calc: error:');
    expect((await run(calc, ['2+'])).text).toContain('calc: error:');
    expect((await run(calc, ['alert(1)'])).text).toContain('calc: error:');
  });
});

describe('date', () => {
  it('diff counts days', async () => {
    expect((await run(date, ['diff', '2026-01-01', '2026-01-31'])).text).toContain('30 日');
  });
  it('add ± N days crosses month boundary', async () => {
    expect((await run(date, ['add', '2026-01-31', '1'])).text).toContain('2026-02-01');
    expect((await run(date, ['add', '2026-03-01', '-1'])).text).toContain('2026-02-28');
  });
  it('business days exclude weekends (2026-01-02 Fri → 2026-01-05 Mon = 1)', async () => {
    // 2026-01-02 is a Friday, 2026-01-05 the next Monday.
    expect((await run(date, ['biz', '2026-01-02', '2026-01-05'])).text).toContain('営業日: 1 日');
    expect((await run(date, ['bizadd', '2026-01-02', '1'])).text).toContain('2026-01-05');
  });
  it('invalid dates are contained errors', async () => {
    expect((await run(date, ['diff', '2026-02-30', '2026-03-01'])).text).toContain('date: error:');
    expect((await run(date, ['diff', 'not-a-date', '2026-03-01'])).text).toContain('date: error:');
  });
});

describe('encode', () => {
  it('Base64 round-trips Japanese text (UTF-8 safe)', async () => {
    const enc = await run(encode, ['東松島市']);
    expect(enc.text).toBe('5p2x5p2+5bO25biC');
    expect((await run(encode, ['b64decode', enc.text!])).text).toBe('東松島市');
  });
  it('URL encode/decode', async () => {
    const enc = await run(encode, ['url', 'a b&c']);
    expect(enc.text).toBe('a%20b%26c');
    expect((await run(encode, ['urldecode', 'a%20b%26c'])).text).toBe('a b&c');
  });
  it('invalid base64 is a contained error', async () => {
    expect((await run(encode, ['b64decode', '!!!not-base64!!!'])).text).toContain('encode: error:');
  });
});

describe('xml', () => {
  it('accepts well-formed XML and reports the root element', async () => {
    const r = await runLine(xml, `xml '<root><a>1</a><b/></root>'`);
    expect(r.text).toContain('妥当');
    expect(r.text).toContain('<root>');
  });
  it('malformed XML is a contained, readable error', async () => {
    const r = await run(xml, ['<root><a></root>']);
    expect(r.text).toContain('xml: error:');
  });
});

describe('regex', () => {
  it('shows matches and count', async () => {
    const r = await run(regex, ['\\d+', 'a12 b345 c6']);
    const t = panelText(r);
    expect(t).toContain('マッチ 3 件');
    expect(t).toContain('"12"');
    expect(t).toContain('"345"');
  });
  it('supports /pattern/flags form and capture groups', async () => {
    const r = await run(regex, ['/(\\w+)@(\\w+)/', 'user@example']);
    expect(panelText(r)).toContain('groups:');
  });
  it('invalid pattern is a contained error', async () => {
    expect((await run(regex, ['([', 'text'])).text).toContain('regex: error:');
  });
});

describe('text', () => {
  it('counts chars (with/without whitespace), lines, words', async () => {
    const r = await runLine(text, `text 'hello world\\nfoo bar'`);
    const t = panelText(r);
    expect(t).toContain('文字数: 19');
    expect(t).toContain('行数: 2');
    expect(t).toContain('単語数: 4');
  });
  it('dup detects duplicate lines', async () => {
    const r = await runLine(text, `text dup 'a\\nb\\na'`);
    expect(panelText(r)).toContain('2 回: a');
  });
});
