import type { CommandDef } from '../terminal/types';

const clear: CommandDef = {
  name: 'clear',
  description: 'ターミナルの出力を消去',
  usage: 'clear',
  run(ctx) {
    ctx.output.clear();
  },
};

export default clear;
