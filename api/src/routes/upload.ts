import multer from 'multer';

/** Largest image or JSON file the API accepts, in bytes. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * Multer instance that keeps uploads in memory, with a 10 MB limit per file.
 */
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
