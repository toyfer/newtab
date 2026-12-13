// rm.ts — delete a workspace file by name (persisted and/or temp).
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';
import { removeFile } from '../workspace/files';
import { fileCandidates } from './_complete';

const rm: CommandDef = {
  name: 'rm',
  description: 'ワークスペースのファイルを削除',
  usage: 'rm <file>',
  complete: (c) => (c.argIndex === 0 ? fileCandidates(c) : []),
  async run(_ctx, args) {
    try {
      if (args.length !== 1) return err('rm', 'usage: rm <file>');
      const where = await removeFile(args[0]);
      if (!where) return err('rm', `ファイルが見つかりません: ${args[0]}`);
      return { text: `rm: ${args[0]} を削除しました${where === 'temp' ? '（一時ファイル）' : ''}` };
    } catch (e) {
      return err('rm', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default rm;
