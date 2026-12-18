import type { CommandDef } from '../terminal/types';
import { PRESETS } from '../theme/presets';
import { currentSelection, selectLegacyTheme, selectPreset } from '../theme/appearance';

const LEGACY = ['light', 'dark', 'system'] as const;

const ALL = [...LEGACY, ...PRESETS.map((p) => p.id)].join(' / ');

function describeCurrent(): string {
  const sel = currentSelection();
  if (sel.kind === 'preset') {
    const p = PRESETS.find((x) => x.id === sel.id);
    return `現在のテーマ: preset ${sel.id}（${p?.note ?? ''}）`;
  }
  return `現在のテーマ: ${sel.theme}（light / dark / system から指定可）`;
}

const theme: CommandDef = {
  complete: (c) => (c.argIndex === 0 ? [...LEGACY, ...PRESETS.map((p) => p.id)] : []),
  name: 'theme',
  description: 'テーマを表示・切り替え（従来モード＋名前付きプリセット）',
  completion: { keywords: ["テーマ","色","外観"] },
  usage: 'theme [light|dark|system|ayu|ayu-mirage|github|vscode]',
  run(_ctx, args) {
    const next = args[0]?.toLowerCase();
    if (!next) {
      const lines = [describeCurrent(), 'プリセット:'];
      for (const p of PRESETS) lines.push(`  ${p.id} — ${p.note}`);
      lines.push(`指定可: ${ALL}`);
      return { text: lines.join('\n') };
    }
    if ((LEGACY as readonly string[]).includes(next)) {
      selectLegacyTheme(next as (typeof LEGACY)[number]);
      return { text: `テーマを ${next} に切り替えました` };
    }
    const preset = PRESETS.find((p) => p.id === next);
    if (preset) {
      selectPreset(preset.id);
      return { text: `テーマを preset ${preset.id} に切り替えました（${preset.note}）` };
    }
    return { text: `theme: 不正な値です: ${args[0]}（${ALL}）` };
  },
};

export default theme;
