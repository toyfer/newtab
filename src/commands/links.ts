import type { CommandDef } from '../terminal/types';

// links.ts — composition revision (2026-12-13, newtab-v2-ui3): links are
// no longer an always-visible pane. This command opens the on-demand
// overlay reusing the existing links widget DOM/logic. Opening a link by
// name stays with `open <name>` / `list links` (unchanged).
const links: CommandDef = {
  name: 'links',
  description: 'リンク一覧パネルを開く（オンデマンド表示）',
  usage: 'links',
  run(ctx) {
    ctx.openView?.('links');
    return { text: 'links パネルを開きました（閉じる: close / Esc / ×）' };
  },
};
export default links;
