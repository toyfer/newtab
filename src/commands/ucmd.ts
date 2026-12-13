// ucmd.ts — manage user-defined commands (DESIGN.md §5-P5).
// Definitions are stored in Dexie and registered alongside built-ins.
// Creating/editing script bodies happens in the scripts editor pane
// (data-pane exception pattern); this command lists, deletes and opens
// the editor for a command.

import type { CommandDef } from '../terminal/types';
import {
  deleteUserCommand, getUserCommandHooks, listUserCommands, syncUserCommands,
} from '../runtime/userCommands';

const ucmd: CommandDef = {
  name: 'ucmd',
  description: 'ユーザー定義コマンドの管理（一覧・削除・エディタ起動）',
  usage: 'ucmd list | ucmd rm <name> | ucmd edit [name]',
  async run(_ctx, args) {
    const sub = (args[0] ?? 'list').toLowerCase();
    const hooks = getUserCommandHooks();
    if (sub === 'list') {
      const recs = await listUserCommands();
      if (recs.length === 0) return { text: 'ユーザー定義コマンドはまだありません（scripts ペインで作成できます）' };
      return {
        panel: {
          title: `ucmd — ユーザー定義コマンド (${recs.length})`,
          lines: recs.map((r) => `${r.name} [user]: ${r.description}`),
        },
      };
    }
    if (sub === 'rm' || sub === 'del' || sub === 'delete') {
      const name = args[1];
      if (!name) return { text: 'usage: ucmd rm <name>' };
      await deleteUserCommand(name);
      if (hooks) await syncUserCommands(hooks.registry);
      return { text: `ucmd: 削除しました: ${name.toLowerCase()}` };
    }
    if (sub === 'edit' || sub === 'new') {
      if (hooks?.openEditor) {
        hooks.openEditor(args[1]);
        return { text: 'scripts ペインでエディタを開きました' };
      }
      return { text: 'エディタは scripts ペインで開いてください' };
    }
    return { text: 'usage: ucmd list | ucmd rm <name> | ucmd edit [name]' };
  },
};

export default ucmd;
