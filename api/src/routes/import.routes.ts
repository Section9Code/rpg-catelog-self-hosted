import { Router } from 'express';
import { requireAdmin } from '../lib/auth.js';
import { HttpError } from '../lib/http-error.js';
import { importModule, parseJson } from '../services/module-import.js';
import type { RouteContext } from './context.js';
import { upload } from './upload.js';

/**
 * Builds the admin import route for the extraction CLI's output: a module JSON file plus an optional cover.
 */
export function importRouter({ config, files, modules }: RouteContext): Router {
  const router = Router();
  router.post(
    '/',
    requireAdmin(config.tokenSecret),
    upload.fields([
      { name: 'module', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    async (req, res) => {
      const uploaded = req.files as Record<string, Express.Multer.File[] | undefined> | undefined;
      const json = uploaded?.['module']?.[0];
      if (!json) throw new HttpError(400, 'Attach the module JSON as the "module" field');
      const cover = uploaded?.['cover']?.[0]?.buffer;
      const created = await importModule(modules, files, parseJson(json.buffer.toString('utf8')), cover);
      res.status(201).json(created);
    },
  );
  return router;
}
