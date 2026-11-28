import { CatalogApi } from './api-client.js';
import { loadMcpConfig } from './config.js';
import { createHttpApp } from './http-app.js';

/**
 * Starts the MCP server over Streamable HTTP at /mcp.
 */
function main(): void {
  const config = loadMcpConfig();
  const api = new CatalogApi(config.apiUrl, config.token);
  const server = createHttpApp(api, config.token, config.allowedHosts).listen(config.port, () => {
    console.log(`MCP server listening on port ${config.port} at /mcp, reading ${config.apiUrl}`);
  });
  const shutdown = (): void => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
