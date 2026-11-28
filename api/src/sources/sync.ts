import { access, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { PipelineConfig } from '../config.js';
import { hashFile, type FileStore } from '../lib/files.js';
import { HttpError } from '../lib/http-error.js';
import type { ItemLocation, LibraryItemDoc } from '../models/library.model.js';
import { newId, type LibraryRepository } from '../services/library-repository.js';
import type { SourceRepository } from '../services/source-repository.js';
import type { Pipeline } from '../pipeline/pipeline.js';
import { createDriveClient, DriveReader } from './drive.js';
import { LocalReader } from './local.js';
import { normalizeFingerprint, SftpReader } from './sftp.js';
import type { DriveSettings, LocalSettings, RemoteFile, SftpSettings, SourceDoc, SourceReader, SyncSummary } from './types.js';

/** Builds the reader for a source. Tests pass their own. */
export type ReaderFactory = (source: SourceDoc, options: { requireFingerprint: boolean }) => Promise<SourceReader>;

/** What Test connection found. */
export interface TestResult {
  ok: boolean;
  error?: string;
  /** How many files the source holds. */
  file_count?: number;
  /** A few file paths, to show the folder is the right one. */
  sample?: string[];
  /** SFTP only: the fingerprint the server showed, and whether it matches the saved one. */
  fingerprint?: string;
  fingerprint_matches?: boolean;
}

/** Most files shown as a sample by Test connection. */
const SAMPLE_SIZE = 8;

/**
 * Returns a summary with every count at zero.
 */
export function emptySummary(): SyncSummary {
  return { seen: 0, unchanged: 0, added: 0, linked: 0, updated: 0, missing: 0, skipped: 0, errors: 0 };
}

/**
 * Builds the readers from the config: the Drive service account, the SFTP key and the local root.
 */
export function defaultReaderFactory(config: PipelineConfig): ReaderFactory {
  return async (source, { requireFingerprint }) => {
    if (source.type === 'drive') {
      try {
        await access(config.googleCredentialsFile);
      } catch {
        throw new Error(`No Google service account key at ${config.googleCredentialsFile}. Put it in secrets/google-sa.json`);
      }
      return new DriveReader(createDriveClient(config.googleCredentialsFile), (source.settings as DriveSettings).folder);
    }
    if (source.type === 'sftp') {
      return new SftpReader(source.settings as SftpSettings, config.sftpKeyFile, undefined, requireFingerprint);
    }
    return new LocalReader(config.localSourceRoot, (source.settings as LocalSettings).path);
  };
}

/** What the sync service is built from. */
export interface SyncDeps {
  sources: SourceRepository;
  library: LibraryRepository;
  files: FileStore;
  pipeline: Pipeline;
  config: PipelineConfig;
  readers?: ReaderFactory;
  log?: (message: string) => void;
  now?: () => Date;
  /** Start converting new files as soon as a sync ends (default true). Tests turn it off and run the pipeline themselves. */
  processAfterSync?: boolean;
}

/**
 * Keeps the library in step with its sources. Each sync lists the source, links files already in the
 * library (by location, by Drive's MD5, then by SHA-256 after a download), adds new ones, queues
 * changed ones again, and marks files that are gone as missing. Sources are only ever read.
 */
export class SourceSync {
  private readonly readers: ReaderFactory;
  private readonly log: (message: string) => void;
  private readonly now: () => Date;
  private readonly running = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  /**
   * Creates the sync service.
   */
  constructor(private readonly deps: SyncDeps) {
    this.readers = deps.readers ?? defaultReaderFactory(deps.config);
    this.log = deps.log ?? ((message) => console.log(`[sources] ${message}`));
    this.now = deps.now ?? (() => new Date());
  }

  /** True while the source is syncing. */
  isRunning(sourceId: string): boolean {
    return this.running.has(sourceId);
  }

  /**
   * Syncs one source and records the result on it. A second call while one is running is refused.
   */
  async sync(sourceId: string): Promise<SyncSummary> {
    const source = await this.deps.sources.get(sourceId);
    if (!source) throw new HttpError(404, 'Source not found');
    if (this.running.has(sourceId)) throw new HttpError(409, 'This source is already syncing');
    this.running.add(sourceId);
    const summary = emptySummary();
    let reader: SourceReader | null = null;
    try {
      reader = await this.readers(source, { requireFingerprint: true });
      const runStart = this.now();
      const listed = await reader.list();
      for (const file of listed) {
        summary.seen++;
        try {
          summary[await this.syncFile(source, reader, file)]++;
        } catch (err) {
          summary.errors++;
          this.log(`${source.name}: ${file.folder ? `${file.folder}/` : ''}${file.name} failed: ${(err as Error).message}`);
          await this.touch(source._id, file);
        }
      }
      summary.missing = await this.deps.library.markUnseenMissing(source._id, runStart);
      await this.deps.sources.recordSync(source._id, { ok: true, summary });
      this.log(`${source.name}: ${JSON.stringify(summary)}`);
      if (summary.added + summary.updated > 0 && this.deps.processAfterSync !== false) {
        void this.deps.pipeline.processUploads().catch((err: unknown) => this.log(`pipeline error: ${(err as Error).message}`));
      }
      return summary;
    } catch (err) {
      const message = (err as Error).message;
      await this.deps.sources.recordSync(source._id, { ok: false, error: message, summary });
      this.log(`${source.name}: sync failed: ${message}`);
      throw new HttpError(502, `Sync failed: ${message}`);
    } finally {
      this.running.delete(sourceId);
      await reader?.close().catch(() => undefined);
    }
  }

  /**
   * Syncs every enabled source in turn, logging failures.
   */
  async syncAll(): Promise<void> {
    for (const source of await this.deps.sources.list()) {
      if (!source.enabled || this.running.has(source._id)) continue;
      await this.sync(source._id).catch(() => undefined);
    }
  }

  /**
   * Connects to a source and lists it without changing anything. For SFTP an unknown host key is
   * accepted here, so its fingerprint can be shown and saved.
   */
  async test(source: SourceDoc): Promise<TestResult> {
    let reader: SourceReader | null = null;
    try {
      reader = await this.readers(source, { requireFingerprint: false });
      const listed = await reader.list();
      const result: TestResult = {
        ok: true,
        file_count: listed.length,
        sample: listed.slice(0, SAMPLE_SIZE).map((f) => (f.folder ? `${f.folder}/${f.name}` : f.name)),
      };
      if (reader instanceof SftpReader) this.addFingerprint(result, reader, source);
      return result;
    } catch (err) {
      const result: TestResult = { ok: false, error: (err as Error).message };
      if (reader instanceof SftpReader) this.addFingerprint(result, reader, source);
      return result;
    } finally {
      await reader?.close().catch(() => undefined);
    }
  }

  /**
   * Syncs every enabled source now and then every SOURCE_POLL_MINUTES.
   */
  start(): void {
    const minutes = Math.max(1, this.deps.config.sourcePollMinutes);
    const run = (): void => {
      void this.syncAll().catch((err: unknown) => this.log(`scheduler error: ${(err as Error).message}`));
    };
    this.timer = setInterval(run, minutes * 60_000);
    this.timer.unref();
    run();
  }

  /**
   * Stops the schedule.
   */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Handles one listed file and says what happened to it.
   */
  private async syncFile(
    source: SourceDoc,
    reader: SourceReader,
    file: RemoteFile,
  ): Promise<'unchanged' | 'added' | 'linked' | 'updated' | 'skipped'> {
    const { library, files, pipeline, config } = this.deps;
    const location = this.locationOf(source._id, file);
    const existing = await library.findItemByLocation(source._id, file.key);
    const known = existing?.locations?.find((l) => l.source_id === source._id && l.key === file.key);
    if (existing && known && known.size === file.size && known.modified_time === file.modified_time) {
      await library.putLocation(existing._id, location);
      return 'unchanged';
    }
    if (file.md5) {
      const twin = await this.resolve(await library.findItemByMd5(file.md5));
      if (twin) return this.moveLocation(existing, twin, location);
    }
    if (file.size > config.maxUploadMb * 1024 * 1024) {
      this.log(`${source.name}: skipped ${file.name}, larger than ${config.maxUploadMb} MB`);
      if (existing) await library.putLocation(existing._id, location);
      return 'skipped';
    }

    await mkdir(files.uploadDir, { recursive: true });
    const temp = path.join(files.uploadDir, `sync-${newId()}`);
    try {
      await reader.download(file, temp);
      const { sha256 } = await hashFile(temp);
      const byHash = await this.resolve(await library.findItemByHash(sha256));
      if (byHash) return await this.moveLocation(existing, byHash, location);
      const sharedWithOthers = existing?.locations?.some(
        (l) => !(l.source_id === source._id && l.key === file.key) && !l.missing,
      );
      if (existing && !sharedWithOthers) {
        await pipeline.replaceItemFile(existing, temp, location);
        return 'updated';
      }
      // A changed copy of a file also kept elsewhere becomes its own item, so the other copy is untouched.
      if (existing) await library.removeLocation(existing._id, source._id, file.key);
      const result = await pipeline.ingestFile(temp, file.name, location);
      return result.outcome === 'linked' ? 'linked' : 'added';
    } finally {
      await rm(temp, { force: true });
    }
  }

  /**
   * Points a location at the item that holds the same content, taking it off the item it was on.
   */
  private async moveLocation(
    existing: LibraryItemDoc | null,
    target: LibraryItemDoc,
    location: ItemLocation,
  ): Promise<'unchanged' | 'linked'> {
    const { library } = this.deps;
    if (existing && existing._id !== target._id) {
      await library.removeLocation(existing._id, location.source_id, location.key);
    }
    await library.putLocation(target._id, location);
    return existing?._id === target._id ? 'unchanged' : 'linked';
  }

  /**
   * Follows a merged item to the item it was merged into.
   */
  private async resolve(item: LibraryItemDoc | null): Promise<LibraryItemDoc | null> {
    let current = item;
    for (let hops = 0; current?.merged_into && hops < 5; hops++) {
      current = (await this.deps.library.getItem(current.merged_into)) ?? current;
      if (!current.merged_into) break;
    }
    return current;
  }

  /**
   * Keeps a file that failed to sync from being marked missing, since it is still in the source.
   */
  private async touch(sourceId: string, file: RemoteFile): Promise<void> {
    const existing = await this.deps.library.findItemByLocation(sourceId, file.key).catch(() => null);
    const known = existing?.locations?.find((l) => l.source_id === sourceId && l.key === file.key);
    if (existing && known) {
      await this.deps.library.putLocation(existing._id, { ...known, seen_at: this.now() }).catch(() => undefined);
    }
  }

  /**
   * Builds the stored location of a listed file.
   */
  private locationOf(sourceId: string, file: RemoteFile): ItemLocation {
    return {
      source_id: sourceId,
      key: file.key,
      folder: file.folder,
      name: file.name,
      size: file.size,
      modified_time: file.modified_time,
      ...(file.md5 ? { md5: file.md5 } : {}),
      seen_at: this.now(),
    };
  }

  /**
   * Adds the SFTP fingerprint the server showed to a test result.
   */
  private addFingerprint(result: TestResult, reader: SftpReader, source: SourceDoc): void {
    if (!reader.seenFingerprint) return;
    result.fingerprint = reader.seenFingerprint;
    const saved = (source.settings as SftpSettings).host_fingerprint;
    result.fingerprint_matches = Boolean(saved) && result.fingerprint === normalizeFingerprint(saved);
  }
}

