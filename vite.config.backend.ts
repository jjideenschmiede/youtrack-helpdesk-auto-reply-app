import {readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import type {Plugin} from 'vite';

const source = resolve(import.meta.dirname, 'src/backend');
const extension = '.ts';

const entry = Object.fromEntries(
  readdirSync(source)
    .filter((name) => name.endsWith(extension) && !name.endsWith('.d.ts'))
    .map((name) => [name.slice(0, -extension.length), resolve(source, name)])
);

const extensionlessRequire = (): Plugin => ({
  name: 'extensionless-require',
  renderChunk: (code) => code.replace(/require\((['"])(\.\/[^'"]+)\.js\1\)/g, 'require($1$2$1)')
});

export default defineConfig({
  plugins: [extensionlessRequire()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    copyPublicDir: false,
    minify: false,
    target: 'es2020',
    lib: {
      entry,
      formats: ['cjs']
    },
    rollupOptions: {
      external: [/^@jetbrains\/youtrack-scripting-api\//],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        exports: 'named',
        esModule: false,
        generatedCode: {preset: 'es2015', symbols: false}
      }
    }
  }
});
