// runner.ts — main-thread entry point for running user scripts.
// Preferred path: a Web Worker (qjs-worker.ts) so the UI never freezes;
// the worker is terminated if it does not answer within the deadline
// (+ grace), which kills even a script the in-QuickJS interrupt somehow
// failed to stop. Fallback path (no Worker — e.g. headless tests): run
// in-process via sandbox.ts, where the QuickJS interrupt handler still
// enforces the same time/memory bounds.

import { runScript, DEFAULT_TIMEOUT_MS, type RunOptions, type ScriptRunResult } from './sandbox';
import type { WorkerRequest, WorkerResponse } from './qjs-worker';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (r: ScriptRunResult) => void>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./qjs-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const resolve = pending.get(e.data.id);
      if (resolve) { pending.delete(e.data.id); resolve(e.data.result); }
    };
    worker.onerror = () => { /* next call recreates / falls back */ worker = null; };
    return worker;
  } catch {
    return null;
  }
}

export async function runUserScript(code: string, args: string[] = [], opts: RunOptions = {}): Promise<ScriptRunResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const w = getWorker();
  if (!w) return runScript(code, args, opts);
  const id = nextId++;
  return new Promise<ScriptRunResult>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      // Hard kill: terminate the worker; a fresh one is created lazily
      // for the next run. The UI thread was never blocked.
      try { w.terminate(); } catch { /* ignore */ }
      if (worker === w) worker = null;
      resolve({ output: [], error: `タイムアウトしました（${timeoutMs}ms）`, timedOut: true });
    }, timeoutMs + 1500);
    pending.set(id, (r) => { clearTimeout(timer); resolve(r); });
    const req: WorkerRequest = { id, code, args, timeoutMs, memoryLimitBytes: opts.memoryLimitBytes };
    w.postMessage(req);
  });
}

/** Test hook: forget any live worker (used between test cases). */
export function resetRunnerWorker(): void {
  try { worker?.terminate(); } catch { /* ignore */ }
  worker = null;
  pending.clear();
}
