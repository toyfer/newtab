// js.ts — ad-hoc QuickJS script execution (DESIGN.md §5-P5).
// `js <code...>` runs the given JS in the QuickJS WASM sandbox (Web
// Worker): no DOM, no network; only args/print/panel cross the host
// boundary. Time and memory are bounded; errors print as text lines.

import type { CommandDef } from '../terminal/types';
import { runUserScript } from '../runtime/runner';

const js: CommandDef = {
  name: 'js',
  description: 'JS を QuickJS サンドボックスで実行（DOM・ネットワーク不可）',
  usage: 'js <code...>',
  async run(_ctx, args) {
    const code = args.join(' ');
    if (!code.trim()) return { text: 'usage: js <code...>' };
    const r = await runUserScript(code, []);
    if (r.panel) return { panel: { title: r.panel.title, lines: r.panel.lines } };
    const lines = [...r.output];
    if (r.result !== undefined) lines.push(r.result);
    if (r.error) lines.push(`error: ${r.error}`);
    return { text: lines.join('\n') || '(no output)' };
  },
};

export default js;
