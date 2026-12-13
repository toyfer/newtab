import { describe, expect, it } from 'vitest';
import { tokenize, parse } from '../src/terminal/parser';

describe('parser', () => {
  it('splits on whitespace', () => {
    expect(tokenize('open  GitHub   x')).toEqual(['open', 'GitHub', 'x']);
  });
  it('groups double and single quotes', () => {
    expect(tokenize('say "hello world" \'a b\'')).toEqual(['say', 'hello world', 'a b']);
  });
  it('handles escapes', () => {
    expect(tokenize('a\\ b "c\\"d"')).toEqual(['a b', 'c"d']);
  });
  it('unterminated quote consumes the rest', () => {
    expect(tokenize('x "abc def')).toEqual(['x', 'abc def']);
  });
  it('empty quoted string is a token', () => {
    expect(tokenize('x "" y')).toEqual(['x', '', 'y']);
  });
  it('parse exposes head and args', () => {
    const p = parse('theme dark');
    expect(p.head).toBe('theme');
    expect(p.args).toEqual(['dark']);
  });
});
