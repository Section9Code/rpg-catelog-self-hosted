import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Source, SourceInput, SourceTestResult, SourcesInfo } from '../models/source.model';

/**
 * Talks to the admin routes for library sources: Drive folders, SFTP servers and local folders.
 */
@Injectable({ providedIn: 'root' })
export class SourceService {
  private readonly http = inject(HttpClient);

  /**
   * Gets the server's setup: the Drive service account email, whether the SFTP key is there, and the local root.
   */
  info(): Observable<SourcesInfo> {
    return this.http.get<SourcesInfo>('/api/sources/info');
  }

  /**
   * Lists every source with its last sync.
   */
  list(): Observable<Source[]> {
    return this.http.get<Source[]>('/api/sources');
  }

  /**
   * Adds a source.
   */
  create(input: SourceInput): Observable<Source> {
    return this.http.post<Source>('/api/sources', input);
  }

  /**
   * Changes a source.
   */
  update(id: string, input: SourceInput): Observable<Source> {
    return this.http.put<Source>(`/api/sources/${encodeURIComponent(id)}`, input);
  }

  /**
   * Deletes a source. Its files stay in the library.
   */
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/sources/${encodeURIComponent(id)}`);
  }

  /**
   * Connects and lists the source without changing anything.
   */
  test(id: string): Observable<SourceTestResult> {
    return this.http.post<SourceTestResult>(`/api/sources/${encodeURIComponent(id)}/test`, {});
  }

  /**
   * Saves the SFTP host key fingerprint the admin checked.
   */
  saveFingerprint(id: string, fingerprint: string): Observable<Source> {
    return this.http.post<Source>(`/api/sources/${encodeURIComponent(id)}/fingerprint`, { fingerprint });
  }

  /**
   * Starts a sync now. It runs in the background; the list shows when it ends.
   */
  sync(id: string): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(`/api/sources/${encodeURIComponent(id)}/sync`, {});
  }
}
