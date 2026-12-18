import { describe, expect, it } from 'vitest';
import { escapeToken, tokenize } from '../src/terminal/parser';
import { CommandRegistry } from '../src/terminal/registry';
import { rankCompletions } from '../src/terminal/completion';

describe('completion review fixes', () => {
  it('escapes whitespace, quotes and backslashes into one parser token', () => {
    const filename = 'report 2026' + String.fromCharCode(92) + "draft\\\"final'.csv";
    expect(tokenize('rm ' + escapeToken(filename))).toEqual(['rm', filename]);
  });

  it('keeps short candidates when fuzzy matching their metadata', () => {
    const registry = new CommandRegistry();
    registry.register({
      name: 'probe',
      description: 'test',
      complete: () => [{ value: 'x', kind: 'arg', label: 'short item', keywords: ['longneedle'] }],
      run: () => {},
    });
    expect(registry.suggestInput('probe longneedle').candidates.map((item) => item.value)).toContain('x');
  });

  it('carries command discovery metadata to aliases and normalizes duplicate keys', () => {
    const registry = new CommandRegistry();
    registry.register({
      name: 'history',
      aliases: ['h'],
      description: 'history',
      completion: { keywords: ['過去', '履歴'], priority: 4 },
      run: () => {},
    });
    const alias = registry.completions().find((item) => item.value === 'h');
    expect(alias?.keywords).toEqual(['過去', '履歴']);
    const ranked = rankCompletions([
      { value: 'Ａ', kind: 'command', label: 'full width' },
      { value: 'A', kind: 'command', label: 'ascii' },
    ], 'a');
    expect(ranked).toHaveLength(1);
  });
});
