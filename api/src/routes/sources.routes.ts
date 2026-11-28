import { access } from 'node:fs/promises';
import { Router, type Request } from 'express';
import { requireAdmin } from '../lib/auth.js';
import { HttpError } from '../lib/http-error.js';
import { toApiSource, validateSourceInput } from '../services/source-repository.js';
import { serviceAccountEmail } from '../sources/drive.js';
import { normalizeFingerprint } from '../sources/sftp.js';
import type { SftpSettings } from '../sources/types.js';
import type { RouteContext } from './context.js';

/**
 * Reads the :id route parameter as a source id (24 hex characters). Anything else is a 404.
 */
function readSourceId(req: Request): string {
  const id = req.params['id'];
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new HttpError(404, 'Source not found');
  return id;
}

/**
 * Says whether a file exists and can be read.
 */
async function readable(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds the admin routes of the Settings page: the list of sources, Test connection and Sync now.
 * Secrets never pass through here; the Drive key and SFTP key are files mounted into the container.
 */
export function sourcesRouter({ config, sources, library, sync }: RouteContext): Router {
  const router = Router();
  router.use(requireAdmin(config.tokenSecret));
  const p = config.pipeline;

  router.get('/info', async (_req, res) => {
    res.json({
      service_account_email: await serviceAccountEmail(p.googleCredentialsFile),
      sftp_key_present: await readable(p.sftpKeyFile),
      local_root: p.localSourceRoot,
      poll_minutes: p.sourcePollMinutes,
    });
  });

  router.get('/', async (_req, res) => {
    const list = await sources.list();
    res.json(list.map((s) => ({ ...toApiSource(s), syncing: sync.isRunning(s._id) })));
  });

  router.post('/', async (req, res) => {
    res.status(201).json(toApiSource(await sources.create(validateSourceInput(req.body))));
  });

  router.put('/:id', async (req, res) => {
    const updated = await sources.update(readSourceId(req), validateSourceInput(req.body));
    if (!updated) throw new HttpError(404, 'Source not found');
    res.json(toApiSource(updated));
  });

  router.delete('/:id', async (req, res) => {
    const id = readSourceId(req);
    if (sync.isRunning(id)) throw new HttpError(409, 'Wait for the sync to finish before deleting this source');
    if (!(await sources.delete(id))) throw new HttpError(404, 'Source not found');
    await library.dropSourceLocations(id);
    res.status(204).end();
  });

  router.post('/:id/test', async (req, res) => {
    const source = await sources.get(readSourceId(req));
    if (!source) throw new HttpError(404, 'Source not found');
    res.json(await sync.test(source));
  });

  router.post('/:id/fingerprint', async (req, res) => {
    const id = readSourceId(req);
    const source = await sources.get(id);
    if (!source) throw new HttpError(404, 'Source not found');
    if (source.type !== 'sftp') throw new HttpError(400, 'Only SFTP sources have a host key');
    const raw = (req.body as { fingerprint?: unknown } | undefined)?.fingerprint;
    const fingerprint = typeof raw === 'string' ? normalizeFingerprint(raw) : '';
    if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint)) throw new HttpError(400, 'That is not a SHA256 host key fingerprint');
    await sources.setFingerprint(id, fingerprint);
    res.json({ ...toApiSource(source), settings: { ...(source.settings as SftpSettings), host_fingerprint: fingerprint } });
  });

  router.post('/:id/sync', async (req, res) => {
    const id = readSourceId(req);
    const source = await sources.get(id);
    if (!source) throw new HttpError(404, 'Source not found');
    if (sync.isRunning(id)) throw new HttpError(409, 'This source is already syncing');
    const run = sync.sync(id);
    run.catch(() => undefined);
    res.status(202).json({ started: true });
  });

  return router;
}
