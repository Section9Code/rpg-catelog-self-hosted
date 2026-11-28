import { Router } from 'express';
import { createToken, safeEqual } from '../lib/auth.js';
import type { RouteContext } from './context.js';

/**
 * Builds the login route. The single admin password comes from ADMIN_PASSWORD.
 */
export function authRouter({ config }: RouteContext): Router {
  const router = Router();
  router.post('/login', (req, res) => {
    const password: unknown = req.body?.password;
    if (typeof password !== 'string' || !safeEqual(password, config.adminPassword)) {
      res.status(401).json({ error: 'Wrong password' });
      return;
    }
    res.json({ token: createToken(config.tokenSecret, config.tokenTtlHours) });
  });
  return router;
}
