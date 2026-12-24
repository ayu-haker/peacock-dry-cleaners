import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_KEY = 'app:lastChunkReload';

/**
 * `React.lazy` that survives a deploy.
 *
 * Every page is a dynamically-imported chunk. When a new build is deployed, the
 * chunk filenames change (content hashes), and the `index.html` an already-open
 * tab is running still points at the OLD names. The moment the user navigates to
 * a not-yet-loaded page, that `import()` 404s and — with a bare Suspense — the
 * screen goes blank until a manual refresh. (This is why clicking a tab or a
 * notification "only works after refresh".)
 *
 * Here we catch that failed import and reload the page ONCE, which pulls the
 * fresh index.html + the new chunk names so the navigation then succeeds. A
 * 10-second guard in sessionStorage prevents an infinite reload loop: if the
 * import still fails right after a reload, it's a genuine error, so we rethrow
 * and let the error boundary show a real message.
 */
export function lazyWithReload<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() =>
    factory().catch((err: unknown) => {
      let last = 0;
      try {
        last = Number(sessionStorage.getItem(RELOAD_KEY) ?? '0');
      } catch {
        /* storage blocked (private mode) — treat as never-reloaded */
      }
      const now = Date.now();
      if (Number.isNaN(last) || now - last > 10_000) {
        try {
          sessionStorage.setItem(RELOAD_KEY, String(now));
        } catch {
          /* ignore */
        }
        window.location.reload();
        // Keep Suspense's fallback on screen until the reload takes over.
        return new Promise<{ default: T }>(() => {});
      }
      // Reloaded moments ago and it's STILL failing → a real error.
      throw err;
    }),
  );
}
