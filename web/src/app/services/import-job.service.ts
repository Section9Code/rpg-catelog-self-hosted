import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ImportJob, ImportJobDetail, JobStatus, PipelineStatus, UploadResponse } from '../models/import-job.model';

/**
 * Talks to the PDF import pipeline routes (admin only). The only place the app calls /api/import/jobs.
 */
@Injectable({ providedIn: 'root' })
export class ImportJobService {
  private readonly http = inject(HttpClient);

  /**
   * Gets the pipeline's setup and job counts.
   */
  status(): Observable<PipelineStatus> {
    return this.http.get<PipelineStatus>('/api/import/status');
  }

  /**
   * Lists jobs, newest first, optionally only those with one status.
   */
  list(status?: JobStatus): Observable<{ items: ImportJob[] }> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<{ items: ImportJob[] }>('/api/import/jobs', params ? { params } : {});
  }

  /**
   * Gets one job with its library item and the start of its markdown.
   */
  get(id: string): Observable<ImportJobDetail> {
    return this.http.get<ImportJobDetail>(`/api/import/jobs/${encodeURIComponent(id)}`);
  }

  /**
   * Downloads a job's full markdown. It needs the admin token, so it is fetched as a blob.
   */
  markdown(id: string): Observable<Blob> {
    return this.http.get(`/api/import/jobs/${encodeURIComponent(id)}/markdown`, { responseType: 'blob' });
  }

  /**
   * Uploads PDFs, reporting upload progress as HTTP events.
   */
  upload(files: readonly File[]): Observable<HttpEvent<UploadResponse>> {
    const body = new FormData();
    for (const file of files) body.append('files', file, file.name);
    return this.http.post<UploadResponse>('/api/import/pdf', body, { reportProgress: true, observe: 'events' });
  }

  /**
   * Sends a failed job through again from the step it failed in.
   */
  retry(id: string): Observable<ImportJob> {
    return this.http.post<ImportJob>(`/api/import/jobs/${encodeURIComponent(id)}/retry`, {});
  }

  /**
   * Extracts one book straight away at full price, skipping the queue.
   */
  extractNow(id: string): Observable<ImportJob> {
    return this.http.post<ImportJob>(`/api/import/jobs/${encodeURIComponent(id)}/extract-now`, {});
  }

  /**
   * Sends the waiting queue as a batch now instead of at the next interval.
   */
  sendQueue(): Observable<{ sent: number; batches: string[] }> {
    return this.http.post<{ sent: number; batches: string[] }>('/api/import/batches/send', {});
  }
}
