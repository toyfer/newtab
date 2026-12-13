// regex.ts — test a pattern against text; show matches and count (P3).
import type { CommandDef } from '../terminal/types';
import { decodeEscapes, err, fileTextIfFile, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

const regexCmd: CommandDef = {
  name: 'regex',
  aliases: ['re'],
  description: '正規表現のテスト（マッチ一覧と件数）',
  usage: `regex '<pattern>' '<text>' [flags] | regex /<pattern>/<flags> '<text>' — ${MULTILINE_HINT}`,
  complete: (c) => (c.argIndex === 1 ? fileCandidates(c) : []),
  async run(_ctx, args) {
    try {
      if (args.length < 2) return err('regex', "usage: regex '<pattern>' '<text>' [flags]");
      let pattern = args[0];
      let flags = '';
      let textArgs = args.slice(1);
      const slash = /^\/([\s\S]*)\/([a-z]*)$/.exec(pattern);
      if (slash) { pattern = slash[1]; flags = slash[2]; textArgs = args.slice(1); }
      else if (args.length >= 3 && /^[dgimsuvy]+$/.test(args[args.length - 1])) {
        flags = args[args.length - 1];
        textArgs = args.slice(1, -1);
      }
      if (!flags.includes('g')) flags += 'g';
      let re: RegExp;
      try { re = new RegExp(pattern, flags); } catch (e) {
        return err('regex', `パターンが不正です: ${e instanceof Error ? e.message : pattern}`);
      }
      const text = (textArgs.length === 1 ? await fileTextIfFile(textArgs[0]) : null) ?? decodeEscapes(textArgs.join(' '));
      const matches: string[] = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = re.exec(text)) !== null && guard++ < 1000) {
        matches.push(`@${m.index}: ${JSON.stringify(m[0])}${m.length > 1 ? ` (groups: ${m.slice(1).map((g) => JSON.stringify(g ?? null)).join(', ')})` : ''}`);
        if (matches.length >= 100) { matches.push('…（100件で打ち切り）'); break; }
        if (m[0] === '') re.lastIndex++;
      }
      return {
        panel: {
          title: `regex /${pattern}/${flags} — マッチ ${matches.length && matches[matches.length - 1].startsWith('…') ? '100+' : matches.length} 件`,
          lines: matches.length ? matches : ['マッチはありません'],
        },
      };
    } catch (e) {
      return err('regex', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default regexCmd;
