import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, of, shareReplay, tap } from 'rxjs';
import { SiteFilters, SiteSummary } from '../models/module.model';

/**
 * Loads the filter values and site totals the API computes from published modules.
 * Each is fetched once and cached, and also exposed as a signal.
 */
@Injectable({ providedIn: 'root' })
export class CatalogMetaService {
  private readonly http = inject(HttpClient);
  private filters$?: Observable<SiteFilters>;
  private summary$?: Observable<SiteSummary>;

  /** The latest filter values, or null before they load. */
  readonly siteFilters = signal<SiteFilters | null>(null);
  /** The latest site totals, or null before they load. */
  readonly siteSummary = signal<SiteSummary | null>(null);

  /**
   * Gets the filter values in use. Later calls reuse the first response.
   */
  filters(): Observable<SiteFilters> {
    const cached = this.siteFilters();
    if (cached) return of(cached);
    this.filters$ ??= this.http.get<SiteFilters>('/api/filters').pipe(
      tap((f) => this.siteFilters.set(f)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.filters$;
  }

  /**
   * Gets the site totals. Later calls reuse the first response.
   */
  summary(): Observable<SiteSummary> {
    const cached = this.siteSummary();
    if (cached) return of(cached);
    this.summary$ ??= this.http.get<SiteSummary>('/api/summary').pipe(
      tap((s) => this.siteSummary.set(s)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.summary$;
  }

  /**
   * Drops the cached values, for example after an admin publishes a module.
   */
  invalidate(): void {
    this.filters$ = undefined;
    this.summary$ = undefined;
    this.siteFilters.set(null);
    this.siteSummary.set(null);
  }
}
