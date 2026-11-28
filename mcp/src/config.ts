import { readFileSync } from 'node:fs';

/** Settings of the MCP server. */
export interface McpConfig {
  /** Base URL of the catalog API inside the compose network. */
  apiUrl: string;
  /** The shared secret: clients send it to this server, and this server sends it to the API. */
  token: string;
  port: number;
  /** Host names the HTTP server answers to, against DNS rebinding. Empty allows any. */
  allowedHosts: string[];
}

/**
 * Reads the settings from the environment. MCP_TOKEN (or MCP_TOKEN_FILE) is required.
 */
export function loadMcpConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  let token = env['MCP_TOKEN']?.trim() ?? '';
  if (!token && env['MCP_TOKEN_FILE']) token = readFileSync(env['MCP_TOKEN_FILE'], 'utf8').trim();
  if (token.length < 24) throw new Error('Set MCP_TOKEN to a secret of at least 24 characters (openssl rand -hex 32)');
  return {
    apiUrl: env['CATALOG_API_URL']?.trim() || 'http://api:3000',
    token,
    port: Number(env['PORT'] ?? 8090),
    allowedHosts: (env['MCP_ALLOWED_HOSTS'] ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  };
}
