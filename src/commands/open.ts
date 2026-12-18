import type { CommandDef } from '../terminal/types';
import { isUrlLike, toAbsoluteUrl } from '../terminal/url';
import { linkCandidates } from './_complete';

const open: CommandDef = {
  name: 'open',
  description: 'リンク名または URL を開く',
  completion: { keywords: ["開く","ブックマーク","リンク"] },
  usage: 'open <link-name|url>',
  complete: (c) => linkCandidates(c),
  run(ctx, args) {
    const target = args.join(' ').trim();
    if (!target) return { text: 'usage: open <link-name|url>' };
    if (isUrlLike(target)) {
      ctx.openUrl(toAbsoluteUrl(target));
      return { text: `open: ${toAbsoluteUrl(target)}` };
    }
    const q = target.toLowerCase();
    const links = ctx.links();
    const exact = links.find((l) => l.name.toLowerCase() === q);
    const hit = exact ?? links.find((l) => l.name.toLowerCase().startsWith(q));
    if (hit) {
      ctx.openUrl(hit.url);
      return { text: `open: ${hit.name} → ${hit.url}` };
    }
    return { text: `open: リンクが見つかりません: ${target}` };
  },
};

export default open;
