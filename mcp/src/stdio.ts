import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CatalogApi } from './api-client.js';
import { loadMcpConfig } from './config.js';
import { createCatalogServer } from './server.js';

/**
 * Runs the MCP server over stdin and stdout, for clients that start it as a command:
 * docker compose exec -T mcp node dist/stdio.js
 */
async function main(): Promise<void> {
  const config = loadMcpConfig();
  const server = createCatalogServer(new CatalogApi(config.apiUrl, config.token));
  await server.connect(new StdioServerTransport());
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
