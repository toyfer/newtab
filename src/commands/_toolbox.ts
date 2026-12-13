// _toolbox.ts — shared helpers for the P3 toolbox commands.
// Not a command itself (no default CommandDef export, so the registry's
// glob discovery skips it).
//
// Multi-line input mechanism (P3): the terminal input is a single line,
// so multi-line data is supplied as ONE quoted argument with escape
// sequences written literally:  csv check 'name,age\n"Tanaka",30\n"Sato",25'
// Inside single quotes the P2 parser preserves backslashes, and each
// command expands \n → newline, \t → tab, \r → CR, \\ → backslash via
// decodeEscapes() below. This is documented in every affected command's
// usage string.

/** Expand the documented \n / \t / \r / \\ escapes in pasted data. */
export function decodeEscapes(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const n = s[i + 1];
      if (n === 'n') { out += '\n'; i++; continue; }
      if (n === 't') { out += '\t'; i++; continue; }
      if (n === 'r') { out += '\r'; i++; continue; }
      if (n === '\\') { out += '\\'; i++; continue; }
    }
    out += s[i];
  }
  return out;
}

/** Join the remaining args (usually one quoted token) and expand escapes. */
export function dataFrom(args: string[], start = 0): string {
  return decodeEscapes(args.slice(start).join(' '));
}

/** Contained error result — commands return this instead of throwing. */
export function err(cmd: string, msg: string): { text: string } {
  return { text: `${cmd}: error: ${msg}` };
}

export const MULTILINE_HINT =
  "複数行データは1つの引数にまとめ、改行は \\n と書く（例: 'a,b\\n1,2'）";
