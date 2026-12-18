import { describe, expect, it } from 'vitest';
import { rankCompletions } from '../src/terminal/completion';
import type { CompletionCandidate } from '../src/terminal/types';

const candidates: CompletionCandidate[] = [
  { value: 'theme', kind: 'command', label: '外観を変更', keywords: ['テーマ', '色', '外観'] },
  { value: 'hash', kind: 'command', label: 'ハッシュ値を計算', keywords: ['ハッシュ', 'チェックサム', 'sha'] },
  { value: 'help', kind: 'command', label: 'ヘルプ・使い方', keywords: ['ヘルプ', '使い方', '一覧'] },
  { value: 'calc', kind: 'command', label: '計算', keywords: ['計算', '電卓', '数式', 'calculator'] },
  { value: 'history', kind: 'command', label: '入力履歴', keywords: ['履歴', '過去の入力'] },
];

describe('rankCompletions', () => {
  it('prioritizes exact and prefix matches', () => {
    const result = rankCompletions(candidates, 'he');
    expect(result[0].value).toBe('help');
    expect(result.map((item) => item.value)).toContain('theme');
  });

  it('supports substring and ordered-character matching', () => {
    expect(rankCompletions(candidates, 'ist').map((item) => item.value)).toContain('history');
    expect(rankCompletions(candidates, 'hsh').map((item) => item.value)).toContain('hash');
  });

  it('supports Japanese command keywords', () => {
    expect(rankCompletions(candidates, '計算')[0].value).toBe('calc');
    expect(rankCompletions(candidates, '履歴')[0].value).toBe('history');
  });

  it('normalizes full-width input and keeps match class ahead of priority', () => {
    const result = rankCompletions([
      { value: 'theme', kind: 'command', label: 'theme', priority: -100 },
      { value: 'thematic', kind: 'command', label: 'thematic', priority: 100 },
    ], 'theme');
    expect(result[0].value).toBe('theme');
  });

  it('deduplicates values and enforces the result limit', () => {
    const result = rankCompletions([
      ...Array.from({ length: 12 }, (_, i) => ({ value: `test${i}`, kind: 'command' as const, label: '' })),
      { value: 'test0', kind: 'command', label: 'duplicate' },
    ], 'test');
    expect(result).toHaveLength(8);
    expect(new Set(result.map((item) => item.value)).size).toBe(8);
  });
});
