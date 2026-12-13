// qjs-worker.ts — Web Worker host for the QuickJS sandbox (§5-P5).
// User scripts execute HERE, off the main thread: even while QuickJS is
// running, the UI thread never blocks. The main thread (runner.ts)
// additionally enforces a hard deadline by terminating this Worker, so
// a runaway script is killed twice over (QuickJS interrupt inside, and
// Worker.terminate outside). The worker imports only sandbox.ts — it
// has no access to the page DOM by construction (Worker global scope).

import { runScript, type ScriptRunResult } from './sandbox';

export interface WorkerRequest { id: number; code: string; args: string[]; timeoutMs?: number; memoryLimitBytes?: number }
export interface WorkerResponse { id: number; result: ScriptRunResult }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(msg: WorkerResponse): void;
};

scope.onmessage = (e) => {
  const { id, code, args, timeoutMs, memoryLimitBytes } = e.data;
  void runScript(code, args, { timeoutMs, memoryLimitBytes }).then((result) => {
    scope.postMessage({ id, result });
  });
};
