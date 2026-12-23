import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: resolve(import.meta.dirname, '..'),
  server: {port: 5198, strictPort: true}
});
