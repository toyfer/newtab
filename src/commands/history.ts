import type { CommandDef } from '../terminal/types';

const history: CommandDef = {
  name: 'history',
  description: 'コマンド履歴の一覧・消去',
  completion: { keywords: ["履歴","過去の入力"] },
  usage: 'history [clear]',
  async run(ctx, args) {
    if (args[0]?.toLowerCase() === 'clear') {
      await ctx.history.clear();
      return { text: '履歴を消去しました' };
    }
    const items = await ctx.history.list(50);
    if (items.length === 0) return { text: '履歴は空です' };
    return {
      panel: {
        title: `history — ${items.length} 件（新しい順）`,
        lines: items.map((t, i) => `${items.length - i}. ${t}`),
      },
    };
  },
};

export default history;
