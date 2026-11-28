import { ObjectId, type Collection, type Db, type Filter } from 'mongodb';
import type {
  ApiImportJob,
  ImportJobDoc,
  JobStatus,
  ItemLocation,
  LibraryItemDoc,
  LibraryKind,
} from '../models/library.model.js';

/** Filters for the library list. */
export interface LibraryQuery {
  kind?: LibraryKind;
  system?: string;
  source_id?: string;
  /** Folder within the source; matches the folder and its subfolders. */
  folder?: string;
  /** Words to look for in the title and, when withText is true, the book's text. */
  search?: string;
  withText?: boolean;
  /** Include items whose every location is missing, and merged ones. Admin only. */
  includeHidden?: boolean;
  /** Only items flagged as a possible duplicate. */
  duplicates?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Escapes text for use inside a regular expression.
 */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

  /**
   * Adds a location to an item, or replaces the one with the same source and key.
   * The item is no longer missing afterwards.
   */
  async putLocation(itemId: string, location: ItemLocation): Promise<void> {
    const loc = { ...location, missing: false };
    const replaced = await this.items.updateOne(
      { _id: itemId, locations: { $elemMatch: { source_id: loc.source_id, key: loc.key } } },
      { $set: { 'locations.$': loc, missing: false, updated_at: this.now() } },
    );
    if (replaced.matchedCount === 0) {
      await this.items.updateOne(
        { _id: itemId },
        { $push: { locations: loc }, $set: { missing: false, updated_at: this.now() } },
      );
    }
  }

  /**
   * Removes one location from an item, for a file that now holds different content.
   * An item left with only missing locations, or none from a source, keeps its other locations.
   */
  async removeLocation(itemId: string, sourceId: string, key: string): Promise<void> {
    await this.items.updateOne(
      { _id: itemId },
      { $pull: { locations: { source_id: sourceId, key } }, $set: { updated_at: this.now() } },
    );
    await this.refreshMissing([itemId]);
  }

  /**
   * Finds the item that holds the file at this key in a source.
   */
  async findItemByLocation(sourceId: string, key: string): Promise<LibraryItemDoc | null> {
    return this.items.findOne({ locations: { $elemMatch: { source_id: sourceId, key } } });
  }

  /**
   * Finds an item whose stored copy has this MD5, which Drive reports without a download.
   */
  async findItemByMd5(md5: string): Promise<LibraryItemDoc | null> {
    return this.items.findOne({ md5 });
  }

  /**
   * Marks every location of a source not seen since runStart as missing, then recomputes
   * which items are missing everywhere. Returns how many locations went missing.
   */
  async markUnseenMissing(sourceId: string, runStart: Date): Promise<number> {
    const affected = await this.items
      .find(
        { locations: { $elemMatch: { source_id: sourceId, seen_at: { $lt: runStart }, missing: { $ne: true } } } },
        { projection: { _id: 1, locations: 1 } },
      )
      .toArray();
    let count = 0;
    for (const item of affected) {
      count += (item.locations ?? []).filter((l) => l.source_id === sourceId && l.seen_at < runStart && !l.missing).length;
    }
    if (affected.length === 0) return 0;
    await this.items.updateMany(
      { _id: { $in: affected.map((i) => i._id) } },
      { $set: { 'locations.$[gone].missing': true, updated_at: this.now() } },
      { arrayFilters: [{ 'gone.source_id': sourceId, 'gone.seen_at': { $lt: runStart } }] },
    );
    await this.refreshMissing(affected.map((i) => i._id));
    return count;
  }

  /**
   * Sets each item's missing flag: true when it has locations and every one is missing.
   * Items without locations (manual uploads before sources existed) are never missing.
   */
  async refreshMissing(ids: string[]): Promise<void> {
    for (const item of await this.items.find({ _id: { $in: ids } }, { projection: { locations: 1, missing: 1 } }).toArray()) {
      const locs = item.locations ?? [];
      const missing = locs.length > 0 && locs.every((l) => l.missing);
      if (missing !== Boolean(item.missing)) {
        await this.items.updateOne({ _id: item._id }, { $set: { missing, updated_at: this.now() } });
      }
    }
  }

  /**
   * Removes a source's locations from every item, when the source is deleted.
   * Items left with no location stay in the library.
   */
  async dropSourceLocations(sourceId: string): Promise<void> {
    const ids = (await this.items.find({ 'locations.source_id': sourceId }, { projection: { _id: 1 } }).toArray()).map((i) => i._id);
    if (ids.length === 0) return;
    await this.items.updateMany({ _id: { $in: ids } }, { $pull: { locations: { source_id: sourceId } } });
    await this.refreshMissing(ids);
  }

  /**
   * Finds another item that is probably the same book in a different file: the same title
   * (ignoring case), the same page count, and the same system when both have one.
   */
  async findLikelyDuplicate(item: LibraryItemDoc): Promise<LibraryItemDoc | null> {
    if (!item.title || !item.page_count) return null;
    const filter: Filter<LibraryItemDoc> = {
      _id: { $ne: item._id },
      title: { $regex: `^${escapeRegex(item.title.trim())}$`, $options: 'i' },
      page_count: item.page_count,
      merged_into: { $exists: false },
    };
    if (item.system) filter.$or = [{ system: item.system }, { system: { $exists: false } }, { system: '' }];
    return this.items.findOne(filter, { sort: { created_at: 1 } });
  }

  /**
   * Lists library items with filters, newest first. Returns the page and the total count.
   */
  async listItems(query: LibraryQuery): Promise<{ items: LibraryItemDoc[]; total: number }> {
    const filter: Filter<LibraryItemDoc> = {};
    if (!query.includeHidden) {
      filter.missing = { $ne: true };
      filter.merged_into = { $exists: false };
    }
    if (query.kind) filter.kind = query.kind;
    if (query.system) filter.system = query.system;
    if (query.duplicates) filter.possible_duplicate_of = { $exists: true };
    if (query.source_id || query.folder !== undefined) {
      const loc: Record<string, unknown> = {};
      if (query.source_id) loc['source_id'] = query.source_id;
      if (query.folder) loc['folder'] = { $regex: `^${escapeRegex(query.folder)}(/|$)` };
      filter.locations = { $elemMatch: loc };
    }
    const search = query.search?.trim();
    if (search) {
      if (query.withText) filter.$text = { $search: search };
      else filter.title = { $regex: escapeRegex(search), $options: 'i' };
    }
    const limit = Math.min(Math.max(query.limit ?? 60, 1), 500);
    const [items, total] = await Promise.all([
      this.items
        .find(filter, { projection: { source_markdown: 0 } })
        .sort({ created_at: -1, _id: 1 })
        .skip(Math.max(query.offset ?? 0, 0))
        .limit(limit)
        .toArray(),
      this.items.countDocuments(filter),
    ]);
    return { items, total };
  }

  /**
   * Lists the systems and folders in the library, for the filter menus.
   */
  async facets(): Promise<{ systems: string[]; folders: { source_id: string; folder: string }[] }> {
    const visible = { missing: { $ne: true }, merged_into: { $exists: false } };
    const systems = (await this.items.distinct('system', visible)).filter((s): s is string => typeof s === 'string' && s !== '').sort();
    const rows = await this.items
      .aggregate<{ _id: { source_id: string; folder: string } }>([
        { $match: visible },
        { $unwind: '$locations' },
        { $match: { 'locations.missing': { $ne: true }, 'locations.folder': { $ne: '' } } },
        { $group: { _id: { source_id: '$locations.source_id', folder: '$locations.folder' } } },
        { $sort: { '_id.source_id': 1, '_id.folder': 1 } },
        { $limit: 2000 },
      ])
      .toArray();
    return { systems, folders: rows.map((r) => r._id) };
  }

  /**
   * Finds the items whose text best matches a search, through the text index, with their markdown.
   * Hidden items are left out.
   */
  async searchText(query: string, limit = 20): Promise<LibraryItemDoc[]> {
    return this.items
      .find(
        { $text: { $search: query }, missing: { $ne: true }, merged_into: { $exists: false } },
        { projection: { score: { $meta: 'textScore' } }, sort: { score: { $meta: 'textScore' } }, limit },
      )
      .toArray();
  }

  /**
   * Counts visible items by kind and by system, for the catalog totals.
   */
  async summary(): Promise<{ total: number; by_kind: Record<string, number>; by_system: Record<string, number> }> {
    const visible = { missing: { $ne: true }, merged_into: { $exists: false } };
    const [kinds, systems] = await Promise.all([
      this.items.aggregate<{ _id: string; n: number }>([{ $match: visible }, { $group: { _id: '$kind', n: { $sum: 1 } } }]).toArray(),
      this.items
        .aggregate<{ _id: string | null; n: number }>([{ $match: visible }, { $group: { _id: '$system', n: { $sum: 1 } } }])
        .toArray(),
    ]);
    const byKind = Object.fromEntries(kinds.map((k) => [k._id, k.n]));
    const bySystem: Record<string, number> = {};
    for (const row of systems) bySystem[row._id || 'Unknown'] = (bySystem[row._id || 'Unknown'] ?? 0) + row.n;
    return { total: kinds.reduce((sum, k) => sum + k.n, 0), by_kind: byKind, by_system: bySystem };
  }
}
