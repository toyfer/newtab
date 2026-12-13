// _complete.ts — shared completion-provider helpers for commands.
// Not a command itself (no default CommandDef export, so the registry's
// glob discovery skips it). Providers are synchronous and draw only on
// the registry snapshot (CompletionContext.data / .commands).

import type { CompletionCandidate, CompletionContext } from '../terminal/types';

/** Workspace file names (persisted + temp) as file candidates. */
export function fileCandidates(ctx: CompletionContext): CompletionCandidate[] {
  return ctx.data.files.map((f) => ({ value: f, kind: 'file' as const, label: f }));
}

/** Bookmark link names as link candidates (for `open`). */
export function linkCandidates(ctx: CompletionContext): CompletionCandidate[] {
  return ctx.data.links.map((l) => ({ value: l.name, kind: 'link' as const, label: l.name }));
}

/** The --temp flag, unless already present among the earlier args. */
export function tempFlagCandidate(ctx: CompletionContext): string[] {
  return ctx.args.includes('--temp') ? [] : ['--temp'];
}

/** Names of user-defined commands (for `ucmd rm/edit <name>`). */
export function userCommandNames(ctx: CompletionContext): string[] {
  return ctx.commands.filter((c) => c.userDefined).map((c) => c.name);
}

/** All registered command names + aliases (for `help <command>`). */
export function commandNames(ctx: CompletionContext): string[] {
  return ctx.commands.flatMap((c) => [c.name, ...(c.aliases ?? [])]);
}
