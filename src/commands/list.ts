import type { CommandDef } from '../terminal/types';

const list: CommandDef = {
  name: 'list',
  aliases: ['ls-commands'],
  description: 'コマンド・リンクの一覧を表示',
  usage: 'list [commands|links]',
  run(ctx, args) {
    const what = args[0]?.toLowerCase();
    if (what === 'commands') {
      return { panel: { title: 'list — コマンド', lines: ctx.registry.helpLines() } };
    }
    const links = ctx.links();
    if (what === 'links') {
      return {
        panel: {
          title: `list — リンク (${links.length})`,
          links: links.map((l) => ({ name: l.name, url: l.url, desc: `${l.group} — ${l.desc}` })),
        },
      };
    }
    return {
      panel: {
        title: 'list — コマンドとリンク',
        lines: ctx.registry.helpLines(),
        links: links.map((l) => ({ name: l.name, url: l.url, desc: `${l.group} — ${l.desc}` })),
      },
    };
  },
};

export default list;
