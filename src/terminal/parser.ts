// parser.ts — tokeniser for the terminal input (DESIGN.md §3.2).
// Whitespace splits tokens; '…' and "…" group; backslash escapes the next
// character everywhere (inside double quotes too; inside single quotes a
// backslash is literal except before a single quote). An unterminated
// quote consumes the rest of the input as one token.

export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let has = false; // current token has any content (incl. empty quotes)
  let quote: "'" | '"' | null = null;

  const push = () => {
    if (has) tokens.push(cur);
    cur = '';
    has = false;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      else if (ch === '\\' && input[i + 1] === "'") { cur += "'"; i++; }
      else cur += ch;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === '\\' && i + 1 < input.length) { cur += input[i + 1]; i++; }
      else cur += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < input.length) {
      cur += input[i + 1];
      has = true;
      i++;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      push();
    } else {
      cur += ch;
      has = true;
    }
  }
  push();
  return tokens;
}

export interface ParsedInput {
  raw: string;
  tokens: string[];
  /** First token (command position), '' when empty. */
  head: string;
  args: string[];
}

export function parse(input: string): ParsedInput {
  const tokens = tokenize(input);
  return {
    raw: input,
    tokens,
    head: tokens[0] ?? '',
    args: tokens.slice(1),
  };
}


/** Escape a token for insertion into an unquoted command line. The parser
 * treats a backslash outside quotes as escaping the next character, so
 * whitespace and syntax characters remain part of one argument. */
export function escapeToken(value: string): string {
  return value.replace(/[\\\s"']/g, (ch) => String.fromCharCode(92) + ch);
}
