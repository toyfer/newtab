// types.ts — shared contracts for the terminal framework (DESIGN.md §3.2).
// A command is one module under src/commands/ default-exporting a
// CommandDef; the registry derives names, aliases, help and completion
// candidates from the definitions (no hand-synced lists).

export interface PanelLink {
  name: string;
  url: string;
  desc?: string;
}

/** Structured result rendered as a panel/card by output.ts (§3.2). */
export interface PanelPayload {
  title: string;
  lines?: string[];
  links?: PanelLink[];
}

export type CommandResult =
  | { text: string }
  | { panel: PanelPayload }
  | void;

/** Sink a command writes through; implemented by output.ts. */
export interface OutputSink {
  print(text: string): void;
  showPanel(panel: PanelPayload): void;
  clear(): void;
}

export interface HistoryLike {
  add(text: string): Promise<void>;
  /** Newest first. */
  list(limit?: number): Promise<string[]>;
  clear(): Promise<void>;
}

export interface FlatLink {
  name: string;
  url: string;
  desc: string;
  group: string;
}

export interface CommandContext {
  output: OutputSink;
  openUrl(url: string): void;
  registry: {
    all(): CommandDef[];
    helpLines(): string[];
  };
  history: HistoryLike;
  /** Current bookmark links (flattened), from the live dataset. */
  links(): FlatLink[];
  bangs(): Map<string, string>;
  getTheme(): string;
  setTheme(theme: 'light' | 'dark' | 'system'): void;
  /** UI3: open an on-demand overlay view (links / data / scripts).
      Optional so headless contexts (tests) need no DOM. */
  openView?(view: 'links' | 'data' | 'scripts'): void;
  /** UI3: close the on-demand overlay, if open. */
  closeView?(): void;
}

/** Live data a completion provider may draw candidates from — the same
    snapshot the registry builds its flat candidate list from. */
export interface CompletionData {
  bangs: BangDef[];
  links: FlatLink[];
  files: string[];
}

/** Context for context-aware argument completion (job
    newtab-completion-unzip, 2026-12-13). A command optionally declares
    `complete` on its CommandDef; the registry calls it when the cursor
    is in an argument position of that command. Providers are
    SYNCHRONOUS and pure: every datum they need (workspace file names,
    bookmark links, the registered command list) is already held
    synchronously by the registry, so no async path is introduced. */
export interface CompletionContext {
  /** Arguments before the one being completed (command name excluded). */
  args: string[];
  /** Index of the argument being completed (0 = first argument). */
  argIndex: number;
  /** The partial text of the argument being completed. */
  partial: string;
  data: CompletionData;
  /** All registered commands, user-defined ones included. */
  commands: CommandDef[];
}

export interface CommandDef {
  name: string;
  aliases?: string[];
  description: string;
  usage?: string;
  /** P5: true for user-defined commands (marked distinctly in help/list/completion). */
  userDefined?: boolean;
  /** Optional discovery metadata for fuzzy completion. */
  completion?: { keywords?: string[]; priority?: number };
  /** Context-aware argument completion: candidates for the argument at
      ctx.argIndex. Plain strings are accepted (kind 'arg'); return
      CompletionCandidate[] when a specific kind (file / link) applies.
      Omit for commands whose arguments have no meaningful candidates. */
  complete?(ctx: CompletionContext): (CompletionCandidate | string)[];
  run(ctx: CommandContext, args: string[]): Promise<CommandResult> | CommandResult;
}

export interface BangDef {
  key: string;
  template: string;
}

export type CompletionKind = 'command' | 'bang' | 'link' | 'file' | 'arg';

export interface CompletionCandidate {
  /** Text inserted when the candidate is accepted (first token). */
  value: string;
  kind: CompletionKind;
  /** Human label shown in help/hints. */
  label: string;
  /** Search terms and tie-break priority for contextual suggestions. */
  keywords?: string[];
  priority?: number;
}
