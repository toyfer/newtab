// diff.ts — line-based diff of two texts, rendered to the panel (P3).
import type { CommandDef } from '../terminal/types';
import { err, resolveToken, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

/** LCS-based line diff. Returns display lines prefixed ' ', '- ', '+ '. */
export function diffLines(aText: string, bText: string): string[] {
  const a = aText === '' ? [] : aText.split('\n');
  const b = bText === '' ? [] : bText.split('\n');
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push(`  ${a[i]}`); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push(`- ${a[i]}`); i++; }
    else { out.push(`+ ${b[j]}`); j++; }
  }
  while (i < n) out.push(`- ${a[i++]}`);
  while (j < m) out.push(`+ ${b[j++]}`);
  return out;
}

const diff: CommandDef = {
  name: 'diff',
  description: '2つのテキストの行ベース diff（パネル表示）',
  completion: { keywords: ["比較","差分"] },
  usage: `diff '<text1>' '<text2>' — ${MULTILINE_HINT}`,
  complete: (c) => fileCandidates(c),
  async run(_ctx, args) {
    try {
      if (args.length < 2) return err('diff', `usage: diff '<text1>' '<text2>'（2つの引数が必要）`);
      const lines = diffLines(await resolveToken(args[0]), await resolveToken(args[1]));
      const added = lines.filter((l) => l.startsWith('+ ')).length;
      const removed = lines.filter((l) => l.startsWith('- ')).length;
      return {
        panel: {
          title: `diff — 追加 ${added} 行 / 削除 ${removed} 行`,
          lines: lines.length ? lines : ['（両方とも空）'],
        },
      };
    } catch (e) {
      return err('diff', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default diff;
