import { timingSafeEqual } from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { CatalogApi } from './api-client.js';
import { createCatalogServer } from './server.js';

/**
 * Compares two strings in constant time.
 */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Builds the HTTP app: POST /mcp speaks Streamable HTTP without sessions, and every request
 * must carry Authorization: Bearer <MCP_TOKEN>. GET /health needs no token.
 */
export function createHttpApp(api: CatalogApi, token: string, allowedHosts: string[] = []): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const guard = (req: Request, res: Response, next: NextFunction): void => {
    const host = (req.headers.host ?? '').split(':')[0]!.toLowerCase();
    if (allowedHosts.length > 0 && !allowedHosts.includes(host)) {
      res.status(403).json({ error: 'Host not allowed' });
      return;
    }
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ') || !safeEqual(header.slice(7), token)) {
      res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Send Authorization: Bearer <MCP_TOKEN>' });
      return;
    }
    next();
  };

  app.post('/mcp', guard, async (req, res) => {
    // A fresh server and transport per request: stateless, so nothing is shared between clients.
    const server = createCatalogServer(api);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  });

  const notAllowed = (_req: Request, res: Response): void => {
    res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
  };
  app.get('/mcp', guard, notAllowed);
  app.delete('/mcp', guard, notAllowed);
  return app;
}
