import type { CommandDef } from '../terminal/types';
import { FONTS, FONT_IDS, applyFont, currentFont } from '../theme/fonts';

// `font` — lazy webfont switching (job newtab-themes, 2026-12-13).
// Listing or showing the current font fetches NOTHING; a font's
// payload is downloaded only at the moment it is selected here
// (applyFont → loadFont), and served from the browser cache after
// that. `font default` returns to the built-in system stack.

const font: CommandDef = {
  complete: (c) => (c.argIndex === 0 ? [...FONT_IDS] : []),
  name: 'font',
  description: 'フォントを表示・切り替え（選択した時点で初めて読み込む遅延ロード）',
  usage: 'font [default|mplus1code|noto-mono-cjk|biz-udgothic|jetbrains]',
  run(_ctx, args) {
    const next = args[0]?.toLowerCase();
    if (!next) {
      const cur = currentFont();
      const lines = [`現在のフォント: ${cur.id}（${cur.label}）`, 'フォント一覧（選択時にダウンロード）:'];
      for (const f of FONTS) {
        const jp = f.jp === 'native' ? '日本語グリフ内蔵' : '日本語はフォールバックで対応';
        const note = f.note ? `・${f.note}` : '';
        lines.push(`  ${f.id} — ${f.label}（${jp}${note}）`);
      }
      return { text: lines.join('\n') };
    }
    if (!FONT_IDS.includes(next)) {
      return { text: `font: 不正な値です: ${args[0]}（${FONT_IDS.join(' / ')}）` };
    }
    const def = applyFont(next);
    return {
      text: def.id === 'default'
        ? 'フォントを default（システム等幅）に戻しました'
        : `フォントを ${def.id}（${def.label}）に切り替えました（初回はダウンロード後に適用されます）`,
    };
  },
};

export default font;
