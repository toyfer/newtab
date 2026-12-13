// text.ts — character/line/word counts and duplicate-line detection (P3).
import type { CommandDef } from '../terminal/types';
import { dataFromResolved, err, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

export function textStats(input: string): { chars: number; charsNoSpace: number; lines: number; words: number } {
  return {
    chars: [...input].length,
    charsNoSpace: [...input.replace(/\s/g, '')].length,
    lines: input === '' ? 0 : input.split('\n').length,
    words: input.trim() === '' ? 0 : input.trim().split(/\s+/).length,
  };
}

const text: CommandDef = {
  name: 'text',
  description: '文字数・行数・単語数の計数、重複行検出',
  usage: `text '<text>' | text dup '<text>' — ${MULTILINE_HINT}`,
  complete: (c) => (c.argIndex === 0 ? ['dup', ...fileCandidates(c)] : fileCandidates(c)),
  async run(_ctx, args) {
    try {
      if (!args.length) return err('text', "usage: text [dup] '<text>'");
      if (args[0].toLowerCase() === 'dup') {
        const input = await dataFromResolved(args, 1);
        const seen = new Map<string, number>();
        for (const line of input.split('\n')) seen.set(line, (seen.get(line) ?? 0) + 1);
        const dups = [...seen.entries()].filter(([, c]) => c > 1);
        return {
          panel: {
            title: `text dup — 重複行 ${dups.length} 件`,
            lines: dups.length ? dups.map(([l, c]) => `${c} 回: ${l}`) : ['重複行はありません'],
          },
        };
      }
      const input = await dataFromResolved(args);
      const s = textStats(input);
      return {
        panel: {
          title: 'text — 計数',
          lines: [
            `文字数: ${s.chars}（空白・改行を除く: ${s.charsNoSpace}）`,
            `行数: ${s.lines}`,
            `単語数: ${s.words}（空白区切り）`,
          ],
        },
      };
    } catch (e) {
      return err('text', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default text;
