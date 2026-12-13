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

// --- P4: file-argument support (§3.4) ---
// A data argument that is exactly the NAME of a workspace file
// (persisted or temp) is read from the workspace instead of being used
// as literal text:  csv check budget.csv
// File content is used RAW (no \n escape expansion — real files already
// contain real newlines). Anything that is not an existing file name
// falls through to the pasted-text behaviour, unchanged.
import { resolveFileText } from '../workspace/files';

/** If `token` names a workspace file, return its raw text; else null. */
export async function fileTextIfFile(token: string): Promise<string | null> {
  if (!token || /\s/.test(token)) return null;
  try { return await resolveFileText(token); } catch { return null; }
}

/** Like dataFrom, but a single-token file reference wins. */
export async function dataFromResolved(args: string[], start = 0): Promise<string> {
  const slice = args.slice(start);
  if (slice.length === 1) {
    const t = await fileTextIfFile(slice[0]);
    if (t !== null) return t;
  }
  return dataFrom(args, start);
}

/** Resolve one token: file content if it names a file, else the token
    with escapes expanded (the pasted-text behaviour). */
export async function resolveToken(token: string): Promise<string> {
  const t = await fileTextIfFile(token);
  return t !== null ? t : decodeEscapes(token);
}

/** Contained error result — commands return this instead of throwing. */
export function err(cmd: string, msg: string): { text: string } {
  return { text: `${cmd}: error: ${msg}` };
}

export const MULTILINE_HINT =
  "複数行データは1つの引数にまとめ、改行は \\n と書く（例: 'a,b\\n1,2'）";
