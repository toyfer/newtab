import type { CommandDef } from '../terminal/types';

// scripts.ts — composition revision (2026-12-13, newtab-v2-ui3): the
// user-command editor is no longer an always-visible pane. This command
// opens it in the on-demand overlay (`ucmd edit` reaches it too).
const scripts: CommandDef = {
  name: 'scripts',
  description: 'ユーザー定義コマンドのエディタパネルを開く',
  usage: 'scripts',
  run(ctx) {
    ctx.openView?.('scripts');
    return { text: 'scripts パネルを開きました（閉じる: close / Esc / ×）' };
  },
};
export default scripts;
