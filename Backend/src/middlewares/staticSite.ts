import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

/**
 * Serves the built CRM (Frontend `vite build` → `Backend/public`) from the
 * same origin as the API, so one Render service hosts everything.
 *
 * Cache policy:
 *  - `/assets/*` are content-hashed by Vite → cache forever.
 *  - `index.html`, the service worker and the manifest must never be cached,
 *    otherwise a deploy leaves users on a stale shell pointing at deleted chunks.
 */

// Works from both `src/` (tsx) and `dist/` (compiled) — each is one level below Backend/.
export const PUBLIC_DIR = path.resolve(__dirname, '..', '..', 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

const NEVER_CACHE = /\.(html|webmanifest)$/i;
const IMMUTABLE_PREFIX = path.join(PUBLIC_DIR, 'assets') + path.sep;

export function hasBuiltSite(): boolean {
  return fs.existsSync(INDEX_HTML);
}

export const staticAssets = express.static(PUBLIC_DIR, {
  index: false, // `/` goes through spaFallback so it gets the no-cache header too
  setHeaders(res, filePath) {
    const base = path.basename(filePath);
    if (NEVER_CACHE.test(base) || base === 'sw.js' || base === 'registerSW.js') {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.startsWith(IMMUTABLE_PREFIX)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  },
});

/**
 * Client-side routes (`/orders/123/receipt`, `/reports/...`) exist only in the
 * SPA. Any GET that isn't an API call or a real file, and that wants HTML,
 * gets `index.html`; everything else falls through to the JSON 404.
 */
export function spaFallback(req: Request, res: Response, next: NextFunction): void {
  const wantsPage = (req.method === 'GET' || req.method === 'HEAD') && req.accepts('html');
  if (!wantsPage || req.path.startsWith('/api')) {
    next();
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(INDEX_HTML, (err) => {
    if (err) next(err);
  });
}
