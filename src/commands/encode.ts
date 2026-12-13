// encode.ts — Base64 (UTF-8 safe) and URL encode/decode (P3).
import type { CommandDef } from '../terminal/types';
import { dataFromResolved, err } from './_toolbox';
import { fileCandidates } from './_complete';

export function b64EncodeUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function b64DecodeUtf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const encode: CommandDef = {
  name: 'encode',
  aliases: ['decode'],
  description: 'Base64 / URL エンコード・デコード（UTF-8 対応）',
  usage: "encode [b64] '<text>' | encode b64decode '<base64>' | encode url '<text>' | encode urldecode '<text>'",
  complete: (c) => (c.argIndex === 0 ? ['b64', 'b64decode', 'url', 'urldecode', ...fileCandidates(c)] : fileCandidates(c)),
  async run(_ctx, args) {
    try {
      let mode = 'b64';
      let rest = args;
      const first = args[0]?.toLowerCase();
      if (first && ['b64', 'base64', 'b64decode', 'b64dec', 'url', 'urldecode', 'urldec'].includes(first)) {
        mode = first; rest = args.slice(1);
      }
      if (!rest.length) return err('encode', "usage: encode [b64|b64decode|url|urldecode] '<text>'");
      const input = await dataFromResolved(rest);
      if (mode === 'b64' || mode === 'base64') return { text: b64EncodeUtf8(input) };
      if (mode === 'b64decode' || mode === 'b64dec') return { text: b64DecodeUtf8(input) };
      if (mode === 'url') return { text: encodeURIComponent(input) };
      return { text: decodeURIComponent(input) };
    } catch (e) {
      return err('encode', e instanceof Error ? `デコードできませんでした: ${e.message}` : 'デコードできませんでした');
    }
  },
};

export default encode;
