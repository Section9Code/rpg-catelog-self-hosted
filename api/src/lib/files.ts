import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { isValidModuleId } from './module-id.js';

/** Paths of a module's stored cover images, relative to the data folder. */
export interface CoverPaths {
  cover_image: string;
  cover_image_thumb: string;
}

/** A file moved into the library. */
export interface StoredFile {
  sha256: string;
  md5: string;
  size: number;
  /** Path relative to the library folder. */
  path: string;
}

/**
 * Computes the SHA-256 and MD5 of a file in one read, without loading it all into memory.
 */
export async function hashFile(filePath: string): Promise<{ sha256: string; md5: string }> {
  const sha = createHash('sha256');
  const md5 = createHash('md5');
  for await (const chunk of createReadStream(filePath)) {
    sha.update(chunk as Buffer);
    md5.update(chunk as Buffer);
  }
  return { sha256: sha.digest('hex'), md5: md5.digest('hex') };
}

/** Width of the generated cover thumbnail, in pixels. */
const THUMB_WIDTH = 400;

/**
 * Stores files (cover images) for modules in a folder on disk, which Docker mounts as a volume.
 */
export class FileStore {
  /**
   * Creates a store rooted at the given data folder.
   */
  constructor(private readonly dataDir: string) {}

  /**
   * Returns the absolute path of the data folder. Only its images/ folder is served, at /files/images.
   */
  get root(): string {
    return path.resolve(this.dataDir);
  }

  /**
   * Saves a cover image for a module as a PNG plus a WebP thumbnail.
   * Returns the relative paths to store on the module.
   */
  async saveCover(moduleId: string, image: Buffer): Promise<CoverPaths> {
    assertModuleId(moduleId);
    return this.writeCover(`images/${moduleId}`, moduleId, image);
  }

  /**
   * Saves the cover of a library item (page 1 of its PDF) as a PNG plus a WebP thumbnail.
   */
  async saveItemCover(itemId: string, image: Buffer): Promise<CoverPaths> {
    assertModuleId(itemId);
    return this.writeCover(`images/items/${itemId}`, 'cover', image);
  }

  /**
   * Writes a PNG and a 400 px WebP thumbnail into a folder under the data folder.
   */
  private async writeCover(folderRel: string, baseName: string, image: Buffer): Promise<CoverPaths> {
    const folder = path.join(this.root, folderRel);
    await mkdir(folder, { recursive: true });
    const [png, thumb] = await Promise.all([
      sharp(image).png().toBuffer(),
      sharp(image).resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    ]);
    await Promise.all([
      writeFile(path.join(folder, `${baseName}.png`), png),
      writeFile(path.join(folder, `${baseName}_thumb.webp`), thumb),
    ]);
    return {
      cover_image: `${folderRel}/${baseName}.png`,
      cover_image_thumb: `${folderRel}/${baseName}_thumb.webp`,
    };
  }

  /**
   * Folder for uploads in progress. It sits on the same volume as the library, so a move is a rename.
   */
  get uploadDir(): string {
    return path.join(this.root, 'tmp');
  }

  /**
   * Moves an uploaded file into the library under its SHA-256, so the same file is only kept once.
   * Returns the hash, the size and the stored path relative to the private library folder.
   */
  async storeLibraryFile(tempPath: string, extension: string): Promise<StoredFile> {
    const { sha256, md5 } = await hashFile(tempPath);
    const { size } = await stat(tempPath);
    const ext = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
    const relPath = `${sha256}.${ext}`;
    await mkdir(this.libraryDir, { recursive: true });
    await rename(tempPath, path.join(this.libraryDir, relPath));
    return { sha256, md5, size, path: relPath };
  }

  /**
   * Folder holding library files and their markdown. Only images/ is served at /files, so this stays private.
   */
  get libraryDir(): string {
    return path.join(this.root, 'library');
  }

  /**
   * Reads a stored library file by its relative path.
   */
  async readLibraryFile(relPath: string): Promise<Buffer> {
    return readFile(this.libraryPath(relPath));
  }

  /**
   * Writes a text file next to a stored library file, such as its markdown.
   */
  async writeLibraryText(relPath: string, text: string): Promise<void> {
    await mkdir(this.libraryDir, { recursive: true });
    await writeFile(this.libraryPath(relPath), text, 'utf8');
  }

  /**
   * Resolves a relative library path, refusing anything that would leave the library folder.
   */
  libraryPath(relPath: string): string {
    if (!/^[a-f0-9]{64}\.[a-z0-9]+$/.test(relPath)) throw new Error(`Invalid library path: ${relPath}`);
    return path.join(this.libraryDir, relPath);
  }

  /**
   * Deletes every stored file for a module.
   */
  async deleteModuleFiles(moduleId: string): Promise<void> {
    assertModuleId(moduleId);
    await rm(path.join(this.root, 'images', moduleId), { recursive: true, force: true });
  }
}

/**
 * Throws when a module id could escape the images folder, for example "../..".
 */
function assertModuleId(moduleId: string): void {
  if (!isValidModuleId(moduleId)) throw new Error(`Invalid module id: ${moduleId}`);
}
