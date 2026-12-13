import { defineConfig } from 'vite';

// Relative base so the built site works under the /newtab/ subpath
// (and any other subpath) on GitHub Pages.
export default defineConfig({
  base: './',
  // P5: the QuickJS worker is a module worker — quickjs-emscripten is
  // code-split, which Rollup cannot emit as an IIFE worker.
  worker: { format: 'es' },
});
