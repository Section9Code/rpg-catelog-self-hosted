/** Where library files come from. */
export type SourceType = 'drive' | 'sftp' | 'local';

/** Settings of a Drive source. */
export interface DriveSettings {
  folder: string;
}

/** Settings of an SFTP source. The private key is a file on the server, never sent here. */
export interface SftpSettings {
  host: string;
  port: number;
  username: string;
  path: string;
  host_fingerprint: string;
}

/** Settings of a local folder source. */
export interface LocalSettings {
  path: string;
}

/** What one sync did. */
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

/** A source as the API returns it. */
export interface Source {
  id: string;
  type: SourceType;
  name: string;
  enabled: boolean;
  settings: DriveSettings | SftpSettings | LocalSettings;
  last_sync_at?: string;
  last_sync_status?: 'ok' | 'failed';
  last_sync_summary?: SyncSummary;
  last_error?: string;
  syncing?: boolean;
  created_at: string;
  updated_at: string;
}

/** What the admin sends to add or change a source. */
export interface SourceInput {
  type: SourceType;
  name: string;
  enabled: boolean;
  settings: DriveSettings | SftpSettings | LocalSettings;
}

/** What Test connection found. */
export interface SourceTestResult {
  ok: boolean;
  error?: string;
  file_count?: number;
  sample?: string[];
  fingerprint?: string;
  fingerprint_matches?: boolean;
}

/** Facts about the server's setup that the Settings page shows. */
export interface SourcesInfo {
  service_account_email: string | null;
  sftp_key_present: boolean;
  local_root: string;
  poll_minutes: number;
}
