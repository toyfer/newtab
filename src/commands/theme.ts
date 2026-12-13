import type { CommandDef } from '../terminal/types';

const THEMES = ['light', 'dark', 'system'] as const;

const theme: CommandDef = {
  name: 'theme',
  description: 'テーマを表示・切り替え（suite 共通キー suite-theme）',
  usage: 'theme [light|dark|system]',
  run(ctx, args) {
    const next = args[0]?.toLowerCase();
    if (!next) return { text: `現在のテーマ: ${ctx.getTheme()}（light / dark / system から指定可）` };
    if ((THEMES as readonly string[]).includes(next)) {
      ctx.setTheme(next as (typeof THEMES)[number]);
      return { text: `テーマを ${next} に切り替えました` };
    }
    return { text: `theme: 不正な値です: ${args[0]}（light / dark / system）` };
  },
};

export default theme;
