// load.ts — load a file into the workspace via the OS file picker
// (the established data-panel exception to command-line-only input).
//   load          → picker, files are PERSISTED in IndexedDB (§3.4)
//   load --temp   → picker, files live for this session only (§6 Q4):
//                   never written to Dexie, gone on reload, shown as
//                   [temp] in `ls`.
// Drag & drop onto the page also loads files (persisted; see main.ts).
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';
import { fmtSize, loadBrowserFiles } from '../workspace/files';
import { tempFlagCandidate } from './_complete';

export function isTempFlag(a: string): boolean {
  return a === '--temp' || a === 'temp' || a === '--ephemeral' || a === '一時';
}

/** Open a file picker and load the chosen files. Exported for tests. */
export function pickAndLoad(
  opts: { temp?: boolean; onDone?: (msg: string) => void; onError?: (msg: string) => void } = {},
): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.addEventListener('change', () => {
    void (async () => {
      const files = input.files ? [...input.files] : [];
      if (!files.length) return;
      try {
        const saved = await loadBrowserFiles(files, { temp: opts.temp });
        const label = opts.temp ? '一時読み込み（保存されません）' : '保存';
        opts.onDone?.(saved.map((m) => `load: ${label}しました: ${m.name} (${fmtSize(m.size)})${m.temp ? ' [temp]' : ''}`).join('\n'));
      } catch (e) {
        opts.onError?.(`load: error: ${e instanceof Error ? e.message : '不明なエラー'}`);
      }
    })();
  });
  input.click();
}

const load: CommandDef = {
  name: 'load',
  description: 'ファイルをワークスペースに読み込む（ファイル選択ダイアログ）',
  usage: 'load [--temp] — --temp は一時読み込み（保存せずセッション内のみ有効、リロードで消える）',
  complete: (c) => tempFlagCandidate(c),
  run(ctx, args) {
    try {
      const temp = args.some(isTempFlag);
      const unknown = args.filter((a) => !isTempFlag(a));
      if (unknown.length) return err('load', `usage: load [--temp]（引数はファイル名ではなくダイアログで選びます）`);
      pickAndLoad({
        temp,
        onDone: (msg) => ctx.output.print(msg),
        onError: (msg) => ctx.output.print(msg),
      });
      return {
        text: temp
          ? 'load: ファイル選択ダイアログを開きました（一時読み込み: 保存されず、このセッション内のみ有効です）'
          : 'load: ファイル選択ダイアログを開きました（選んだファイルはワークスペースに保存されます）',
      };
    } catch (e) {
      return err('load', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default load;
