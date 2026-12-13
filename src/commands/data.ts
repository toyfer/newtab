import type { CommandDef } from '../terminal/types';

// data.ts — composition revision (2026-12-13, newtab-v2-ui3): the data
// management UI (export / import / reset / backup restore) is no longer
// an always-visible pane. This command opens it in the on-demand overlay,
// reusing the existing data pane DOM and all of its wiring in main.ts.
const data: CommandDef = {
  name: 'data',
  aliases: ['backup'],
  description: 'データ管理パネルを開く（export / import / reset / バックアップ復元）',
  usage: 'data',
  run(ctx) {
    ctx.openView?.('data');
    return { text: 'data パネルを開きました（閉じる: close / Esc / ×）' };
  },
};
export default data;
