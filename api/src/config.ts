import { readFileSync } from 'node:fs';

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
  /** Lets visitors who are not logged in open library files and their text. Off by default. */
  readFilesPublic: boolean;
  /** Shared secret of the read only MCP server. Empty turns reader access off. */
  mcpToken: string;
  /** Settings for the PDF import pipeline. */
  pipeline: PipelineConfig;
}

/** Which service turns PDFs into markdown. */
export type ConverterName = 'docling' | 'mupdf';

/** Which service runs the full extraction. none means jobs wait in the queue. */
export type ExtractProviderName = 'anthropic' | 'openrouter' | 'none';

/** Effort levels the Claude API accepts. */
export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Settings for the PDF import pipeline. API keys are never logged or returned. */
export interface PipelineConfig {
  /** Runs the background workers. Tests and scripts turn this off. */
  enabled: boolean;
  /** docling (default) or mupdf, a plain text fallback that needs no extra container. */
  converter: ConverterName;
  /** Base URL of the Docling Serve container. */
  doclingUrl: string;
  /** Longest a single conversion may take, in minutes. */
  doclingTimeoutMinutes: number;
  /** Largest file a PDF upload may be, in megabytes. */
  maxUploadMb: number;
  /** Provider for the full extraction batch. */
  extractProvider: ExtractProviderName;
  /** Model for the full extraction. */
  extractModel: string;
  /** Effort for the full extraction (Claude API only). */
  extractEffort: EffortLevel;
  /** Minutes between batch sends. */
  batchIntervalMinutes: number;
  /** Minutes between checks on open batches. */
  pollMinutes: number;
  /** Claude API key, or empty. */
  anthropicApiKey: string;
  /** OpenRouter API key, or empty. Used by the first pass and the openrouter provider. */
  openrouterApiKey: string;
  /** Jev model for the first pass. */
  quickDecisionModel: string;
  /** Extractions model for the first pass title, author and publisher. */
  quickExtractModel: string;
  /** Lowest Jev confidence a first pass answer needs to be used. */
  quickMinConfidence: number;
  /** Lowest probability of adventure_module for a file to be treated as a module. */
  moduleMinProbability: number;
  /** Minutes between syncs of each enabled source. */
  sourcePollMinutes: number;
  /** Google service account key file for Drive sources. */
  googleCredentialsFile: string;
  /** Private key file for SFTP sources. */
  sftpKeyFile: string;
  /** Folder inside the container that local sources must sit in. */
  localSourceRoot: string;
}

const CONVERTERS: readonly ConverterName[] = ['docling', 'mupdf'];
const PROVIDERS: readonly ExtractProviderName[] = ['anthropic', 'openrouter', 'none'];
const EFFORTS: readonly EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * Reads a secret from NAME, or from the file named in NAME_FILE (for Docker secrets).
 * Returns an empty string when neither is set.
 */
export function readSecret(env: NodeJS.ProcessEnv, name: string): string {
  const direct = env[name]?.trim();
  if (direct) return direct;
  const file = env[`${name}_FILE`];
  if (!file) return '';
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    throw new Error(`${name}_FILE points to ${file}, which cannot be read`);
  }
}

/**
 * Returns env[name] when it is one of the allowed values, the fallback when unset,
 * and throws for anything else so a typo is caught at start up.
 */
function pick<T extends string>(env: NodeJS.ProcessEnv, name: string, allowed: readonly T[], fallback: T): T {
  const value = env[name]?.trim();
  if (!value) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new Error(`${name} must be one of ${allowed.join(', ')}`);
}

/**
 * Reads a number from env[name], or the fallback when unset.
 */
function num(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const value = env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${name} must be a number`);
  return parsed;
}

/**
 * Builds the pipeline settings. The provider defaults to whichever API key is present.
 */
export function loadPipelineConfig(env: NodeJS.ProcessEnv = process.env): PipelineConfig {
  const anthropicApiKey = readSecret(env, 'ANTHROPIC_API_KEY');
  const openrouterApiKey = readSecret(env, 'OPENROUTER_API_KEY');
  const defaultProvider: ExtractProviderName = anthropicApiKey ? 'anthropic' : openrouterApiKey ? 'openrouter' : 'none';
  const extractProvider = pick(env, 'EXTRACT_PROVIDER', PROVIDERS, defaultProvider);
  const defaultModel = extractProvider === 'openrouter' ? 'anthropic/claude-opus-5.5' : 'claude-opus-5-5';
  return {
    enabled: env['PIPELINE_ENABLED'] !== 'false',
    converter: pick(env, 'CONVERTER', CONVERTERS, 'docling'),
    doclingUrl: (env['DOCLING_URL'] || 'http://docling:5001').replace(/\/+$/, ''),
    doclingTimeoutMinutes: num(env, 'DOCLING_TIMEOUT_MINUTES', 30),
    maxUploadMb: num(env, 'MAX_UPLOAD_MB', 500),
    extractProvider,
    extractModel: env['EXTRACT_MODEL']?.trim() || defaultModel,
    extractEffort: pick(env, 'EXTRACT_EFFORT', EFFORTS, 'high'),
    batchIntervalMinutes: num(env, 'BATCH_INTERVAL_MINUTES', 30),
    pollMinutes: num(env, 'BATCH_POLL_MINUTES', 5),
    anthropicApiKey,
    openrouterApiKey,
    quickDecisionModel: env['QUICK_DECISION_MODEL']?.trim() || 'typesafe/jev-1.14',
    quickExtractModel: env['QUICK_EXTRACT_MODEL']?.trim() || 'perplexity/pplx-decider-v1.3',
    quickMinConfidence: num(env, 'QUICK_MIN_CONFIDENCE', 0.6),
    moduleMinProbability: num(env, 'MODULE_MIN_PROBABILITY', 0.7),
    sourcePollMinutes: num(env, 'SOURCE_POLL_MINUTES', 15),
    googleCredentialsFile: env['GOOGLE_APPLICATION_CREDENTIALS']?.trim() || '/run/secrets/google-sa.json',
    sftpKeyFile: env['SFTP_KEY_FILE']?.trim() || '/run/secrets/sftp_key',
    localSourceRoot: env['LOCAL_SOURCE_ROOT']?.trim() || '/library-local',
  };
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
    readFilesPublic: env['READ_FILES_PUBLIC']?.trim().toLowerCase() === 'true',
    mcpToken: mcpToken(env),
    pipeline: loadPipelineConfig(env),
  };
}

/**
 * Reads MCP_TOKEN, refusing one too short to be a real secret.
 */
function mcpToken(env: NodeJS.ProcessEnv): string {
  const token = readSecret(env, 'MCP_TOKEN');
  if (token && token.length < 24) throw new Error('MCP_TOKEN must be at least 24 characters. Make one with: openssl rand -hex 32');
  return token;
}
