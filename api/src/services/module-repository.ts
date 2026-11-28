import { isDeepStrictEqual } from 'node:util';
import type { Collection, Db, Filter, Sort } from 'mongodb';
import type { FieldSource, FillStatus, SiteFilters, SiteSummary, StoredModule } from '../models/module.model.js';
import { ALLOWED_KEYS, type ModuleInput } from '../lib/module-validator.js';
import { generateModuleId } from '../lib/module-id.js';
import { HttpError } from '../lib/http-error.js';
import type { CoverPaths } from '../lib/files.js';

/** A module as it sits in MongoDB: the id lives in _id. */
export type StoredModuleDoc = Omit<StoredModule, 'id'> & { _id: string };

/** A module as the API returns it. */
export type ApiModule = StoredModule;

/** Sort orders a search can ask for. */
export type ModuleSort = 'newest' | 'oldest' | 'name';

/** Paging and ordering for a search. */
export interface SearchOptions {
  sort?: ModuleSort;
  page?: number;
  pageSize?: number;
}

/** One page of search results. */
export interface SearchResult {
  items: ApiModule[];
  total: number;
  page: number;
  pageSize: number;
}

/** Largest page a client may ask for. */
export const MAX_PAGE_SIZE = 100;
/** Page size when the client does not ask for one. */
export const DEFAULT_PAGE_SIZE = 24;

const SORTS: Record<ModuleSort, Sort> = {
  newest: { created_at: -1, _id: 1 },
  oldest: { created_at: 1, _id: 1 },
  name: { module_name: 1, _id: 1 },
};

/**
 * Turns a stored document into the shape the API returns, with _id renamed to id.
 */
export function toApiModule(doc: StoredModuleDoc): ApiModule {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

/**
 * Reads and writes modules in MongoDB. Routes and scripts go through this class only.
 */
export class ModuleRepository {
  private readonly modules: Collection<StoredModuleDoc>;

  /**
   * Creates a repository over the modules collection of the given database.
   */
  constructor(
    db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.modules = db.collection<StoredModuleDoc>('modules');
  }

  /**
   * Runs a filtered search and returns one page of modules plus the total count.
   */
  async search(filter: Filter<StoredModuleDoc>, options: SearchOptions = {}): Promise<SearchResult> {
    const pageSize = Math.min(Math.max(options.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const page = Math.max(options.page ?? 1, 1);
    const [docs, total] = await Promise.all([
      this.modules
        .find(filter)
        .sort(SORTS[options.sort ?? 'newest'])
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
      this.modules.countDocuments(filter),
    ]);
    return { items: docs.map(toApiModule), total, page, pageSize };
  }

  /**
   * Returns the newest active modules, for the home page.
   */
  async recent(limit = 6): Promise<ApiModule[]> {
    const docs = await this.modules.find({ active: true }).sort(SORTS.newest).limit(limit).toArray();
    return docs.map(toApiModule);
  }

  /**
   * Finds one module by id. Inactive modules are only returned when includeInactive is true.
   */
  async get(id: string, includeInactive = false): Promise<ApiModule | null> {
    const filter: Filter<StoredModuleDoc> = includeInactive ? { _id: id } : { _id: id, active: true };
    const doc = await this.modules.findOne(filter);
    return doc ? toApiModule(doc) : null;
  }

  /**
   * Creates a module with an id built from its name.
   * Throws a 409 HttpError when that id is taken, unless allowSuffix is set,
   * in which case _2, _3 and so on are tried until one is free.
   */
  async create(
    input: ModuleInput,
    extra: Partial<Omit<StoredModuleDoc, '_id'>> = {},
    allowSuffix = false,
  ): Promise<ApiModule> {
    const baseId = generateModuleId(input.module_name);
    if (!baseId) throw new HttpError(400, '"module_name" must contain letters or numbers');
    const timestamp = this.now();
    for (let attempt = 1; ; attempt++) {
      const id = attempt === 1 ? baseId : `${baseId}_${attempt}`;
      const doc: StoredModuleDoc = {
        ...input,
        edited_fields: [],
        field_sources: {},
        ...extra,
        _id: id,
        created_at: timestamp,
        updated_at: timestamp,
      };
      try {
        await this.modules.insertOne(doc);
        return toApiModule(doc);
      } catch (err) {
        if (!isDuplicateKey(err)) throw err;
        if (!allowSuffix) throw new HttpError(409, `A module with id "${id}" already exists`);
      }
    }
  }

  /**
   * Replaces the editable fields of a module, keeping created_at and the cover.
   * Fields whose value changed are added to edited_fields and marked manual,
   * so later extraction runs leave them alone. Returns null when there is no such module.
   */
  async replace(id: string, input: ModuleInput): Promise<ApiModule | null> {
    const existing = await this.modules.findOne({ _id: id });
    if (!existing) return null;
    const edited = new Set(existing.edited_fields ?? []);
    const sources = { ...(existing.field_sources ?? {}) };
    for (const key of ALLOWED_KEYS) {
      if (key === 'active') continue;
      const before = (existing as unknown as Record<string, unknown>)[key];
      const after = (input as unknown as Record<string, unknown>)[key];
      if (!isDeepStrictEqual(before, after)) {
        edited.add(key);
        sources[key] = 'manual';
      }
    }
    const updated = await this.modules.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...input,
          edited_fields: [...edited].sort(),
          field_sources: sources,
          updated_at: this.now(),
        },
      },
      { returnDocument: 'after' },
    );
    return updated ? toApiModule(updated) : null;
  }

  /**
   * Merges a full extraction into a live module. Fields in edited_fields keep the hand edited value,
   * every other listed field takes the extracted value and is marked with the given source.
   * fill_status becomes complete. The id and active flag never change. Returns null when there is no such module.
   */
  async applyExtraction(
    id: string,
    data: Record<string, unknown>,
    fields: readonly string[],
    source: FieldSource = 'llm',
  ): Promise<ApiModule | null> {
    const existing = await this.modules.findOne({ _id: id });
    if (!existing) return null;
    const locked = new Set(existing.edited_fields ?? []);
    const sources = { ...(existing.field_sources ?? {}) };
    const set: Record<string, unknown> = {};
    for (const key of fields) {
      if (locked.has(key) || key === 'active' || !(key in data)) continue;
      set[key] = data[key];
      sources[key] = source;
    }
    const updated = await this.modules.findOneAndUpdate(
      { _id: id },
      { $set: { ...set, field_sources: sources, fill_status: 'complete', updated_at: this.now() } },
      { returnDocument: 'after' },
    );
    return updated ? toApiModule(updated) : null;
  }

  /**
   * Removes a field from edited_fields, so the next extraction may fill it again. The value stays.
   * Returns null when there is no such module.
   */
  async unlockField(id: string, field: string): Promise<ApiModule | null> {
    const updated = await this.modules.findOneAndUpdate(
      { _id: id },
      { $pull: { edited_fields: field }, $set: { updated_at: this.now() } },
      { returnDocument: 'after' },
    );
    return updated ? toApiModule(updated) : null;
  }

  /**
   * Points a module at another library item, when its item is merged into that one.
   */
  async setLibraryItem(id: string, libraryItemId: string): Promise<void> {
    await this.modules.updateOne({ _id: id }, { $set: { library_item_id: libraryItemId, updated_at: this.now() } });
  }

  /**
   * Sets fill_status, for example back to quick when a re-extraction is queued.
   */
  async setFillStatus(id: string, fillStatus: FillStatus): Promise<void> {
    await this.modules.updateOne({ _id: id }, { $set: { fill_status: fillStatus, updated_at: this.now() } });
  }

  /**
   * Returns the systems and themes in use across all modules, for the first pass questions.
   */
  async vocabulary(): Promise<{ systems: string[]; themes: string[] }> {
    const [systems, themes] = await Promise.all([
      this.modules.distinct('system'),
      this.modules
        .aggregate<{ _id: string }>([
          { $unwind: '$themes' },
          { $group: { _id: '$themes', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
          { $limit: 200 },
        ])
        .toArray(),
    ]);
    return {
      systems: cleanStrings(systems as string[]),
      themes: themes.map((t) => t._id).filter((t) => typeof t === 'string' && t.trim() !== ''),
    };
  }

  /**
   * Publishes or unpublishes a module. Returns null when there is no such module.
   */
  async setActive(id: string, active: boolean): Promise<ApiModule | null> {
    const updated = await this.modules.findOneAndUpdate(
      { _id: id },
      { $set: { active, updated_at: this.now() } },
      { returnDocument: 'after' },
    );
    return updated ? toApiModule(updated) : null;
  }

  /**
   * Stores the cover paths on a module. Returns null when there is no such module.
   */
  async setCover(id: string, cover: CoverPaths): Promise<ApiModule | null> {
    const updated = await this.modules.findOneAndUpdate(
      { _id: id },
      { $set: { ...cover, updated_at: this.now() } },
      { returnDocument: 'after' },
    );
    return updated ? toApiModule(updated) : null;
  }

  /**
   * Deletes a module. Returns true when one was deleted.
   */
  async remove(id: string): Promise<boolean> {
    const result = await this.modules.deleteOne({ _id: id });
    return result.deletedCount === 1;
  }

  /**
   * Counts every module, active or not.
   */
  async count(): Promise<number> {
    return this.modules.countDocuments();
  }

  /**
   * Computes the filter values in use across active modules, for the filter bar.
   */
  async filters(): Promise<SiteFilters> {
    const active = { active: true };
    const [systems, themes, adventureTypes, authors, publishers, sessions, levelMin, levelMax, pages] =
      await Promise.all([
        this.modules
          .aggregate<{ _id: string; systems: string[] }>([
            { $match: active },
            { $group: { _id: '$system_family', systems: { $addToSet: '$system' } } },
          ])
          .toArray(),
        this.modules.distinct('themes', active),
        this.modules.distinct('adventure_type', active),
        this.modules.distinct('author', active),
        this.modules.distinct('publisher', active),
        this.modules.distinct('estimated_sessions', active),
        this.modules.distinct('level.min', active),
        this.modules.distinct('level.max', active),
        this.modules.distinct('page_count', active),
      ]);
    const system: Record<string, string[]> = {};
    for (const group of systems.sort((a, b) => String(a._id).localeCompare(String(b._id)))) {
      system[group._id] = cleanStrings(group.systems);
    }
    return {
      system,
      themes: cleanStrings(themes as string[]),
      adventure_type: cleanStrings(adventureTypes as string[]),
      author: cleanStrings(authors as string[]),
      publisher: cleanStrings(publishers as string[]),
      estimated_sessions: cleanStrings(sessions as string[]),
      level_min: sortNumbers(levelMin as number[]),
      level_max: sortNumbers(levelMax as number[]),
      page_count: sortNumbers(pages as number[]),
    };
  }

  /**
   * Computes catalog wide totals across active modules, for the home page.
   */
  async summary(): Promise<SiteSummary> {
    const [row] = await this.modules
      .aggregate<SiteSummary>([
        { $match: { active: true } },
        {
          $group: {
            _id: null,
            modules: { $sum: 1 },
            characters: { $sum: { $size: { $ifNull: ['$characters', []] } } },
            hooks: { $sum: { $size: { $ifNull: ['$hooks', []] } } },
            rumours: { $sum: { $size: { $ifNull: ['$rumours', []] } } },
          },
        },
        { $project: { _id: 0 } },
      ])
      .toArray();
    return row ?? { modules: 0, characters: 0, hooks: 0, rumours: 0 };
  }
}

/**
 * Returns true when a MongoDB error is a duplicate key error.
 */
function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/**
 * Drops empty values and sorts strings alphabetically.
 */
function cleanStrings(values: string[]): string[] {
  return values.filter((v) => typeof v === 'string' && v.trim() !== '').sort((a, b) => a.localeCompare(b));
}

/**
 * Drops non numbers and sorts numbers in ascending order.
 */
function sortNumbers(values: number[]): number[] {
  return values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
}
