// unzip.ts — extract a ZIP stored in the workspace into the workspace
// (job newtab-completion-unzip, 2026-12-13; DESIGN.md §5-P4 extension).
//   unzip <file.zip>          → entries are PERSISTED as workspace files
//   unzip <file.zip> --temp   → entries live for this session only
// Guards run BEFORE anything is written (plan-then-write): per-file and
// total limits come from the user's configured file limits. Directory
// entries are skipped, entry paths are flattened to file names, and an
// entry whose flattened name already exists (in the workspace or
// earlier in the same archive) is skipped — never overwritten.
import { unzipSync } from 'fflate';
import type { CommandDef } from '../terminal/types';
import { err } from './_toolbox';
import { isTempFlag } from './load';
import { fileCandidates, tempFlagCandidate } from './_complete';
import {
  fmtSize, getFileLimits, listAllFiles, listTempFiles,
  resolveFileBlob, saveFile, setTempFile, totalStoredBytes,
  type FileLimits,
} from '../workspace/files';

export interface UnzipPlanEntry {
  /** Original entry path inside the archive. */
  entry: string;
  /** Flattened destination file name ('' when none). */
  name: string;
  size: number;
  action: 'extract' | 'skip';
  reason?: string;
}

/** Decide, for every archive entry, whether it will be extracted —
    purely, before any write. `existing` holds the file names already
    in the target workspace; `baseTotal` is its current byte total. */
export function planUnzip(
  entries: { name: string; size: number }[],
  existing: ReadonlySet<string>,
  limits: FileLimits,
  baseTotal: number,
): UnzipPlanEntry[] {
  const plan: UnzipPlanEntry[] = [];
  const taken = new Set(existing);
  let total = baseTotal;
  for (const e of entries) {
    const flat = e.name.split('/').pop() ?? '';
    const base: UnzipPlanEntry = { entry: e.name, name: flat, size: e.size, action: 'extract' };
    if (e.name.endsWith('/') || flat === '') {
      plan.push({ ...base, action: 'skip', reason: e.name.endsWith('/') ? 'ディレクトリエントリ' : 'ファイル名が空です' });
      continue;
    }
    if (taken.has(flat)) {
      plan.push({
        ...base, action: 'skip',
        reason: existing.has(flat) ? '同名ファイルが既にあります（上書きしません）' : '展開名がこの ZIP 内で重複しています',
      });
      continue;
    }
    if (e.size > limits.maxFileBytes) {
      plan.push({ ...base, action: 'skip', reason: `1ファイル上限超過（${fmtSize(e.size)} > ${fmtSize(limits.maxFileBytes)}）` });
      continue;
    }
    if (total + e.size > limits.maxTotalBytes) {
      plan.push({ ...base, action: 'skip', reason: `容量上限超過（合計が ${fmtSize(limits.maxTotalBytes)} を超えます）` });
      continue;
    }
    taken.add(flat);
    total += e.size;
    plan.push(base);
  }
  return plan;
}

const unzip: CommandDef = {
  name: 'unzip',
  description: 'ワークスペース内の ZIP をワークスペースへ展開',
  completion: { keywords: ["解凍","展開"] },
  usage: 'unzip <file.zip> [--temp] — 既定は保存、--temp はセッション内のみ。同名ファイルは上書きせずスキップ',
  complete: (c) => (c.argIndex === 0 ? fileCandidates(c) : tempFlagCandidate(c)),
  async run(_ctx, args) {
    try {
      const temp = args.some(isTempFlag);
      const rest = args.filter((a) => !isTempFlag(a));
      if (rest.length !== 1) return err('unzip', 'usage: unzip <file.zip> [--temp]');
      const found = await resolveFileBlob(rest[0]);
      if (!found) return err('unzip', `ファイルが見つかりません: ${rest[0]}（load で読み込んでください）`);
      const bytes = new Uint8Array(await found.blob.arrayBuffer());
      let data: Record<string, Uint8Array>;
      try {
        data = unzipSync(bytes);
      } catch {
        return err('unzip', `${rest[0]} は ZIP として読み取れませんでした`);
      }
      // Plan first (all guards), then write — an over-limit or
      // colliding entry never causes a partial silent overwrite.
      const existing = new Set((await listAllFiles()).map((f) => f.name));
      const baseTotal = temp
        ? listTempFiles().reduce((s, f) => s + f.size, 0)
        : await totalStoredBytes();
      const entries = Object.entries(data).map(([name, content]) => ({ name, size: content.length }));
      const plan = planUnzip(entries, existing, getFileLimits(), baseTotal);
      const lines: string[] = [];
      let extracted = 0;
      let skipped = 0;
      for (const p of plan) {
        if (p.action === 'skip') {
          skipped++;
          lines.push(`スキップ: ${p.entry} — ${p.reason ?? ''}`);
          continue;
        }
        const blob = new Blob([data[p.entry] as BlobPart], { type: 'application/octet-stream' });
        if (temp) setTempFile(p.name, blob);
        else await saveFile(p.name, blob);
        extracted++;
        lines.push(`展開: ${p.name} (${fmtSize(p.size)})`);
      }
      if (!plan.length) lines.push('（エントリがありません）');
      return {
        panel: {
          title: `unzip — ${rest[0]} → 展開 ${extracted} 件 / スキップ ${skipped} 件${temp ? ' [temp]' : ''}`,
          lines,
        },
      };
    } catch (e) {
      return err('unzip', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default unzip;
