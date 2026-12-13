import { defineConfig } from 'vite';

// Relative base so the built site works under the /newtab/ subpath
// (and any other subpath) on GitHub Pages.
export default defineConfig({
  base: './',
});
