import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { FileLink, LibraryFacets, LibraryItem, LibraryItemEdit, LibraryList, LibraryQuery, TextSlice } from '../models/library.model';

/**
 * Talks to the library routes: the public list and item page, and the admin item actions.
 */
@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);

  /**
   * Lists library items matching the filters, newest first.
   */
  list(query: LibraryQuery = {}): Observable<LibraryList> {
    let params = new HttpParams();
    for (const key of ['search', 'kind', 'system', 'source', 'folder'] as const) {
      const value = query[key];
      if (value) params = params.set(key, value);
    }
    if (query.text) params = params.set('text', 'true');
    if (query.duplicates) params = params.set('duplicates', 'true');
    if (query.offset) params = params.set('offset', String(query.offset));
    if (query.limit) params = params.set('limit', String(query.limit));
    return this.http.get<LibraryList>('/api/library', { params });
  }

  /**
   * Gets the systems and folders in use, for the filters.
   */
  facets(): Observable<LibraryFacets> {
    return this.http.get<LibraryFacets>('/api/library/facets');
  }

  /**
   * Gets one item.
   */
  get(id: string): Observable<LibraryItem> {
    return this.http.get<LibraryItem>(`/api/library/${encodeURIComponent(id)}`);
  }

  /**
   * Saves edited fields of an item. Each changed field is locked against the first pass.
   */
  update(id: string, changes: Partial<LibraryItemEdit>): Observable<LibraryItem> {
    return this.http.put<LibraryItem>(`/api/library/${encodeURIComponent(id)}`, changes);
  }

  /**
   * Makes an item a module and queues it for extraction.
   */
  treatAsModule(id: string): Observable<{ module_id: string }> {
    return this.http.post<{ module_id: string }>(`/api/library/${encodeURIComponent(id)}/treat-as-module`, {});
  }

  /**
   * Merges a duplicate into another item.
   */
  merge(id: string, into: string): Observable<LibraryItem> {
    return this.http.post<LibraryItem>(`/api/library/${encodeURIComponent(id)}/merge`, { into });
  }

  /**
   * Keeps a possible duplicate as its own item.
   */
  keepBoth(id: string): Observable<LibraryItem> {
    return this.http.post<LibraryItem>(`/api/library/${encodeURIComponent(id)}/keep-both`, {});
  }

  /**
   * Gets short lived links to open the item's file and text. Needs the admin login unless files are public.
   */
  link(id: string): Observable<FileLink> {
    return this.http.get<FileLink>(`/api/library/${encodeURIComponent(id)}/link`);
  }

  /**
   * Reads a slice of the item's text, using the token from link().
   */
  text(id: string, token: string, offset = 0, length = 50_000): Observable<TextSlice> {
    const params = new HttpParams().set('t', token).set('offset', String(offset)).set('length', String(length));
    return this.http.get<TextSlice>(`/api/library/${encodeURIComponent(id)}/text`, { params });
  }
}
