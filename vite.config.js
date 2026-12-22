// Vite turns the React code in web/ into plain files that a browser can run.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const projectFolder = fileURLToPath(new URL('.', import.meta.url));

// Built files get a new name whenever they change, so the service worker cannot
// know them in advance. This writes the real list into it after every build.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    async closeBundle() {
      const dist = `${projectFolder}web/dist`;
      const files = (await readdir(dist, { recursive: true }))
        .map((file) => `/${file.replaceAll('\\', '/')}`)
        .filter((file) => /\.(?:js|css|svg|png|webmanifest)$/.test(file) || file.includes('latin-wdth'))
        .filter((file) => file !== '/sw.js');
      const page = await readFile(`${dist}/index.html`, 'utf8');
      const template = await readFile(`${projectFolder}web/service-worker.js`, 'utf8');
      const version = createHash('sha256').update(page + template + files.join()).digest('hex').slice(0, 12);
      await writeFile(`${dist}/sw.js`, template
        .replace('self.__FILES__', JSON.stringify(['/', ...files]))
        .replace('self.__VERSION__', JSON.stringify(version)));
    },
  };
}

export default defineConfig({
  root: `${projectFolder}web`,
  plugins: [react(), serviceWorker()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { fs: { allow: [projectFolder] } }, // web/ also uses shared/
});
