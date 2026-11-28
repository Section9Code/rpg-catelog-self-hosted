import express, { type ErrorRequestHandler, type Express } from 'express';
import multer from 'multer';
import type { Db } from 'mongodb';
import type { AppConfig } from './config.js';
import { FileStore } from './lib/files.js';
import { HttpError } from './lib/http-error.js';
import { ModuleRepository } from './services/module-repository.js';
import { authRouter } from './routes/auth.routes.js';
import { modulesRouter } from './routes/modules.routes.js';
import { metaRouter } from './routes/meta.routes.js';
import { importRouter } from './routes/import.routes.js';
import type { RouteContext } from './routes/context.js';

/** What the app is built from. Tests pass their own database and data folder. */
export interface AppDeps {
  db: Db;
  config: AppConfig;
  files?: FileStore;
  modules?: ModuleRepository;
}

/**
 * Reads the HTTP status that Express middleware attaches to its errors, or 500 when there is none.
 */
function statusOf(err: unknown): number {
  if (typeof err !== 'object' || err === null) return 500;
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  const value = typeof status === 'number' ? status : statusCode;
  return typeof value === 'number' ? value : 500;
}

/**
 * Turns any error thrown by a route into a JSON { error } response with a fitting status.
 */
const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Request body is not valid JSON' });
    return;
  }
  const status = statusOf(err);
  if (status >= 400 && status < 500) {
    // Errors from Express middleware such as serve-static (404) or the body parser (413).
    res.status(status).json({ error: status === 404 ? 'Not found' : 'Bad request' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
};

/**
 * Builds the Express app with every route under /api and the stored files under /files.
 */
export function createApp(deps: AppDeps): Express {
  const ctx: RouteContext = {
    db: deps.db,
    config: deps.config,
    files: deps.files ?? new FileStore(deps.config.dataDir),
    modules: deps.modules ?? new ModuleRepository(deps.db),
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, uniquelocal');
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await ctx.db.command({ ping: 1 });
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  app.use('/api/auth', authRouter(ctx));
  app.use('/api/modules', modulesRouter(ctx));
  app.use('/api/import', importRouter(ctx));
  app.use('/api', metaRouter(ctx));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(
    '/files',
    express.static(ctx.files.root, { maxAge: '30d', fallthrough: false, dotfiles: 'deny', index: false }),
  );

  app.use(errorHandler);
  return app;
}
