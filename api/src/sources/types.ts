/** Where library files come from. */
export type SourceType = 'drive' | 'sftp' | 'local';

/** Settings of a Google Drive source. */
export interface DriveSettings {
  /** The folder id, or a folder link that contains it. */
  folder: string;
}

/** Settings of an SFTP source. The private key is a file, never stored in the database. */
export interface SftpSettings {
  host: string;
  port: number;
  username: string;
  path: string;
  /** The server's host key fingerprint, as SHA256:base64. Syncing refuses to run without it. */
  host_fingerprint: string;
}

/** Settings of a local folder source, inside the container. */
export interface LocalSettings {
  path: string;
}

/** A source as stored in the sources collection. */
export interface SourceDoc {
  _id: string;
  type: SourceType;
  name: string;
  enabled: boolean;
  settings: DriveSettings | SftpSettings | LocalSettings;
  last_sync_at?: Date;
  last_sync_status?: 'ok' | 'failed';
  last_sync_summary?: SyncSummary;
  last_error?: string;
  created_at: Date;
  updated_at: Date;
}

/** A source as the API returns it. */
export type ApiSource = Omit<SourceDoc, '_id'> & { id: string };

/** One file seen in a source. */
export interface RemoteFile {
  /** Stable key within the source: the Drive file id, or the path for SFTP and local. */
  key: string;
  /** Folder path within the source, without the file name, using / separators. "" for the top folder. */
  folder: string;
  name: string;
  size: number;
  /** ISO time the file last changed. */
  modified_time: string;
  /** MD5 the source reports without a download (Drive only). */
  md5?: string;
}

/** What a sync did, for the Settings page. */
export interface SyncSummary {
  seen: number;
  unchanged: number;
  added: number;
  linked: number;
  updated: number;
  missing: number;
  skipped: number;
  errors: number;
}

/**
 * Reads files from one source. Every reader is read only.
 */
export interface SourceReader {
  /** Lists every file in the source, subfolders included. */
  list(): Promise<RemoteFile[]>;
  /** Copies one file to a local path. */
  download(file: RemoteFile, destination: string): Promise<void>;
  /** Releases any connection. */
  close(): Promise<void>;
}
