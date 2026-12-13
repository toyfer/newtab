// xml.ts — XML syntax check via DOMParser (P3).
import type { CommandDef } from '../terminal/types';
import { dataFromResolved, err, MULTILINE_HINT } from './_toolbox';
import { fileCandidates } from './_complete';

const xml: CommandDef = {
  name: 'xml',
  description: 'XML の構文検査（DOMParser）',
  usage: `xml '<xml>' — ${MULTILINE_HINT}`,
  complete: (c) => (c.argIndex === 0 ? fileCandidates(c) : []),
  async run(_ctx, args) {
    try {
      if (!args.length) return err('xml', "usage: xml '<xml>'");
      const input = await dataFromResolved(args);
      if (!input.trim()) return err('xml', '入力が空です');
      const doc = new DOMParser().parseFromString(input, 'text/xml');
      const perr = doc.querySelector('parsererror');
      if (perr) {
        const msg = (perr.textContent ?? 'parse error').trim().replace(/\s+/g, ' ');
        return err('xml', `構文エラー: ${msg.slice(0, 300)}`);
      }
      const root = doc.documentElement;
      const count = doc.getElementsByTagName('*').length;
      return { text: `xml: 妥当な XML です（ルート要素: <${root.tagName}>、要素数: ${count}）` };
    } catch (e) {
      return err('xml', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default xml;
