// sandbox.ts — QuickJS WASM execution core (DESIGN.md §5-P5).
// Package choice (recorded in the job status file): npm package
// `quickjs-emscripten` 0.32.0 — no vendored prebuilt WASM; Vite bundles
// the package's WASM as an asset and Actions builds it like everything
// else (the only build path).
//
// Isolation contract: the script runs in a fresh QuickJS context. The
// QuickJS global has NO window/document/fetch/XMLHttpRequest — there is
// no DOM and no network to reach. The ONLY host surface exposed is:
//   args: string[]            — the command arguments
//   print(...values): void    — appends one output line
//   panel(title, ...lines)    — asks the host to show a panel result
// Nothing else crosses the boundary.
//
// Bounded execution: a wall-clock deadline drives the QuickJS interrupt
// handler (a runaway/infinite loop is aborted by the runtime itself) and
// a memory limit is set on the runtime. Errors — syntax, runtime,
// timeout, memory — are returned as data, never thrown across dispatch.

import { getQuickJS, type QuickJSContext, type QuickJSRuntime } from 'quickjs-emscripten';

export interface ScriptPanel { title: string; lines: string[] }

export interface ScriptRunResult {
  /** Lines produced via print() (plus the completion value, if any). */
  output: string[];
  panel?: ScriptPanel;
  /** Completion value of the script, stringified, when not undefined. */
  result?: string;
  /** Error message (syntax / runtime / timeout / memory) when failed. */
  error?: string;
  timedOut: boolean;
}

export interface RunOptions {
  timeoutMs?: number;
  memoryLimitBytes?: number;
}

export const DEFAULT_TIMEOUT_MS = 2000;
export const DEFAULT_MEMORY_LIMIT = 32 * 1024 * 1024;

function stringify(ctx: QuickJSContext, value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return 'undefined';
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  } catch {
    return String(value);
  }
}

export async function runScript(code: string, args: string[] = [], opts: RunOptions = {}): Promise<ScriptRunResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const memoryLimit = opts.memoryLimitBytes ?? DEFAULT_MEMORY_LIMIT;
  const output: string[] = [];
  let panel: ScriptPanel | undefined;
  let runtime: QuickJSRuntime | undefined;
  let ctx: QuickJSContext | undefined;
  const deadline = Date.now() + timeoutMs;
  let timedOut = false;
  try {
    const QJS = await getQuickJS();
    runtime = QJS.newRuntime();
    runtime.setMemoryLimit(memoryLimit);
    runtime.setInterruptHandler(() => {
      if (Date.now() > deadline) { timedOut = true; return true; }
      return false;
    });
    ctx = runtime.newContext();

    // Host API: args (data only, via a JSON literal — args are strings).
    const argsHandle = ctx.evalCode(`JSON.parse(${JSON.stringify(JSON.stringify(args))})`, 'args.json');
    if (argsHandle.error) { argsHandle.error.dispose(); throw new Error('args の受け渡しに失敗しました'); }
    ctx.setProp(ctx.global, 'args', argsHandle.value);
    argsHandle.value.dispose();

    const printFn = ctx.newFunction('print', (...handles) => {
      output.push(handles.map((h) => stringify(ctx!, ctx!.dump(h))).join(' '));
    });
    ctx.setProp(ctx.global, 'print', printFn);
    printFn.dispose();

    const panelFn = ctx.newFunction('panel', (...handles) => {
      const vals = handles.map((h) => stringify(ctx!, ctx!.dump(h)));
      panel = { title: vals[0] ?? '', lines: vals.slice(1) };
    });
    ctx.setProp(ctx.global, 'panel', panelFn);
    panelFn.dispose();

    const evaluated = ctx.evalCode(code, 'user-script.js');
    if (evaluated.error) {
      const err = ctx.dump(evaluated.error) as { name?: string; message?: string } | string;
      evaluated.error.dispose();
      const msg = typeof err === 'string' ? err : (err?.message ?? String(err));
      if (timedOut || /interrupt/i.test(msg)) {
        return { output, panel, error: `タイムアウトしました（${timeoutMs}ms）`, timedOut: true };
      }
      return { output, panel, error: msg, timedOut: false };
    }
    const value = ctx.dump(evaluated.value);
    evaluated.value.dispose();
    const result = value === undefined ? undefined : stringify(ctx, value);
    return { output, panel, result, timedOut: false };
  } catch (err) {
    if (timedOut) return { output, panel, error: `タイムアウトしました（${timeoutMs}ms）`, timedOut: true };
    return { output, panel, error: err instanceof Error ? err.message : String(err), timedOut: false };
  } finally {
    try { ctx?.dispose(); } catch { /* already disposed */ }
    try { runtime?.dispose(); } catch { /* already disposed */ }
  }
}

/** Syntax sanity check via the QuickJS runtime itself: the code is
    compiled (as a function body, so top-level constructs parse the same
    way the runner accepts them) but NOT executed. Returns an error
    message, or null when the code parses. */
export async function checkScriptSyntax(code: string): Promise<string | null> {
  const probe = await runScript(`new Function(${JSON.stringify(code)});`, [], { timeoutMs: 2000 });
  if (!probe.error) return null;
  // A compile failure surfaces as a SyntaxError message; anything else
  // from the probe harness itself is not a syntax problem in user code.
  return probe.error;
}
