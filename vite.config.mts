import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// This file is an ES module, where __dirname does not exist. Derive the folder from the module URL instead.
const root = fileURLToPath(new URL('.', import.meta.url));

/** The strict page CSP blocks Vite's dev client, so it is removed in `npm run dev` only. */
const relaxCspInDev = (): Plugin => ({
  name: 'relax-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''),
});

export default defineConfig({
  root: path.resolve(root, 'src/renderer'),
  base: './',
  plugins: [react(), relaxCspInDev()],
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  build: {
    outDir: path.resolve(root, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    rollupOptions: {
      input: {
        app: path.resolve(root, 'src/renderer/app/index.html'),
        countdown: path.resolve(root, 'src/renderer/countdown/index.html'),
      },
    },
  },
});
