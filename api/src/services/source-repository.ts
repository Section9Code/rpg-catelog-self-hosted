import type { Collection, Db } from 'mongodb';
import { HttpError } from '../lib/http-error.js';
import type {
  ApiSource,
  DriveSettings,
  LocalSettings,
  SftpSettings,
  SourceDoc,
  SourceType,
  SyncSummary,
} from '../sources/types.js';
import { newId } from './library-repository.js';

/** What the admin sends to create or change a source. */
export interface SourceInput {
  type: SourceType;
  name: string;
  enabled: boolean;
  settings: DriveSettings | SftpSettings | LocalSettings;
}

/**
 * Reads a required, trimmed text field from an object, or throws a 400.
 */
function text(obj: Record<string, unknown>, key: string, label: string, required = true): string {
  const value = obj[key];
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `${label} is required`);
    return '';
  }
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text`);
  return value.trim();
}

/**
 * Checks a source sent by the admin and returns it in the stored shape. Unknown settings are dropped.
 */
export function validateSourceInput(body: unknown): SourceInput {
  if (typeof body !== 'object' || body === null) throw new HttpError(400, 'Send the source as a JSON object');
  const obj = body as Record<string, unknown>;
  const type = obj['type'];
  if (type !== 'drive' && type !== 'sftp' && type !== 'local') {
    throw new HttpError(400, 'type must be drive, sftp or local');
  }
  const name = text(obj, 'name', 'Name');
  if (name.length > 100) throw new HttpError(400, 'Name must be 100 characters or fewer');
  const enabled = obj['enabled'] === undefined ? true : obj['enabled'] === true;
  const raw = (typeof obj['settings'] === 'object' && obj['settings'] !== null ? obj['settings'] : {}) as Record<string, unknown>;
  let settings: SourceInput['settings'];
  if (type === 'drive') {
    settings = { folder: text(raw, 'folder', 'Drive folder') };
  } else if (type === 'local') {
    settings = { path: text(raw, 'path', 'Folder path') };
  } else {
    const port = raw['port'] === undefined || raw['port'] === '' ? 22 : Number(raw['port']);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(400, 'Port must be a number from 1 to 65535');
    const host = text(raw, 'host', 'Host');
    if (!/^[A-Za-z0-9.-]+$|^\[[0-9a-fA-F:]+\]$/.test(host)) throw new HttpError(400, 'Host must be a host name or IP address');
    settings = {
      host,
      port,
      username: text(raw, 'username', 'Username'),
      path: text(raw, 'path', 'Folder path', false) || '/',
      host_fingerprint: text(raw, 'host_fingerprint', 'Host key fingerprint', false),
    };
  }
  return { type, name, enabled, settings };
}

/**
 * Turns a stored source into the shape the API returns.
 */
export function toApiSource(doc: SourceDoc): ApiSource {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

/**
 * Reads and writes the sources collection: where library files come from.
 */
export class SourceRepository {
  readonly sources: Collection<SourceDoc>;

  /**
   * Creates a repository over the sources collection.
   */
  constructor(
    db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.sources = db.collection<SourceDoc>('sources');
  }

  /**
   * Lists every source, oldest first.
   */
  async list(): Promise<SourceDoc[]> {
    return this.sources.find().sort({ created_at: 1, _id: 1 }).toArray();
  }

  /**
   * Finds one source.
   */
  async get(id: string): Promise<SourceDoc | null> {
    return this.sources.findOne({ _id: id });
  }

  /**
   * Adds a source.
   */
  async create(input: SourceInput): Promise<SourceDoc> {
    const timestamp = this.now();
    const doc: SourceDoc = { _id: newId(), ...input, created_at: timestamp, updated_at: timestamp };
    await this.sources.insertOne(doc);
    return doc;
  }

  /**
   * Replaces a source's name, settings and enabled flag. Returns null when it does not exist.
   */
  async update(id: string, input: SourceInput): Promise<SourceDoc | null> {
    const current = await this.get(id);
    if (!current) return null;
    if (current.type !== input.type) throw new HttpError(400, 'The type of a source cannot change. Add a new source instead');
    return this.sources.findOneAndUpdate(
      { _id: id },
      { $set: { name: input.name, enabled: input.enabled, settings: input.settings, updated_at: this.now() } },
      { returnDocument: 'after' },
    );
  }

  /**
   * Saves the fingerprint the admin accepted after Test connection.
   */
  async setFingerprint(id: string, fingerprint: string): Promise<void> {
    await this.sources.updateOne({ _id: id }, { $set: { 'settings.host_fingerprint': fingerprint, updated_at: this.now() } });
  }

  /**
   * Deletes a source. Returns false when it did not exist.
   */
  async delete(id: string): Promise<boolean> {
    return (await this.sources.deleteOne({ _id: id })).deletedCount === 1;
  }

  /**
   * Records how a sync ended.
   */
  async recordSync(id: string, result: { ok: true; summary: SyncSummary } | { ok: false; error: string; summary?: SyncSummary }): Promise<void> {
    const set: Partial<SourceDoc> = {
      last_sync_at: this.now(),
      last_sync_status: result.ok ? 'ok' : 'failed',
      ...(result.summary ? { last_sync_summary: result.summary } : {}),
    };
    await this.sources.updateOne(
      { _id: id },
      result.ok ? { $set: set, $unset: { last_error: '' } } : { $set: { ...set, last_error: result.error.slice(0, 2000) } },
    );
  }
}
