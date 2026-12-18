// zip.ts — inspect a ZIP file stored in the workspace (§5-P4:
// 内容確認・展開一覧). The archive is read from the workspace by name
// (persisted or temp) and listed; nothing is extracted to disk and
// nothing leaves the browser.
import { unzipSync } from 'fflate';
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';
import { fmtSize, resolveFileBlob } from '../workspace/files';
import { fileCandidates } from './_complete';

export interface ZipEntryInfo {
  name: string;
  /** Uncompressed size in bytes. */
  size: number;
}

/** List the entries of a ZIP archive (names + uncompressed sizes). */
export function listZipEntries(bytes: Uint8Array): ZipEntryInfo[] {
  const data = unzipSync(bytes);
  return Object.entries(data)
    .map(([name, content]) => ({ name, size: content.length }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const zip: CommandDef = {
  name: 'zip',
  description: 'ZIP ファイルの内容確認（展開一覧）',
  completion: { keywords: ["圧縮","アーカイブ"] },
  usage: 'zip [list] <file.zip> — ワークスペース内の ZIP の中身を一覧する',
  complete: (c) => {
    if (c.argIndex === 0) return ['list', ...fileCandidates(c)];
    if (c.argIndex === 1 && c.args[0]?.toLowerCase() === 'list') return fileCandidates(c);
    return [];
  },
  async run(_ctx, args) {
    try {
      let rest = args;
      if (rest[0]?.toLowerCase() === 'list') rest = rest.slice(1);
      if (rest.length !== 1) return err('zip', 'usage: zip [list] <file.zip>');
      const found = await resolveFileBlob(rest[0]);
      if (!found) return err('zip', `ファイルが見つかりません: ${rest[0]}（load で読み込んでください）`);
      const bytes = new Uint8Array(await found.blob.arrayBuffer());
      let entries: ZipEntryInfo[];
      try {
        entries = listZipEntries(bytes);
      } catch {
        return err('zip', `${rest[0]} は ZIP として読み取れませんでした`);
      }
      const total = entries.reduce((s, e) => s + e.size, 0);
      const lines = entries.map((e) => `${e.name}  ${fmtSize(e.size)}`);
      lines.push(`— 合計 ${entries.length} 件 / 展開時 ${fmtSize(total)}（アーカイブ ${fmtSize(bytes.length)}）`);
      return { panel: { title: `zip list — ${rest[0]}${found.temp ? ' [temp]' : ''} (${entries.length} 件)`, lines } };
    } catch (e) {
      return err('zip', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default zip;
