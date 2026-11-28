import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AdventureType, ModuleSearchResult, StoredModule, SystemFamily } from '../models/module.model';

/** Filters a catalog search can apply. Names match the API's and the page's URL query params. */
export interface ModuleFilters {
  search?: string;
  system?: string;
  systemFamily?: SystemFamily;
  adventureType?: AdventureType;
  themes?: string[];
  levelMin?: number;
  levelMax?: number;
  author?: string;
  publisher?: string;
  estimatedSessions?: string;
}

/** Sort orders the API supports. */
export type ModuleSort = 'newest' | 'oldest' | 'name';

/** Paging and ordering for a search. */
export interface SearchOptions {
  sort?: ModuleSort;
  page?: number;
  pageSize?: number;
  /** Admin only: include unpublished modules. */
  includeInactive?: boolean;
  /** Admin only: list only published (true) or only unpublished (false) modules. */
  active?: boolean;
}

/** Editable module fields, as sent to POST and PUT. */
export type ModuleInput = Omit<
  StoredModule,
  'id' | 'created_at' | 'updated_at' | 'cover_image' | 'cover_image_thumb' | 'library_item_id' | 'fill_status' | 'field_sources' | 'edited_fields'
>;

/**
 * Turns filters and search options into HTTP query params, leaving out empty values.
 */
export function toSearchParams(filters: ModuleFilters, options: SearchOptions = {}): HttpParams {
  let params = new HttpParams();
  const set = (key: string, value: string | number | boolean | undefined): void => {
    if (value !== undefined && value !== '') params = params.set(key, String(value));
  };
  set('search', filters.search);
  set('system', filters.system);
  set('systemFamily', filters.systemFamily);
  set('adventureType', filters.adventureType);
  set('themes', filters.themes?.length ? filters.themes.join(',') : undefined);
  set('levelMin', filters.levelMin);
  set('levelMax', filters.levelMax);
  set('author', filters.author);
  set('publisher', filters.publisher);
  set('estimatedSessions', filters.estimatedSessions);
  set('sort', options.sort);
  set('page', options.page);
  set('pageSize', options.pageSize);
  set('includeInactive', options.includeInactive ? true : undefined);
  set('active', options.active);
  return params;
}

/**
 * Reads and writes modules through the API. The only place the app talks to /api/modules.
 */
@Injectable({ providedIn: 'root' })
export class ModuleService {
  private readonly http = inject(HttpClient);

  /**
   * Searches modules with the given filters, one page at a time.
   */
  search(filters: ModuleFilters, options: SearchOptions = {}): Observable<ModuleSearchResult> {
    return this.http.get<ModuleSearchResult>('/api/modules', { params: toSearchParams(filters, options) });
  }

  /**
   * Gets the newest published modules for the home page.
   */
  recent(): Observable<StoredModule[]> {
    return this.http.get<StoredModule[]>('/api/modules/recent');
  }

  /**
   * Gets one module by id. Fails with a 404 when it does not exist or is unpublished for a visitor.
   */
  get(id: string): Observable<StoredModule> {
    return this.http.get<StoredModule>(`/api/modules/${encodeURIComponent(id)}`);
  }

  /**
   * Creates a module (admin). Its id is built from the name.
   */
  create(input: ModuleInput): Observable<StoredModule> {
    return this.http.post<StoredModule>('/api/modules', input);
  }

  /**
   * Replaces a module's editable fields (admin).
   */
  update(id: string, input: ModuleInput): Observable<StoredModule> {
    return this.http.put<StoredModule>(`/api/modules/${encodeURIComponent(id)}`, input);
  }

  /**
   * Publishes or unpublishes a module (admin).
   */
  setActive(id: string, active: boolean): Observable<StoredModule> {
    return this.http.patch<StoredModule>(`/api/modules/${encodeURIComponent(id)}/active`, { active });
  }

  /**
   * Deletes a module and its images (admin).
   */
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/modules/${encodeURIComponent(id)}`);
  }

  /**
   * Uploads a new cover image for a module (admin).
   */
  uploadCover(id: string, file: Blob): Observable<StoredModule> {
    const body = new FormData();
    body.append('cover', file);
    return this.http.post<StoredModule>(`/api/modules/${encodeURIComponent(id)}/cover`, body);
  }

  /**
   * Imports a module JSON file from the extraction CLI, with an optional cover (admin).
   */
  import(moduleJson: Blob, cover?: Blob): Observable<StoredModule> {
    const body = new FormData();
    body.append('module', moduleJson);
    if (cover) body.append('cover', cover);
    return this.http.post<StoredModule>('/api/import', body);
  }

  /**
   * Queues the module's book for full extraction again (admin). Hand edited fields keep their values.
   */
  reExtract(id: string): Observable<unknown> {
    return this.http.post(`/api/modules/${encodeURIComponent(id)}/re-extract`, {});
  }

  /**
   * Lets the next extraction fill a field that was edited by hand (admin). The value stays until then.
   */
  unlock(id: string, field: string): Observable<StoredModule> {
    return this.http.post<StoredModule>(`/api/modules/${encodeURIComponent(id)}/unlock`, { field });
  }
}
