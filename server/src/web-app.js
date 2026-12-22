// Serves the React app from the same address as the API, so there is one link
// to open and no cross-site rules to deal with.
import { fileURLToPath } from 'node:url';
import express from 'express';

const distFolder = fileURLToPath(new URL('../../web/dist', import.meta.url));

export async function createWebApp({ isProduction }) {
  if (!isProduction) {
    // In development, Vite builds files on request and updates the page as you type.
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      // Read vite.config.js directly. By default Vite writes a temporary copy
      // first, which "node --watch" mistakes for a change and restarts forever.
      configLoader: 'native',
    });
    return vite.middlewares;
  }
  return express.static(distFolder, {
    setHeaders(res, path) {
      // Built files have a fingerprint in their name, so they never change and
      // can be kept for a year. index.html points to them, so it is always checked.
      const isFingerprinted = path.includes('assets');
      res.set('Cache-Control', isFingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
}
