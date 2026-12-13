// userCommands.ts — user-defined commands (DESIGN.md §5-P5).
// Definitions live in Dexie (`userCommands` table, v4) and are turned
// into ordinary CommandDefs registered in the same registry as the
// built-ins, with the SAME contract: args in (string[]), {text} or
// {panel} out. They are marked `userDefined` so help/list/completion
// show them distinctly. Execution always goes through the QuickJS
// sandbox runner — a user script never runs in the page context.

import { db, type UserCommand } from '../storage/db';
import type { CommandRegistry } from '../terminal/registry';
import type { CommandDef, CommandResult } from '../terminal/types';
import { checkScriptSyntax } from './sandbox';
import { runUserScript } from './runner';

export type { UserCommand };

const NAME_RE = /^[a-z][a-z0-9_-]*$/;

export function validateUserCommandName(name: string, builtinNames: Iterable<string>): string {
  const n = name.trim().toLowerCase();
  if (!NAME_RE.test(n)) throw new Error('コマンド名は英字で始まる英数字・-・_ のみ使えます');
  for (const b of builtinNames) {
    if (b.toLowerCase() === n) throw new Error(`組み込みコマンドと同名です: ${n}`);
  }
  return n;
}

export async function listUserCommands(): Promise<UserCommand[]> {
  return db.userCommands.orderBy('name').toArray();
}

export async function getUserCommand(name: string): Promise<UserCommand | undefined> {
  return db.userCommands.get(name.trim().toLowerCase());
}

/** Save (create or replace) a user command. The code is syntax-checked
    via the QuickJS runtime BEFORE anything is stored; a syntax error
    rejects the save and stores nothing. */
export async function saveUserCommand(
  input: { name: string; description: string; code: string },
  builtinNames: Iterable<string> = [],
): Promise<UserCommand> {
  const name = validateUserCommandName(input.name, builtinNames);
  if (!input.code.trim()) throw new Error('スクリプトが空です');
  const syntaxError = await checkScriptSyntax(input.code);
  if (syntaxError) throw new Error(`構文エラー: ${syntaxError}`);
  const rec: UserCommand = {
    name,
    description: input.description.trim() || name,
    code: input.code,
    updatedAt: new Date().toISOString(),
  };
  await db.userCommands.put(rec);
  return rec;
}

export async function deleteUserCommand(name: string): Promise<void> {
  await db.userCommands.delete(name.trim().toLowerCase());
}

/** Build the CommandDef for a stored user command. Output contract is
    identical to built-ins: print()/result → {text}, panel() → {panel};
    script errors become a normal text line, never a thrown exception. */
export function userCommandDef(rec: UserCommand): CommandDef {
  return {
    name: rec.name,
    description: rec.description,
    usage: `${rec.name} [args...]`,
    userDefined: true,
    async run(_ctx, args): Promise<CommandResult> {
      const r = await runUserScript(rec.code, args);
      if (r.panel) return { panel: { title: r.panel.title, lines: r.panel.lines } };
      const lines = [...r.output];
      if (r.result !== undefined) lines.push(r.result);
      if (r.error) lines.push(`error: ${r.error}`);
      return { text: lines.join('\n') || '(no output)' };
    },
  };
}

const registeredUserNames = new Set<string>();

/** (Re)load all stored user commands into the registry, replacing any
    previously registered user commands. Built-ins are untouched. */
export async function syncUserCommands(registry: CommandRegistry): Promise<UserCommand[]> {
  for (const n of registeredUserNames) registry.unregister(n);
  registeredUserNames.clear();
  const recs = await listUserCommands();
  for (const rec of recs) {
    registry.register(userCommandDef(rec));
    registeredUserNames.add(rec.name);
  }
  return recs;
}

/** Hooks set by main.ts so the `ucmd` command can resync the live
    registry and open the editor pane. Absent in headless contexts. */
export interface UserCommandHooks {
  registry: CommandRegistry;
  builtinNames(): Iterable<string>;
  openEditor?(name?: string): void;
}
let hooks: UserCommandHooks | null = null;
export function setUserCommandHooks(h: UserCommandHooks | null): void { hooks = h; }
export function getUserCommandHooks(): UserCommandHooks | null { return hooks; }
