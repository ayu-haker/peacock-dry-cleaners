import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { authGuard } from './middlewares/authGuard';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { publicLimiter } from './middlewares/rateLimiter';
import { hasBuiltSite, spaFallback, staticAssets } from './middlewares/staticSite';
import routes from './routes';

export function createApp(): Express {
  const app = express();

  // Render (and any managed host) terminates TLS at a proxy. Trusting exactly
  // one hop makes req.ip the real client (rate limits per store, not per
  // proxy) and req.secure true (so secure cookies are set correctly).
  if (env.isProduction) app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      // Explicit origin allowlist with credentials — never origin: true (GUARDRAIL #11).
      origin: env.corsOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ success: true, status: 'ok' });
  });

  // Deny-by-default: every route below requires a valid session unless it's
  // in authGuard's PUBLIC_PATHS allowlist (AGENTS.md §11). The limiter sits
  // here, not globally, so static assets don't eat the per-IP budget.
  app.use('/api', publicLimiter, authGuard, routes);

  // Built CRM (Frontend → Backend/public). Absent in API-only dev runs.
  const serveSite = hasBuiltSite();
  if (serveSite) {
    app.use(staticAssets);
    app.use(spaFallback);
  }
  // eslint-disable-next-line no-console
  console.log(`[app] static site: ${serveSite ? 'serving Backend/public' : 'not built (API only)'}`);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
