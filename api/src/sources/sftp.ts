import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path/posix';
import SftpClient from 'ssh2-sftp-client';
import type { RemoteFile, SftpSettings, SourceReader } from './types.js';

/** The SFTP calls the reader makes, so tests can pass a fake. */
export interface SftpLike {
  connect(options: SftpClient.ConnectOptions): Promise<unknown>;
  list(remotePath: string): Promise<{ type: string; name: string; size: number; modifyTime: number }[]>;
  fastGet(remotePath: string, localPath: string): Promise<string>;
  end(): Promise<unknown>;
}

/**
 * Formats a host key the way OpenSSH prints it: SHA256: then unpadded base64 of the key's SHA-256.
 */
export function fingerprintOf(key: Buffer): string {
  return `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
}

/**
 * Normalises a fingerprint typed by hand: trims it, and adds the SHA256: prefix when it is missing.
 */
export function normalizeFingerprint(value: string): string {
  const text = value.trim().replace(/=+$/, '');
  if (!text) return '';
  return /^SHA256:/i.test(text) ? `SHA256:${text.slice(7)}` : `SHA256:${text}`;
}

/** Thrown when the server's host key does not match the saved fingerprint. */
export class HostKeyMismatchError extends Error {
  /**
   * Creates the error with the fingerprint the server showed.
   */
  constructor(readonly seen: string) {
    super(`The server's host key is ${seen}, which does not match the saved fingerprint`);
  }
}

/**
 * Reads a folder on a server over SFTP with a private key, checking the host key on every connect.
 */
export class SftpReader implements SourceReader {
  private connected = false;
  /** The fingerprint the server showed on the last connect. */
  seenFingerprint: string | null = null;

  /**
   * Creates a reader. With requireFingerprint false (Test connection only), an unknown host key is
   * accepted so its fingerprint can be shown; a mismatch with a saved one is always refused.
   */
  constructor(
    private readonly settings: SftpSettings,
    private readonly keyFile: string,
    private readonly client: SftpLike = new SftpClient() as unknown as SftpLike,
    private readonly requireFingerprint = true,
  ) {}

  /**
   * Connects once, verifying the host key against the saved fingerprint.
   */
  private async connect(): Promise<void> {
    if (this.connected) return;
    const expected = normalizeFingerprint(this.settings.host_fingerprint ?? '');
    if (!expected && this.requireFingerprint) {
      throw new Error('Set the host key fingerprint first. Test connection shows it.');
    }
    let privateKey: Buffer;
    try {
      privateKey = await readFile(this.keyFile);
    } catch {
      throw new Error(`No SFTP private key at ${this.keyFile}. Put it in secrets/sftp_key`);
    }
    let mismatch: string | null = null;
    try {
      await this.client.connect({
        host: this.settings.host,
        port: this.settings.port || 22,
        username: this.settings.username,
        privateKey,
        readyTimeout: 20_000,
        retries: 1,
        hostVerifier: (key: Buffer) => {
          const seen = fingerprintOf(key);
          this.seenFingerprint = seen;
          if (expected && seen !== expected) {
            mismatch = seen;
            return false;
          }
          return true;
        },
      });
    } catch (err) {
      if (mismatch) throw new HostKeyMismatchError(mismatch);
      throw err;
    }
    this.connected = true;
  }

  /**
   * Lists every file under the folder, subfolders included. Hidden entries are skipped.
   */
  async list(): Promise<RemoteFile[]> {
    await this.connect();
    const root = this.settings.path.replace(/\/+$/, '') || '/';
    const files: RemoteFile[] = [];
    const walk = async (folder: string): Promise<void> => {
      for (const entry of await this.client.list(folder ? path.join(root, folder) : root)) {
        if (entry.name.startsWith('.')) continue;
        const rel = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.type === 'd') await walk(rel);
        else if (entry.type === '-') {
          files.push({ key: rel, folder, name: entry.name, size: entry.size, modified_time: new Date(entry.modifyTime).toISOString() });
        }
      }
    };
    await walk('');
    return files;
  }

  /**
   * Downloads one file.
   */
  async download(file: RemoteFile, destination: string): Promise<void> {
    await this.connect();
    const root = this.settings.path.replace(/\/+$/, '') || '/';
    const remote = path.join(root, file.key);
    if (!remote.startsWith(root === '/' ? '/' : `${root}/`)) throw new Error('Refusing a path outside the source folder');
    await this.client.fastGet(remote, destination);
  }

  /**
   * Closes the connection.
   */
  async close(): Promise<void> {
    if (this.connected) await this.client.end();
    this.connected = false;
  }
}
