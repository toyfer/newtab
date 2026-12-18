// calc.ts — safe arithmetic expression parser (NO eval / Function),
// consumption-tax helpers and percentage calculations (P3).
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';

type Tok = { t: 'num'; v: number } | { t: 'op'; v: string } | { t: 'name'; v: string };

function tokenize(expr: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const v = Number(expr.slice(i, j));
      if (!Number.isFinite(v)) throw new Error(`数値として読めません: ${expr.slice(i, j)}`);
      toks.push({ t: 'num', v });
      i = j; continue;
    }
    if ('+-*/%^(),'.includes(ch)) { toks.push({ t: 'op', v: ch }); i++; continue; }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-zA-Z0-9_]/.test(expr[j])) j++;
      toks.push({ t: 'name', v: expr.slice(i, j).toLowerCase() });
      i = j; continue;
    }
    throw new Error(`使えない文字です: ${ch}`);
  }
  return toks;
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/** Recursive-descent parser: expr → term → power → unary → atom. */
export function evaluate(expr: string): number {
  const toks = tokenize(expr);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  function parseExpr(): number {
    let v = parseTerm();
    while (peek()?.t === 'op' && ['+', '-'].includes((peek() as { v: string }).v)) {
      const op = (next() as { v: string }).v;
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function parseTerm(): number {
    let v = parsePower();
    while (peek()?.t === 'op' && ['*', '/', '%'].includes((peek() as { v: string }).v)) {
      const op = (next() as { v: string }).v;
      const r = parsePower();
      if (op === '*') v *= r;
      else if (op === '/') { if (r === 0) throw new Error('0 で割れません'); v /= r; }
      else v %= r;
    }
    return v;
  }
  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.t === 'op' && (peek() as { v: string }).v === '^') {
      next();
      return Math.pow(base, parsePower());
    }
    return base;
  }
  function parseUnary(): number {
    if (peek()?.t === 'op' && (peek() as { v: string }).v === '-') { next(); return -parseUnary(); }
    if (peek()?.t === 'op' && (peek() as { v: string }).v === '+') { next(); return parseUnary(); }
    return parseAtom();
  }
  function parseAtom(): number {
    const tok = next();
    if (!tok) throw new Error('式が途中で終わっています');
    if (tok.t === 'num') return tok.v;
    if (tok.t === 'name') {
      if (tok.v in CONSTS) return CONSTS[tok.v];
      const fn = FUNCS[tok.v];
      if (!fn) throw new Error(`未知の名前です: ${tok.v}`);
      const open = next();
      if (open?.t !== 'op' || open.v !== '(') throw new Error(`${tok.v} の後に ( が必要です`);
      const args: number[] = [parseExpr()];
      while (peek()?.t === 'op' && (peek() as { v: string }).v === ',') { next(); args.push(parseExpr()); }
      const close = next();
      if (close?.t !== 'op' || close.v !== ')') throw new Error(') が必要です');
      return fn(...args);
    }
    if (tok.t === 'op' && tok.v === '(') {
      const v = parseExpr();
      const close = next();
      if (close?.t !== 'op' || close.v !== ')') throw new Error(') が必要です');
      return v;
    }
    throw new Error(`予期しないトークンです: ${tok.v}`);
  }
  const v = parseExpr();
  if (pos < toks.length) throw new Error('式の末尾に解釈できない部分があります');
  if (!Number.isFinite(v)) throw new Error('結果が有限数になりません');
  return v;
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
}

function rateArg(s: string | undefined): number {
  if (s === undefined) return 0.1;
  const r = s.replace('%', '');
  const v = Number(r);
  if (!Number.isFinite(v) || v < 0) throw new Error(`税率が不正です: ${s}（10 または 8）`);
  return v > 1 ? v / 100 : v;
}

const calc: CommandDef = {
  name: 'calc',
  description: '計算（四則演算・消費税・割合）。eval 不使用の安全なパーサー',
  completion: { keywords: ["計算","電卓","数式","calculator"] },
  usage: 'calc <式> | calc tax-in <金額> [10|8] | calc tax-out <金額> [10|8] | calc percent <値> <％> | calc ratio <部分> <全体>',
  run(_ctx, args) {
    try {
      if (!args.length) return err('calc', 'usage: calc <式>');
      const sub = args[0].toLowerCase();
      if (sub === 'tax-in' || sub === 'tax-out') {
        const amount = Number(args[1]);
        if (!Number.isFinite(amount)) return err('calc', `金額が不正です: ${args[1] ?? ''}`);
        const rate = rateArg(args[2]);
        if (sub === 'tax-in') {
          const total = Math.floor(amount * (1 + rate) + 1e-9);
          return { text: `税込: ${total} 円（税抜 ${amount} 円 + 消費税 ${total - amount} 円 / 税率 ${rate * 100}%・円未満切り捨て）` };
        }
        const base = Math.floor(amount / (1 + rate) + 1e-9);
        return { text: `税抜: ${base} 円（税込 ${amount} 円 − 消費税 ${amount - base} 円 / 税率 ${rate * 100}%・円未満切り捨て）` };
      }
      if (sub === 'percent') {
        const v = Number(args[1]); const p = Number(args[2]);
        if (!Number.isFinite(v) || !Number.isFinite(p)) return err('calc', 'usage: calc percent <値> <％>');
        return { text: `${v} の ${p}% = ${fmt((v * p) / 100)}` };
      }
      if (sub === 'ratio') {
        const part = Number(args[1]); const whole = Number(args[2]);
        if (!Number.isFinite(part) || !Number.isFinite(whole) || whole === 0) return err('calc', 'usage: calc ratio <部分> <全体>（全体は 0 以外）');
        return { text: `${part} / ${whole} = ${fmt((part / whole) * 100)}%` };
      }
      return { text: `= ${fmt(evaluate(args.join(' ')))}` };
    } catch (e) {
      return err('calc', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default calc;
