// Vite turns the React code in web/ into plain files that a browser can run.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const projectFolder = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: `${projectFolder}web`,
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { fs: { allow: [projectFolder] } }, // web/ also uses shared/
});
