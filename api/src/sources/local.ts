import { copyFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { RemoteFile, SourceReader } from './types.js';

/**
 * Resolves a local source path and checks it sits inside the allowed root,
 * so a source can never read the data volume or the rest of the container.
 */
export function resolveLocalPath(root: string, sourcePath: string): string {
  const base = path.resolve(root);
  const full = path.resolve(base, sourcePath.replace(/^\/+/, ''));
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error(`Local sources must be inside ${base}`);
  }
  return full;
}

/**
 * Reads a folder inside the container, for example one mounted from the host or with sshfs.
 */
export class LocalReader implements SourceReader {
  private readonly base: string;

  /**
   * Creates a reader for a folder, which must be inside root.
   */
  constructor(root: string, sourcePath: string) {
    this.base = resolveLocalPath(root, sourcePath);
  }

  /**
   * Walks the folder and its subfolders. Hidden files and folders are skipped.
   */
  async list(): Promise<RemoteFile[]> {
    const files: RemoteFile[] = [];
    const walk = async (folder: string): Promise<void> => {
      const entries = await readdir(path.join(this.base, folder), { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const rel = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          await walk(rel);
        } else if (entry.isFile()) {
          const info = await stat(path.join(this.base, rel));
          files.push({ key: rel, folder, name: entry.name, size: info.size, modified_time: info.mtime.toISOString() });
        }
      }
    };
    await walk('');
    return files;
  }

  /**
   * Copies one file.
   */
  async download(file: RemoteFile, destination: string): Promise<void> {
    await copyFile(resolveLocalPath(this.base, file.key), destination);
  }

  /**
   * Nothing to release.
   */
  async close(): Promise<void> {}
}
