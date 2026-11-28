import { Router } from 'express';
import type { RouteContext } from './context.js';

/**
 * Builds the public filter and summary routes, computed live from active modules.
 */
export function metaRouter({ modules }: RouteContext): Router {
  const router = Router();
  router.get('/filters', async (_req, res) => {
    res.json(await modules.filters());
  });
  router.get('/summary', async (_req, res) => {
    res.json(await modules.summary());
  });
  return router;
}
