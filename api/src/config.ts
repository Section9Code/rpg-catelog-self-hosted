/** Runtime configuration, read from environment variables. */
export interface AppConfig {
  /** Port the HTTP server listens on. */
  port: number;
  /** MongoDB connection string. */
  mongoUrl: string;
  /** Name of the MongoDB database. */
  dbName: string;
  /** Folder where cover images and other files are stored. */
  dataDir: string;
  /** Password for the single admin account. */
  adminPassword: string;
  /** Secret used to sign admin session tokens. */
  tokenSecret: string;
  /** How long an admin session lasts, in hours. */
  tokenTtlHours: number;
}

/**
 * Builds the app configuration from environment variables, with defaults for local use.
 * Throws when the admin password is missing, so the admin area is never left open.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const adminPassword = env['ADMIN_PASSWORD'] ?? '';
  if (!adminPassword) {
    throw new Error('ADMIN_PASSWORD must be set');
  }
  return {
    port: Number(env['PORT'] ?? 3000),
    mongoUrl: env['MONGO_URL'] ?? 'mongodb://localhost:27017',
    dbName: env['MONGO_DB'] ?? 'rpg_catalog',
    dataDir: env['DATA_DIR'] ?? './data',
    adminPassword,
    tokenSecret: env['TOKEN_SECRET'] || adminPassword,
    tokenTtlHours: Number(env['TOKEN_TTL_HOURS'] ?? 24 * 7),
  };
}
