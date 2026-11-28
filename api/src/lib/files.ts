import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { isValidModuleId } from './module-id.js';

/** Paths of a module's stored cover images, relative to the data folder. */
export interface CoverPaths {
  cover_image: string;
  cover_image_thumb: string;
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
   * Returns the absolute path of the folder that is served at /files.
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
    const folder = path.join(this.root, 'images', moduleId);
    await mkdir(folder, { recursive: true });
    const [png, thumb] = await Promise.all([
      sharp(image).png().toBuffer(),
      sharp(image).resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    ]);
    await Promise.all([
      writeFile(path.join(folder, `${moduleId}.png`), png),
      writeFile(path.join(folder, `${moduleId}_thumb.webp`), thumb),
    ]);
    return {
      cover_image: `images/${moduleId}/${moduleId}.png`,
      cover_image_thumb: `images/${moduleId}/${moduleId}_thumb.webp`,
    };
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
