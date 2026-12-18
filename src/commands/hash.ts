// hash.ts — SHA family hashes over text input via Web Crypto (P3).
// A compact pure-TS SHA-256 is kept as a fallback for environments
// without crypto.subtle (e.g. jsdom tests / non-secure contexts).
import type { CommandDef } from '../terminal/types';
import { dataFromResolved, err } from './_toolbox';
import { fileCandidates } from './_complete';

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256Hex(bytes: Uint8Array): string {
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const len = bytes.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[len] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(total - 4, len * 8, false);
  dv.setUint32(total - 8, Math.floor(len / 0x20000000), false);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(off + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

const ALGOS: Record<string, string> = {
  'sha-1': 'SHA-1', sha1: 'SHA-1',
  'sha-256': 'SHA-256', sha256: 'SHA-256',
  'sha-384': 'SHA-384', sha384: 'SHA-384',
  'sha-512': 'SHA-512', sha512: 'SHA-512',
};

const hash: CommandDef = {
  name: 'hash',
  description: 'テキストのハッシュ（SHA-256 既定、Web Crypto）',
  completion: { keywords: ["ハッシュ","チェックサム","sha"] },
  usage: "hash [sha1|sha256|sha384|sha512] '<text>'（改行は \\n と書く）",
  complete: (c) => (c.argIndex === 0 ? ['sha1', 'sha256', 'sha384', 'sha512', ...fileCandidates(c)] : fileCandidates(c)),
  async run(_ctx, args) {
    try {
      let algo = 'SHA-256';
      let rest = args;
      if (args[0] && ALGOS[args[0].toLowerCase()]) { algo = ALGOS[args[0].toLowerCase()]; rest = args.slice(1); }
      else if (args[0] && /^sha/i.test(args[0])) return err('hash', `未知のアルゴリズムです: ${args[0]}（sha1/sha256/sha384/sha512）`);
      if (!rest.length) return err('hash', "usage: hash [algo] '<text>'");
      const bytes = new TextEncoder().encode(await dataFromResolved(rest));
      let hex: string;
      if (globalThis.crypto?.subtle) {
        const buf = await crypto.subtle.digest(algo, bytes as BufferSource);
        hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
      } else if (algo === 'SHA-256') {
        hex = sha256Hex(bytes);
      } else {
        return err('hash', 'この環境では Web Crypto が使えないため SHA-256 のみ対応します');
      }
      return { text: `${algo}: ${hex}` };
    } catch (e) {
      return err('hash', e instanceof Error ? e.message : '不明なエラー');
    }
  },
};

export default hash;
