import { ObjectId, type Collection, type Db, type Filter } from 'mongodb';
import type {
  ApiImportJob,
  ImportJobDoc,
  JobStatus,
  LibraryItemDoc,
} from '../models/library.model.js';

/** A library item as the API returns it, without its (large) markdown. */
export type ApiLibraryItem = Omit<LibraryItemDoc, '_id' | 'source_markdown'> & { id: string };

/** Everything needed to add a file to the library. */
export type NewLibraryItem = Omit<LibraryItemDoc, '_id' | 'created_at' | 'updated_at'>;

/**
 * Returns a new id for an item or job: 24 lower case hex characters, safe in paths and URLs.
 */
export function newId(): string {
  return new ObjectId().toHexString();
}

/**
 * Turns a stored job into the shape the API returns.
 */
export function toApiJob(doc: ImportJobDoc): ApiImportJob {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

/**
 * Turns a stored item into the shape the API returns, leaving out the markdown.
 */
export function toApiItem(doc: LibraryItemDoc): ApiLibraryItem {
  const { _id, source_markdown: _markdown, ...rest } = doc;
  return { id: _id, ...rest };
}

/**
 * Reads and writes library items and import jobs. The pipeline and routes go through this class only.
 */
export class LibraryRepository {
  readonly items: Collection<LibraryItemDoc>;
  readonly jobs: Collection<ImportJobDoc>;

  /**
   * Creates a repository over the library_items and import_jobs collections.
   */
  constructor(
    db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.items = db.collection<LibraryItemDoc>('library_items');
    this.jobs = db.collection<ImportJobDoc>('import_jobs');
  }

  /**
   * Finds the item holding a file with this SHA-256, if the file was seen before.
   */
  async findItemByHash(sha256: string): Promise<LibraryItemDoc | null> {
    return this.items.findOne({ sha256 });
  }

  /**
   * Adds a file to the library and returns the stored item.
   */
  async createItem(item: NewLibraryItem): Promise<LibraryItemDoc> {
    const timestamp = this.now();
    const doc: LibraryItemDoc = { ...item, _id: newId(), created_at: timestamp, updated_at: timestamp };
    await this.items.insertOne(doc);
    return doc;
  }

  /**
   * Finds one item, markdown included.
   */
  async getItem(id: string): Promise<LibraryItemDoc | null> {
    return this.items.findOne({ _id: id });
  }

  /**
   * Updates fields of an item.
   */
  async updateItem(id: string, fields: Partial<Omit<LibraryItemDoc, '_id' | 'created_at'>>): Promise<void> {
    await this.items.updateOne({ _id: id }, { $set: { ...fields, updated_at: this.now() } });
  }

  /**
   * Creates an import job for an item, with status uploaded.
   */
  async createJob(fileName: string, libraryItemId: string): Promise<ImportJobDoc> {
    const timestamp = this.now();
    const doc: ImportJobDoc = {
      _id: newId(),
      status: 'uploaded',
      file_name: fileName,
      library_item_id: libraryItemId,
      attempts: 0,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await this.jobs.insertOne(doc);
    return doc;
  }

  /**
   * Finds one job.
   */
  async getJob(id: string): Promise<ImportJobDoc | null> {
    return this.jobs.findOne({ _id: id });
  }

  /**
   * Lists jobs, newest first, optionally only those with one status.
   */
  async listJobs(status?: JobStatus, limit = 200): Promise<ImportJobDoc[]> {
    const filter: Filter<ImportJobDoc> = status ? { status } : {};
    return this.jobs.find(filter).sort({ created_at: -1, _id: 1 }).limit(limit).toArray();
  }

  /**
   * Counts jobs by status, for the dashboard and the job page header.
   */
  async countJobsByStatus(): Promise<Partial<Record<JobStatus, number>>> {
    const rows = await this.jobs.aggregate<{ _id: JobStatus; n: number }>([
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]).toArray();
    return Object.fromEntries(rows.map((row) => [row._id, row.n]));
  }

  /**
   * Updates fields of a job. A status other than failed clears the last error.
   */
  async updateJob(id: string, fields: Partial<Omit<ImportJobDoc, '_id' | 'created_at'>>): Promise<ImportJobDoc | null> {
    const unset: Record<string, ''> = {};
    if (fields.status && fields.status !== 'failed') {
      unset['error'] = '';
      unset['failed_at'] = '';
    }
    return this.jobs.findOneAndUpdate(
      { _id: id },
      { $set: { ...fields, updated_at: this.now() }, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { returnDocument: 'after' },
    );
  }

  /**
   * Marks a job failed with a reason, remembering the status it failed in.
   */
  async failJob(id: string, failedAt: JobStatus, error: string): Promise<void> {
    await this.jobs.updateOne(
      { _id: id },
      { $set: { status: 'failed', failed_at: failedAt, error: error.slice(0, 2000), updated_at: this.now() } },
    );
  }

  /**
   * Takes the oldest job with status `from` and moves it to `to` in one step,
   * so two workers can never take the same job. Returns null when there is none.
   */
  async claimJob(from: JobStatus, to: JobStatus): Promise<ImportJobDoc | null> {
    return this.jobs.findOneAndUpdate(
      { status: from },
      { $set: { status: to, updated_at: this.now() }, $inc: { attempts: 1 } },
      { sort: { created_at: 1, _id: 1 }, returnDocument: 'after' },
    );
  }

  /**
   * Puts jobs left in converting by a crash or restart back to uploaded. Returns how many.
   */
  async resetInterrupted(): Promise<number> {
    const result = await this.jobs.updateMany(
      { status: 'converting' },
      { $set: { status: 'uploaded', updated_at: this.now() } },
    );
    return result.modifiedCount;
  }

  /**
   * Lists the batch ids that still have jobs waiting on them.
   */
  async openBatchIds(): Promise<string[]> {
    const ids = await this.jobs.distinct('batch_id', { status: 'extracting', mode: 'batch' });
    return ids.filter((id): id is string => typeof id === 'string' && id !== '');
  }
}
