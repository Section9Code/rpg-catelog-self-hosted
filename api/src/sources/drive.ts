import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { auth as googleAuth, drive as googleDrive } from '@googleapis/drive';
import type { RemoteFile, SourceReader } from './types.js';

const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

/** One file as Drive's files.list returns it. */
export interface DriveFile {
  id?: string | null;
  name?: string | null;
  mimeType?: string | null;
  size?: string | null;
  md5Checksum?: string | null;
  modifiedTime?: string | null;
}

/** The two Drive calls the reader makes, so tests can pass a fake. */
export interface DriveClient {
  listChildren(folderId: string, pageToken?: string): Promise<{ files: DriveFile[]; nextPageToken?: string | null }>;
  download(fileId: string): Promise<Readable>;
}

/**
 * Pulls a folder id out of a Drive link such as https://drive.google.com/drive/folders/<id>,
 * or returns the text itself when it already looks like an id.
 */
export function parseFolderId(input: string): string {
  const text = input.trim();
  const fromLink = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(text) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(text);
  if (fromLink?.[1]) return fromLink[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(text)) return text;
  throw new Error('That is not a Drive folder link or id');
}

/**
 * Reads the service account email from its key file, for the Settings page to show what to share with.
 * Returns null when there is no readable key.
 */
export async function serviceAccountEmail(keyFile: string): Promise<string | null> {
  try {
    const key = JSON.parse(await readFile(keyFile, 'utf8')) as { client_email?: unknown };
    return typeof key.client_email === 'string' ? key.client_email : null;
  } catch {
    return null;
  }
}

/**
 * Builds a Drive client that signs in as the service account in keyFile, read only.
 */
export function createDriveClient(keyFile: string): DriveClient {
  const authClient = new googleAuth.GoogleAuth({ keyFile, scopes: [SCOPE] });
  const api = googleDrive({ version: 'v3', auth: authClient });
  return {
    listChildren: async (folderId, pageToken) => {
      const res = await api.files.list({
        q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
        fields: 'nextPageToken, files(id, name, mimeType, size, md5Checksum, modifiedTime)',
        pageSize: 1000,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        ...(pageToken ? { pageToken } : {}),
      });
      return { files: res.data.files ?? [], nextPageToken: res.data.nextPageToken ?? null };
    },
    download: async (fileId) => {
      const res = await api.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' });
      return res.data as unknown as Readable;
    },
  };
}

/**
 * Reads one Drive folder and its subfolders. Native Google Docs, Sheets and the like are skipped.
 */
export class DriveReader implements SourceReader {
  private readonly folderId: string;

  /**
   * Creates a reader for the folder given as a link or id.
   */
  constructor(
    private readonly client: DriveClient,
    folder: string,
  ) {
    this.folderId = parseFolderId(folder);
  }

  /**
   * Lists every file, walking subfolders breadth first. Each subfolder is read once,
   * even if it appears twice through a shortcut loop.
   */
  async list(): Promise<RemoteFile[]> {
    const files: RemoteFile[] = [];
    const queue: { id: string; path: string }[] = [{ id: this.folderId, path: '' }];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const folder = queue.shift()!;
      if (seen.has(folder.id)) continue;
      seen.add(folder.id);
      let pageToken: string | undefined;
      do {
        const page = await this.client.listChildren(folder.id, pageToken);
        for (const f of page.files) {
          if (!f.id || !f.name) continue;
          if (f.mimeType === FOLDER_TYPE) {
            queue.push({ id: f.id, path: folder.path ? `${folder.path}/${f.name}` : f.name });
          } else if (!f.mimeType?.startsWith('application/vnd.google-apps.')) {
            files.push({
              key: f.id,
              folder: folder.path,
              name: f.name,
              size: Number(f.size ?? 0),
              modified_time: f.modifiedTime ?? new Date(0).toISOString(),
              ...(f.md5Checksum ? { md5: f.md5Checksum } : {}),
            });
          }
        }
        pageToken = page.nextPageToken ?? undefined;
      } while (pageToken);
    }
    return files;
  }

  /**
   * Downloads one file with files.get alt=media.
   */
  async download(file: RemoteFile, destination: string): Promise<void> {
    await pipeline(await this.client.download(file.key), createWriteStream(destination));
  }

  /**
   * Nothing to release.
   */
  async close(): Promise<void> {}
}
