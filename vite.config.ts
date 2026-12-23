import {cpSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import type {Plugin} from 'vite';
import react from '@vitejs/plugin-react';

const root = import.meta.dirname;
const output = resolve(root, 'dist');
const assets = resolve(root, 'public');

const copyAppFiles = (): Plugin => ({
  name: 'copy-app-files',
  apply: 'build',
  closeBundle: () => {
    for (const name of ['manifest.json', 'entity-extensions.json']) {
      cpSync(resolve(root, name), resolve(output, name));
    }
    for (const name of readdirSync(assets)) {
      cpSync(resolve(assets, name), resolve(output, name), {recursive: true});
    }
  }
});

export default defineConfig({
  plugins: [react(), copyAppFiles()],
  root: './src',
  base: '',
  publicDir: 'public',
  build: {
    outDir: output,
    emptyOutDir: false,
    copyPublicDir: false,
    target: ['es2022'],
    assetsDir: 'widgets/assets',
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        autoReply: resolve(root, 'src/widgets/auto-reply/index.html')
      }
    }
  }
});
