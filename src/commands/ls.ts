// ls.ts — list workspace files (persisted + temp). Temp files are
// visibly distinguished with a [temp] marker (§6 Q4).
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';
import { fmtSize, getFileLimits, listAllFiles, totalStoredBytes } from '../workspace/files';
import { fileCandidates } from './_complete';

const ls: CommandDef = {
  name: 'ls',
  description: 'ワークスペースのファイル一覧',
  usage: 'ls — [temp] は一時読み込み（保存されていない）ファイル',
  complete: (c) => fileCandidates(c),
  async run(_ctx, _args) {
    try {
      const files = await listAllFiles();
      if (!files.length) return { text: 'ls: ファイルはありません（load で読み込めます）' };
      const limits = getFileLimits();
      const total = await totalStoredBytes();
      const lines = files.map((f) =>
        `${f.temp ? '[temp] ' : '       '}${f.name}  ${fmtSize(f.size)}  ${f.type}  added ${f.addedAt.slice(0, 10)}  used ${f.lastUsed.slice(0, 10)}`);
      lines.push(`— 保存済み合計: ${fmtSize(total)} / ${fmtSize(limits.maxTotalBytes)}（1ファイル上限 ${fmtSize(limits.maxFileBytes)}）`);
      return { panel: { title: `ls — ワークスペース (${files.length} 件)`, lines } };
    } catch (e) {
      return err('ls', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default ls;
