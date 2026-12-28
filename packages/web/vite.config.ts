import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { buildFrame } from '../../tools/build/frame.ts';

export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  // The page for extensions is a program of its own, which the server sends. Built along, so that both are always from the same source.
  plugins: [react(), { name: 'extension-frame', apply: 'build', closeBundle: () => buildFrame() }],
  build: {
    outDir: 'dist', emptyOutDir: true, assetsDir: 'files', target: ['chrome120', 'edge120', 'firefox125', 'safari17.4'], modulePreload: { polyfill: false }, manifest: true,
    // The tool that Vite would use is under a licence we don't take (decision 005). Compressed, it makes little difference.
    cssMinify: false,
    // Nothing is put into the page itself, the Content-Security-Policy would refuse it.
    assetsInlineLimit: 0,
  },
});
