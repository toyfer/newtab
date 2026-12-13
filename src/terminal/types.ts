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

export interface CommandDef {
  name: string;
  aliases?: string[];
  description: string;
  usage?: string;
  /** P5: true for user-defined commands (marked distinctly in help/list/completion). */
  userDefined?: boolean;
  run(ctx: CommandContext, args: string[]): Promise<CommandResult> | CommandResult;
}

export interface BangDef {
  key: string;
  template: string;
}

export type CompletionKind = 'command' | 'bang' | 'link' | 'file';

export interface CompletionCandidate {
  /** Text inserted when the candidate is accepted (first token). */
  value: string;
  kind: CompletionKind;
  /** Human label shown in help/hints. */
  label: string;
}
