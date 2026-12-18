import type { CommandDef } from '../terminal/types';
import { commandNames } from './_complete';

const help: CommandDef = {
  name: 'help',
  description: 'コマンド一覧と使い方を表示',
  completion: { keywords: ["ヘルプ","使い方","一覧"] },
  usage: 'help [command]',
  complete: (c) => (c.argIndex === 0 ? commandNames(c) : []),
  run(ctx, args) {
    const all = ctx.registry.all();
    if (args[0]) {
      const q = args[0].toLowerCase();
      const def = all.find((d) => d.name === q || d.aliases?.includes(q));
      if (!def) return { text: `help: 未知のコマンドです: ${args[0]}` };
      const alias = def.aliases?.length ? ` (alias: ${def.aliases.join(', ')})` : '';
      return { text: `${def.name}${alias}: ${def.description}${def.usage ? `\nusage: ${def.usage}` : ''}` };
    }
    return {
      panel: {
        title: 'help — コマンド一覧',
        lines: [
          ...ctx.registry.helpLines(),
          '',
          'フォールバック: コマンド → URL → !bang → リンク前方一致 → 既定の検索',
          '補完: ゴースト表示、→ で確定、Tab / Shift+Tab で循環。履歴: ↑↓。',
        ],
      },
    };
  },
};

export default help;
