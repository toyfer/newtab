import type { CommandDef } from '../terminal/types';

// close.ts — close the on-demand overlay opened by links/data/scripts.
const close: CommandDef = {
  name: 'close',
  description: '開いているパネル（links / data / scripts）を閉じる',
  usage: 'close',
  run(ctx) {
    ctx.closeView?.();
    return { text: 'パネルを閉じました' };
  },
};
export default close;
